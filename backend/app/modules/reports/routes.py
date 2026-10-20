"""Rutas del módulo Reportes (Fase 1).

Agregados de matrículas, notas, asistencia, cobros, solicitudes e
instituciones. Scoping por rol:

- Admin/SUPERADMIN: reportes de su institución activa (vía `X-Institution-Id`).
- Docente: solo notas y asistencia de sus clases asignadas.
- `instituciones` (comparativo global): solo SUPERADMIN.
"""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, case, desc, func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.core.tenant import get_active_institution
from app.modules.academics.models import AcademicProgram, GradeLevel, Section, Subject
from app.modules.attendance.models import ClassSession, StudentAttendance
from app.modules.auth.models import User
from app.modules.grades.models import Evaluation, GradeNote
from app.modules.institutions.models import AcademicPeriod, Institution, InstitutionConfig
from app.modules.payments.models import PaymentConcept, PaymentRecord, Receivable
from app.modules.people.models import Teacher
from app.modules.schedules.models import TeacherAssignment
from app.modules.students.models import Enrollment, Student
from app.modules.tramites.models import Solicitud, TipoSolicitud

router = APIRouter(prefix="/reports", tags=["Reportes"])

_ROLES_ADMIN = ("SUPERADMIN", "ADMIN_INSTITUCION")


def _es_admin(user: User) -> bool:
    return user.role_code in _ROLES_ADMIN


def _requiere_admin(user: User) -> None:
    if not _es_admin(user):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "No tiene permisos para consultar este reporte"
        )


def _periodo_activo_id(
    db: Session, institution_id: int, periodo_id: int | None
) -> int | None:
    """Período pedido o, por defecto, el activo de la institución."""
    if periodo_id:
        return periodo_id
    return db.scalar(
        select(AcademicPeriod.id)
        .where(
            AcademicPeriod.institution_id == institution_id,
            AcademicPeriod.is_active.is_(True),
        )
        .order_by(AcademicPeriod.id.desc())
    )


def _nombre_periodo(db: Session, periodo_id: int | None) -> str | None:
    if periodo_id is None:
        return None
    return db.get(AcademicPeriod, periodo_id).name if db.get(AcademicPeriod, periodo_id) else None


def _mis_asignaciones(db: Session, user: User) -> list[int]:
    """IDs de asignación docente del usuario."""
    teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
    if teacher_id is None:
        return []
    return list(
        db.scalars(
            select(TeacherAssignment.id).where(
                TeacherAssignment.teacher_id == teacher_id,
                TeacherAssignment.is_active.is_(True),
            )
        ).all()
    )


# ── Resumen (KPIs de la institución) ──────────────────────────────
@router.get("/resumen")
def resumen(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Indicadores clave de la institución activa (período activo)."""
    _requiere_admin(user)
    periodo_id = _periodo_activo_id(db, institution.id, None)

    matriculas = 0
    estudiantes = 0
    if periodo_id:
        matriculas = db.scalar(
            select(func.count()).select_from(Enrollment).join(
                Student, Enrollment.student_id == Student.id
            ).where(
                Student.institution_id == institution.id,
                Enrollment.period_id == periodo_id,
                Enrollment.status == "activo",
            )
        ) or 0
        estudiantes = matriculas  # estudiantes activos = matrículas activas

    docentes = db.scalar(
        select(func.count()).select_from(Teacher).where(
            Teacher.institution_id == institution.id, Teacher.is_active.is_(True)
        )
    ) or 0

    saldo = db.scalar(
        select(func.coalesce(func.sum(Receivable.saldo), 0.0))
        .select_from(Receivable)
        .where(
            Receivable.institution_id == institution.id,
            Receivable.estado != "anulado",
        )
    ) or 0.0
    cobrado = db.scalar(
        select(func.coalesce(func.sum(Receivable.monto_original - Receivable.saldo), 0.0))
        .select_from(Receivable)
        .where(
            Receivable.institution_id == institution.id,
            Receivable.estado != "anulado",
        )
    ) or 0.0
    pagos = db.scalar(
        select(func.coalesce(func.sum(PaymentRecord.monto_total), 0.0))
        .select_from(PaymentRecord)
        .where(
            PaymentRecord.institution_id == institution.id,
            PaymentRecord.estado == "realizado",
        )
    ) or 0.0

    solicitudes_pendientes = db.scalar(
        select(func.count()).select_from(Solicitud).where(
            Solicitud.institution_id == institution.id,
            Solicitud.estado == "PENDIENTE",
        )
    ) or 0

    # Asistencia de los últimos 30 días y promedio general del período.
    desde = date.today() - timedelta(days=30)
    total_asist = db.scalar(
        select(func.count())
        .select_from(StudentAttendance)
        .join(ClassSession, StudentAttendance.session_id == ClassSession.id)
        .where(ClassSession.session_date >= desde)
    ) or 0
    presentes = db.scalar(
        select(func.count())
        .select_from(StudentAttendance)
        .join(ClassSession, StudentAttendance.session_id == ClassSession.id)
        .where(
            ClassSession.session_date >= desde,
            StudentAttendance.status == "presente",
        )
    ) or 0
    asistencia_pct = round(presentes / total_asist * 100, 1) if total_asist else None

    promedio = None
    if periodo_id:
        promedio = db.scalar(
            select(func.avg(GradeNote.score))
            .select_from(GradeNote)
            .join(Evaluation, GradeNote.evaluation_id == Evaluation.id)
            .join(Enrollment, GradeNote.enrollment_id == Enrollment.id)
            .join(Student, Enrollment.student_id == Student.id)
            .where(
                Student.institution_id == institution.id,
                Enrollment.period_id == periodo_id,
            )
        )
    return {
        "periodo": _nombre_periodo(db, periodo_id),
        "matriculas_activas": matriculas,
        "estudiantes_activos": estudiantes,
        "docentes_activos": docentes,
        "saldo_porcobrar": round(float(saldo), 2),
        "cobrado": round(float(cobrado), 2),
        "pagos_registrados": round(float(pagos), 2),
        "solicitudes_pendientes": solicitudes_pendientes,
        "asistencia_30d_pct": asistencia_pct,
        "promedio_general": round(float(promedio), 2) if promedio is not None else None,
    }


# ── Matrículas por programa/grado/sección ─────────────────────────
@router.get("/matriculas")
def reporte_matriculas(
    periodo_id: int | None = None,
    programa_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Matrículas de un período agrupadas por programa, grado y sección."""
    _requiere_admin(user)
    periodo_id = _periodo_activo_id(db, institution.id, periodo_id)

    q = (
        select(
            AcademicProgram.name.label("programa"),
            GradeLevel.name.label("grado"),
            Section.name.label("seccion"),
            Enrollment.status,
            func.count().label("total"),
        )
        .select_from(Enrollment)
        .join(Student, Enrollment.student_id == Student.id)
        .join(AcademicProgram, Enrollment.program_id == AcademicProgram.id)
        .join(GradeLevel, Enrollment.grade_id == GradeLevel.id)
        .outerjoin(Section, Enrollment.section_id == Section.id)
        .where(
            Student.institution_id == institution.id,
            Enrollment.status != "",
        )
        .group_by(AcademicProgram.name, GradeLevel.name, Section.name, Enrollment.status)
    )
    if periodo_id:
        q = q.where(Enrollment.period_id == periodo_id)
    if programa_id:
        q = q.where(Enrollment.program_id == programa_id)

    filas = db.execute(q.order_by(AcademicProgram.name, GradeLevel.name, Section.name)).all()

    agrupadas: dict[tuple, dict] = {}
    for prog, grado, seccion, estado, total in filas:
        key = (prog, grado, seccion or "—")
        row = agrupadas.setdefault(
            key,
            {
                "programa": key[0],
                "grado": key[1],
                "seccion": key[2],
                "activos": 0,
                "retirados": 0,
                "egresados": 0,
                "suspendidos": 0,
                "total": 0,
            },
        )
        if estado in ("activo", "retirado", "egresado", "suspendido"):
            row[estado + "s"] += total
        row["total"] += total

    filas_out = list(agrupadas.values())
    totals = {
        "activos": sum(f["activos"] for f in filas_out),
        "retirados": sum(f["retirados"] for f in filas_out),
        "egresados": sum(f["egresados"] for f in filas_out),
        "suspendidos": sum(f["suspendidos"] for f in filas_out),
        "total": sum(f["total"] for f in filas_out),
    }
    return {
        "periodo": _nombre_periodo(db, periodo_id),
        "rows": filas_out,
        "totals": totals,
    }


# ── Notas: promedios por estudiante y curso ───────────────────────
@router.get("/notas")
def reporte_notas(
    periodo_id: int | None = None,
    programa_id: int | None = None,
    grado_id: int | None = None,
    solo_riesgo: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Promedio por estudiante y curso. Docente: solo sus materias asignadas."""
    periodo_id = _periodo_activo_id(db, institution.id, periodo_id)

    q = (
        select(
            Student.last_name,
            Student.first_name,
            Student.document_number,
            GradeLevel.name.label("grado"),
            Section.name.label("seccion"),
            Subject.name.label("materia"),
            func.avg(GradeNote.score).label("promedio"),
            func.count().label("evaluaciones"),
        )
        .select_from(GradeNote)
        .join(Evaluation, GradeNote.evaluation_id == Evaluation.id)
        .join(Enrollment, GradeNote.enrollment_id == Enrollment.id)
        .join(Student, Enrollment.student_id == Student.id)
        .join(GradeLevel, Enrollment.grade_id == GradeLevel.id)
        .join(Subject, Evaluation.subject_id == Subject.id)
        .outerjoin(Section, Enrollment.section_id == Section.id)
        .where(Student.institution_id == institution.id)
    )
    if periodo_id:
        q = q.where(Enrollment.period_id == periodo_id)
    if programa_id:
        q = q.where(Enrollment.program_id == programa_id)
    if grado_id:
        q = q.where(Enrollment.grade_id == grado_id)

    if not _es_admin(user):
        if user.role_code != "DOCENTE":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No tiene permisos para consultar este reporte"
            )
        asignaciones = _mis_asignaciones(db, user)
        if not asignaciones:
            return {"rows": [], "summary": {}, "aprobatoria": None, "periodo": _nombre_periodo(db, periodo_id)}
        materias = select(TeacherAssignment.subject_id).where(
            TeacherAssignment.id.in_(asignaciones)
        )
        q = q.where(Evaluation.subject_id.in_(materias))

    filas = db.execute(
        q.group_by(
            Student.last_name,
            Student.first_name,
            Student.document_number,
            GradeLevel.name,
            Section.name,
            Subject.name,
        ).order_by(Student.last_name, Subject.name)
    ).all()

    cfg = db.scalar(
        select(InstitutionConfig).where(InstitutionConfig.institution_id == institution.id)
    )
    aprobatoria = cfg.nota_aprobatoria if cfg else 10.5

    rows = []
    for ap, nom, doc, grado, seccion, materia, prom, evs in filas:
        promedio = round(float(prom), 2) if prom is not None else None
        estado = "APROBADO" if (promedio is not None and promedio >= aprobatoria) else "RIESGO"
        rows.append(
            {
                "estudiante": f"{ap}, {nom}",
                "documento": doc,
                "grado": grado,
                "seccion": seccion or "—",
                "materia": materia,
                "evaluaciones": evs,
                "promedio": promedio if promedio is not None else "—",
                "estado": estado,
            }
        )
    if solo_riesgo:
        rows = [r for r in rows if r["estado"] == "RIESGO"]

    aprobados = sum(1 for r in rows if r["estado"] == "APROBADO")
    valores = [r["promedio"] for r in rows if isinstance(r["promedio"], float)]
    return {
        "periodo": _nombre_periodo(db, periodo_id),
        "rows": rows,
        "aprobatoria": aprobatoria,
        "summary": {
            "registros": len(rows),
            "aprobados": aprobados,
            "en_riesgo": len(rows) - aprobados,
            "promedio": round(sum(valores) / len(valores), 2) if valores else None,
        },
    }


# ── Asistencia por estudiante ─────────────────────────────────────
@router.get("/asistencia")
def reporte_asistencia(
    periodo_id: int | None = None,
    programa_id: int | None = None,
    grado_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Asistencia por estudiante (presentes/faltas/tardanzas/justificados)."""
    periodo_id = _periodo_activo_id(db, institution.id, periodo_id)

    c = lambda estado: func.sum(case((StudentAttendance.status == estado, 1), else_=0))  # noqa: E731
    q = (
        select(
            Student.last_name,
            Student.first_name,
            Student.document_number,
            GradeLevel.name.label("grado"),
            Section.name.label("seccion"),
            func.count().label("total"),
            c("presente").label("presentes"),
            c("ausente").label("ausentes"),
            c("tardanza").label("tardanzas"),
            c("justificado").label("justificados"),
        )
        .select_from(StudentAttendance)
        .join(ClassSession, StudentAttendance.session_id == ClassSession.id)
        .join(Enrollment, StudentAttendance.enrollment_id == Enrollment.id)
        .join(Student, Enrollment.student_id == Student.id)
        .join(GradeLevel, Enrollment.grade_id == GradeLevel.id)
        .outerjoin(Section, Enrollment.section_id == Section.id)
        .where(Student.institution_id == institution.id)
    )
    if periodo_id:
        q = q.where(Enrollment.period_id == periodo_id)
    if programa_id:
        q = q.where(Enrollment.program_id == programa_id)
    if grado_id:
        q = q.where(Enrollment.grade_id == grado_id)
    if desde:
        q = q.where(ClassSession.session_date >= desde)
    if hasta:
        q = q.where(ClassSession.session_date <= hasta)

    if not _es_admin(user):
        if user.role_code != "DOCENTE":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No tiene permisos para consultar este reporte"
            )
        asignaciones = _mis_asignaciones(db, user)
        if not asignaciones:
            return {"rows": [], "summary": {}, "periodo": _nombre_periodo(db, periodo_id)}
        salones = select(TeacherAssignment.salon_id).where(
            TeacherAssignment.id.in_(asignaciones)
        )
        # Sesiones de sus asignaciones o sesiones genéricas de sus salones.
        q = q.where(
            or_(
                ClassSession.assignment_id.in_(asignaciones),
                and_(
                    ClassSession.assignment_id.is_(None),
                    ClassSession.salon_id.in_(salones),
                ),
            )
        )

    filas = db.execute(
        q.group_by(
            Student.last_name,
            Student.first_name,
            Student.document_number,
            GradeLevel.name,
            Section.name,
        ).order_by(Student.last_name)
    ).all()

    rows = []
    for ap, nom, doc, grado, seccion, total, pres, aus, tar, jus in filas:
        total = total or 0
        rows.append(
            {
                "estudiante": f"{ap}, {nom}",
                "documento": doc,
                "grado": grado,
                "seccion": seccion or "—",
                "presentes": pres or 0,
                "ausentes": aus or 0,
                "tardanzas": tar or 0,
                "justificados": jus or 0,
                "total": total,
                "asistencia_pct": round((pres or 0) / total * 100, 1) if total else 0.0,
            }
        )
    rows.sort(key=lambda r: r["asistencia_pct"])
    asistencias = [r["asistencia_pct"] for r in rows]
    return {
        "periodo": _nombre_periodo(db, periodo_id),
        "rows": rows,
        "summary": {
            "estudiantes": len(rows),
            "promedio_asistencia": round(sum(asistencias) / len(asistencias), 1)
            if asistencias
            else None,
        },
    }


# ── Cobros: cartera por concepto y deudores ───────────────────────
@router.get("/cobros")
def reporte_cobros(
    periodo_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Cartera por cobrar agrupada por concepto + mayores deudores."""
    _requiere_admin(user)
    periodo_id = _periodo_activo_id(db, institution.id, periodo_id)

    base = [Receivable.institution_id == institution.id, Receivable.estado != "anulado"]
    if periodo_id:
        base.append(Receivable.period_id == periodo_id)

    por_concepto = db.execute(
        select(
            PaymentConcept.name,
            func.count().label("cuentas"),
            func.coalesce(func.sum(Receivable.monto_original), 0.0).label("monto"),
            func.coalesce(func.sum(Receivable.saldo), 0.0).label("saldo"),
        )
        .select_from(Receivable)
        .join(PaymentConcept, Receivable.concept_id == PaymentConcept.id)
        .where(*base)
        .group_by(PaymentConcept.name)
        .order_by(PaymentConcept.name)
    ).all()

    deudores = db.execute(
        select(
            Student.last_name,
            Student.first_name,
            Student.document_number,
            GradeLevel.name,
            func.coalesce(func.sum(Receivable.saldo), 0.0).label("saldo"),
        )
        .select_from(Receivable)
        .join(Enrollment, Receivable.enrollment_id == Enrollment.id)
        .join(Student, Enrollment.student_id == Student.id)
        .outerjoin(GradeLevel, Enrollment.grade_id == GradeLevel.id)
        .where(*base, Receivable.saldo > 0)
        .group_by(Student.last_name, Student.first_name, Student.document_number, GradeLevel.name)
        .order_by(desc("saldo"))
        .limit(15)
    ).all()

    rows = [
        {
            "concepto": nombre,
            "cuentas": cuentas,
            "monto": round(float(monto), 2),
            "saldo": round(float(saldo), 2),
            "cobrado": round(float(monto) - float(saldo), 2),
        }
        for nombre, cuentas, monto, saldo in por_concepto
    ]
    return {
        "periodo": _nombre_periodo(db, periodo_id),
        "rows": rows,
        "totals": {
            "cuentas": sum(r["cuentas"] for r in rows),
            "monto": round(sum(r["monto"] for r in rows), 2),
            "saldo": round(sum(r["saldo"] for r in rows), 2),
            "cobrado": round(sum(r["cobrado"] for r in rows), 2),
        },
        "deudores": [
            {
                "estudiante": f"{ap}, {nom}",
                "documento": doc,
                "grado": grado or "—",
                "saldo": round(float(saldo), 2),
            }
            for ap, nom, doc, grado, saldo in deudores
        ],
    }


# ── Solicitudes de trámite por tipo y estado ──────────────────────
@router.get("/solicitudes")
def reporte_solicitudes(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Solicitudes de trámite agrupadas por tipo y estado."""
    _requiere_admin(user)
    filas = db.execute(
        select(
            TipoSolicitud.name,
            Solicitud.estado,
            func.count(),
        )
        .select_from(Solicitud)
        .join(TipoSolicitud, Solicitud.tipo_id == TipoSolicitud.id)
        .where(Solicitud.institution_id == institution.id)
        .group_by(TipoSolicitud.name, Solicitud.estado)
    ).all()

    estados = ("PENDIENTE", "APROBADA", "RECHAZADA", "ENTREGADA", "CANCELADA")
    agrupadas: dict[str, dict] = {}
    for nombre, estado, total in filas:
        row = agrupadas.setdefault(
            nombre,
            {"tipo": nombre, "pendientes": 0, "aprobadas": 0, "rechazadas": 0, "entregadas": 0, "canceladas": 0, "total": 0},
        )
        mapa = {
            "PENDIENTE": "pendientes",
            "APROBADA": "aprobadas",
            "RECHAZADA": "rechazadas",
            "ENTREGADA": "entregadas",
            "CANCELADA": "canceladas",
        }
        if estado in mapa:
            row[mapa[estado]] += total
        row["total"] += total

    rows = sorted(agrupadas.values(), key=lambda r: (-r["pendientes"], r["tipo"]))
    return {
        "rows": rows,
        "totals": {
            "total": sum(r["total"] for r in rows),
            **{mapa[e]: sum(r[mapa[e]] for r in rows) for e in estados},
        },
    }


# ── Comparativo de instituciones (solo SUPERADMIN) ────────────────
@router.get("/instituciones")
def reporte_instituciones(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Comparativo global de todas las instituciones (solo SUPERADMIN)."""
    if user.role_code != "SUPERADMIN":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Solo el superadministrador puede consultar este reporte"
        )

    def _por_inst(query):
        return {inst_id: value for inst_id, value in db.execute(query).all()}

    estudiantes = _por_inst(
        select(Student.institution_id, func.count())
        .where(Student.is_active.is_(True))
        .group_by(Student.institution_id)
    )
    docentes = _por_inst(
        select(Teacher.institution_id, func.count())
        .where(Teacher.is_active.is_(True))
        .group_by(Teacher.institution_id)
    )
    matriculas = _por_inst(
        select(AcademicPeriod.institution_id, func.count())
        .select_from(Enrollment)
        .join(AcademicPeriod, Enrollment.period_id == AcademicPeriod.id)
        .where(Enrollment.status == "activo", AcademicPeriod.is_active.is_(True))
        .group_by(AcademicPeriod.institution_id)
    )
    saldo = _por_inst(
        select(Receivable.institution_id, func.coalesce(func.sum(Receivable.saldo), 0.0))
        .where(Receivable.estado != "anulado")
        .group_by(Receivable.institution_id)
    )
    cobrado = _por_inst(
        select(
            PaymentRecord.institution_id,
            func.coalesce(func.sum(PaymentRecord.monto_total), 0.0),
        )
        .where(PaymentRecord.estado == "realizado")
        .group_by(PaymentRecord.institution_id)
    )
    solicitudes = _por_inst(
        select(Solicitud.institution_id, func.count())
        .where(Solicitud.estado == "PENDIENTE")
        .group_by(Solicitud.institution_id)
    )

    instituciones = db.scalars(select(Institution).order_by(Institution.id)).all()
    rows = [
        {
            "institucion": inst.name,
            "tipo": inst.type or "—",
            "estudiantes": estudiantes.get(inst.id, 0),
            "docentes": docentes.get(inst.id, 0),
            "matriculas_activas": matriculas.get(inst.id, 0),
            "cobrado": round(float(cobrado.get(inst.id, 0.0)), 2),
            "saldo": round(float(saldo.get(inst.id, 0.0)), 2),
            "solicitudes_pendientes": solicitudes.get(inst.id, 0),
        }
        for inst in instituciones
    ]
    return {"rows": rows}

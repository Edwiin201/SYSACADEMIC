"""Rutas HTTP del módulo Egreso (`expedientes_egreso`, Fase H).

Registrar egreso (admin): calcula promedio ponderado y créditos aprobados
desde `notas` y el plan, guarda el expediente y marca la matrícula como
egresada. Consultas: usuarios autenticados.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.audit.services import registrar_auditoria
from app.modules.auth.models import User
from app.modules.graduation.models import GraduationRecord
from app.modules.graduation.schemas import GraduationCreate
from app.modules.graduation.services import calcular_egreso, obtener_o_calcular
from app.modules.institutions.models import Institution
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/graduations", tags=["Egreso"])

admin_only = require_roles("admin")


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    return institution


def _get_enrollment_or_404(db: Session, enrollment_id: int) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Matrícula no encontrada")
    return enrollment


def _student_name(enrollment: Enrollment) -> str:
    return f"{enrollment.student.last_name}, {enrollment.student.first_name}"


@router.get("", response_model=list[dict])
def list_graduations(
    period_id: int | None = None,
    program_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Expedientes de egreso registrados."""
    query = (
        select(GraduationRecord)
        .join(Enrollment, GraduationRecord.enrollment_id == Enrollment.id)
    )
    if period_id:
        query = query.where(Enrollment.period_id == period_id)
    if program_id:
        query = query.where(Enrollment.program_id == program_id)
    records = db.scalars(query.order_by(GraduationRecord.id.desc())).all()
    result = []
    for r in records:
        enr = db.get(Enrollment, r.enrollment_id)
        result.append(
            {
                "id": r.id,
                "enrollment_id": r.enrollment_id,
                "estudiante": _student_name(enr) if enr else None,
                "period_id": enr.period_id if enr else None,
                "tipo": r.tipo,
                "fecha": r.fecha,
                "promedio_final": r.promedio_final,
                "creditos_aprobados": r.creditos_aprobados,
                "motivo": r.motivo,
                "creado_en": r.creado_en,
            }
        )
    return result


@router.post("", response_model=dict, status_code=status.HTTP_201_CREATED)
def create_graduation(
    data: GraduationCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    """Calcula y registra el expediente de egreso de una matrícula."""
    institution = _get_institution(db)
    enrollment = _get_enrollment_or_404(db, data.enrollment_id)

    promedio, aprobados, totales, detalle = calcular_egreso(
        db, data.enrollment_id
    )
    record = db.scalar(
        select(GraduationRecord).where(
            GraduationRecord.enrollment_id == data.enrollment_id
        )
    )
    if record is None:
        record = GraduationRecord(
            institution_id=institution.id,
            enrollment_id=data.enrollment_id,
        )
        db.add(record)
    record.tipo = data.tipo
    record.fecha = data.fecha
    record.promedio_final = promedio
    record.creditos_aprobados = aprobados
    record.motivo = data.motivo

    if data.tipo == "EGRESO" and enrollment.status != "egresado":
        enrollment.status = "egresado"

    registrar_auditoria(
        db,
        user=admin,
        tabla="expedientes_egreso",
        operacion="INSERT",
        registro_id=record.id,
        detalle={
            "enrollment_id": data.enrollment_id,
            "tipo": data.tipo,
            "promedio_final": promedio,
            "creditos_aprobados": aprobados,
        },
        institution_id=institution.id,
    )
    db.commit()
    db.refresh(record)

    return {
        "id": record.id,
        "enrollment_id": record.enrollment_id,
        "estudiante": _student_name(enrollment),
        "period_id": enrollment.period_id,
        "tipo": record.tipo,
        "fecha": record.fecha,
        "promedio_final": record.promedio_final,
        "creditos_aprobados": record.creditos_aprobados,
        "creditos_totales": totales,
        "motivo": record.motivo,
        "creado_en": record.creado_en,
        "detalle_cursos": detalle,
        "matricula_marcada_egresada": enrollment.status == "egresado",
    }


@router.get("/{graduation_id}", response_model=dict)
def graduation_detail(
    graduation_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Detalle de un expediente con el desglose por curso."""
    record = db.get(GraduationRecord, graduation_id)
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Expediente no encontrado")
    enr = db.get(Enrollment, record.enrollment_id)
    return {
        "id": record.id,
        "enrollment_id": record.enrollment_id,
        "estudiante": _student_name(enr) if enr else None,
        "period_id": enr.period_id if enr else None,
        "tipo": record.tipo,
        "fecha": record.fecha,
        "promedio_final": record.promedio_final,
        "creditos_aprobados": record.creditos_aprobados,
        "motivo": record.motivo,
        "creado_en": record.creado_en,
        "detalle_cursos": obtener_o_calcular(db, record.enrollment_id)[
            "detalle_cursos"
        ],
    }
"""Rutas HTTP del módulo Notas y Calificaciones (reescrito en Fase F).

Desde la Fase F las notas se escriben en **`notas`** por (evaluación,
matrícula); `evaluaciones` cuelgan de un curso/grupo/período y de un
`tipos_evaluacion` con peso. El promedio usa `fn_promedio_estudiante`
(la nota final fija el promedio; si no existe, pondera los parciales).

- `GET /grades` y `POST /grades/bulk` conservan su contrato para que la
  página Notas no cambie, pero leen/escriben en las tablas nuevas.
- Se agregan CRUD de tipos de evaluación, evaluaciones y subperíodos.
- (Fase I) La tabla legacy `grades` y sus endpoints individuales fueron
  eliminados: el frontend no los usa y el backfill ya migró sus datos.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.access_scope import (
    can_access_enrollment,
    can_manage_enrollment_subject,
    can_manage_salon_subject,
    scoped_enrollment_ids,
    scoped_salon_ids,
    scoped_subject_ids,
)
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.academics.models import Salon, Subject
from app.modules.audit.services import registrar_auditoria
from app.modules.auth.models import User
from app.modules.grades.models import (
    Evaluation,
    EvaluationType,
    GradeNote,
    Subperiod,
)
from app.modules.grades.schemas import (
    EvaluationCreate,
    EvaluationNotasCreate,
    EvaluationTypeCreate,
    EvaluationTypeUpdate,
    GradeBulkCreate,
    GradeUpsert,
    Message,
    SubperiodCreate,
)
from app.modules.grades.services import (
    calcular_promedio,
    find_or_create_evaluation,
    get_or_create_nota,
    obtener_subperiodo_default,
    obtener_tipo,
)
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.students.models import Enrollment, Student

router = APIRouter(prefix="/grades", tags=["Notas y calificaciones"])

# Docentes y administradores pueden registrar notas
teacher_roles = require_roles("admin", "docente")
admin_only = require_roles("admin")

CAMPOS_LEGACY = (
    ("parcial1", "partial_one"),
    ("parcial2", "partial_two"),
    ("parcial3", "partial_three"),
    ("final", "final_note"),
)


def _get_institution(db: Session) -> Institution:
    # Fase I: la institución activa la resuelve la dependencia
    # `get_active_institution` (multitenant). Se conserva solo como utilidad
    # para código que no corre bajo un request HTTP.
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    return institution


def _min_pass_value(db: Session, institution_id: int) -> float | None:
    """Nota mínima aprobatoria de la escala de notas de la institución activa."""
    from app.modules.institutions.models import GradingScale

    scale = db.scalar(
        select(GradingScale)
        .where(GradingScale.institution_id == institution_id)
        .order_by(GradingScale.id)
        .limit(1)
    )
    return scale.min_pass_value if scale else None


# --------------------------------- VISTAS Fase F -----------------------------

def _grade_dict(
    db: Session, enrollment_id: int, subject_id: int, min_pass: float | None
) -> dict:
    """Vista de nota de un estudiante en una materia desde `notas`."""
    promedio, notas = calcular_promedio(db, enrollment_id, subject_id)

    comment = None
    rows = db.execute(
        select(GradeNote, Evaluation)
        .join(Evaluation, GradeNote.evaluation_id == Evaluation.id)
        .where(
            Evaluation.subject_id == subject_id,
            GradeNote.enrollment_id == enrollment_id,
        )
        .order_by(GradeNote.id)
    ).all()
    for nota, evaluation in rows:
        etype = db.get(EvaluationType, evaluation.evaluation_type_id)
        if nota.comment and etype and etype.code == "final":
            comment = nota.comment
            break
    if comment is None:
        comment = next((n.comment for n, _ in rows if n.comment), None)

    partials = [notas.get(c) for c in ("parcial1", "parcial2", "parcial3")]
    missing = sum(1 for p in partials if p is None)
    passed = promedio is not None and min_pass is not None and promedio >= min_pass
    return {
        "id": None,
        "enrollment_id": enrollment_id,
        "subject_id": subject_id,
        "partial_one": notas.get("parcial1"),
        "partial_two": notas.get("parcial2"),
        "partial_three": notas.get("parcial3"),
        "final_note": notas.get("final"),
        "comment": comment,
        "recorded_at": None,
        "average": promedio,
        "passed": passed if promedio is not None else None,
        "missing_partials": missing,
    }


def _pares_con_notas(
    db: Session,
    *,
    subject_id: int | None,
    enrollment_id: int | None,
    enrollment_ids: list[int] | None,
) -> list[tuple[int, int]]:
    """Pares (matrícula, materia) que tienen notas, último registro primero."""
    query = (
        select(GradeNote.id, GradeNote.enrollment_id, Evaluation.subject_id)
        .join(Evaluation, GradeNote.evaluation_id == Evaluation.id)
    )
    if subject_id:
        query = query.where(Evaluation.subject_id == subject_id)
    if enrollment_id:
        query = query.where(GradeNote.enrollment_id == enrollment_id)
    elif enrollment_ids is not None:
        query = query.where(GradeNote.enrollment_id.in_(enrollment_ids))
    if subject_id is None and enrollment_id is None and enrollment_ids is None:
        query = query.order_by(GradeNote.id.desc()).limit(500)
    rows = db.execute(query).all()
    seen: set[tuple[int, int]] = set()
    pares: list[tuple[int, int]] = []
    for _rid, enr, subj in rows:
        key = (enr, subj)
        if key in seen:
            continue
        seen.add(key)
        pares.append(key)
    return pares


# ------------------------------- Lectura / escritura -------------------------

@router.get("", response_model=list[dict])
def list_grades(
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    subject_id: int | None = None,
    enrollment_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Lista notas (desde `notas`). Filtros académicos vía matrículas."""
    eq = (
        select(Enrollment.id)
        .join(Student, Enrollment.student_id == Student.id)
        .where(Student.institution_id == institution.id)
    )
    if period_id:
        eq = eq.where(Enrollment.period_id == period_id)
    if program_id:
        eq = eq.where(Enrollment.program_id == program_id)
    if grade_id:
        eq = eq.where(Enrollment.grade_id == grade_id)
    enrollment_ids = list(db.scalars(eq).all())

    allowed_enrollment_ids = scoped_enrollment_ids(db, user)
    if allowed_enrollment_ids is not None:
        allowed = set(allowed_enrollment_ids)
        enrollment_ids = [item for item in enrollment_ids if item in allowed]
    if enrollment_id is not None and enrollment_id not in enrollment_ids:
        return []
    if not enrollment_ids:
        return []

    min_pass = _min_pass_value(db, institution.id)
    pares = _pares_con_notas(
        db,
        subject_id=subject_id,
        enrollment_id=enrollment_id,
        enrollment_ids=enrollment_ids,
    )
    allowed_subject_ids = scoped_subject_ids(db, user)
    if allowed_subject_ids is not None:
        allowed_subjects = set(allowed_subject_ids)
        pares = [(enr, subj) for enr, subj in pares if subj in allowed_subjects]
    if user.role_code == "DOCENTE":
        pares = [
            (enr, subj)
            for enr, subj in pares
            if can_manage_enrollment_subject(db, user, enr, subj)
        ]
    return [_grade_dict(db, enr, subj, min_pass) for enr, subj in pares]


@router.post(
    "/bulk",
    response_model=list[dict],
    status_code=status.HTTP_201_CREATED,
)
def bulk_create_grades(
    data: GradeBulkCreate,
    db: Session = Depends(get_db),
    teacher_user: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    """Crea o actualiza (upsert) notas por estudiante escribiendo en `notas`."""
    pares: list[tuple[int, int]] = []
    for item in data.items:
        enrollment = db.get(Enrollment, item.enrollment_id)
        if (
            enrollment is None
            or enrollment.student.institution_id != institution.id
        ):
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Matrícula {item.enrollment_id} no encontrada",
            )
        if not can_access_enrollment(db, teacher_user, item.enrollment_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes registrar notas de estudiantes asignados a tus clases",
            )
        subject = db.get(Subject, item.subject_id)
        if subject is None or subject.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Materia {item.subject_id} no encontrada",
            )
        allowed_subject_ids = scoped_subject_ids(db, teacher_user)
        if allowed_subject_ids is not None and item.subject_id not in allowed_subject_ids:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes registrar notas de tus cursos asignados",
            )
        if not can_manage_enrollment_subject(
            db, teacher_user, item.enrollment_id, item.subject_id
        ):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "La materia y el estudiante no pertenecen a la misma clase asignada",
            )
        subperiod = obtener_subperiodo_default(db, enrollment.period_id)
        if subperiod and subperiod.is_closed:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"El subperíodo '{subperiod.name}' está cerrado",
            )

        for code, field in CAMPOS_LEGACY:
            value = getattr(item, field)
            if value is None:
                continue
            etype = obtener_tipo(db, institution.id, code)
            if etype is None:
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    f"Tipo de evaluación '{code}' no configurado",
                )
            evaluation = find_or_create_evaluation(
                db,
                institution_id=institution.id,
                period_id=enrollment.period_id,
                subperiod_id=subperiod.id if subperiod else None,
                subject_id=item.subject_id,
                salon_id=enrollment.salon_id,
                evaluation_type_id=etype.id,
            )
            nota = get_or_create_nota(db, evaluation.id, enrollment.id)
            nota.score = value
            if code == "final" and item.comment:
                nota.comment = item.comment

        if item.comment:
            notas = db.execute(
                select(GradeNote, Evaluation)
                .join(Evaluation, GradeNote.evaluation_id == Evaluation.id)
                .where(
                    Evaluation.subject_id == item.subject_id,
                    GradeNote.enrollment_id == item.enrollment_id,
                )
            ).all()
            for nota, evaluation in notas:
                etype = db.get(EvaluationType, evaluation.evaluation_type_id)
                if etype and etype.code == "final":
                    nota.comment = item.comment
        db.flush()
        pares.append((item.enrollment_id, item.subject_id))

    db.commit()
    min_pass = _min_pass_value(db, institution.id)
    return [_grade_dict(db, enr, subj, min_pass) for enr, subj in pares]


# ------------------------------ Tipos de evaluación --------------------------

def _evaluation_type_dict(t: EvaluationType) -> dict:
    return {
        "id": t.id,
        "code": t.code,
        "name": t.name,
        "weight": t.weight,
        "is_active": t.is_active,
    }


@router.get("/evaluation-types", response_model=list[dict])
def list_evaluation_types(
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    types = db.scalars(
        select(EvaluationType)
        .where(EvaluationType.institution_id == institution.id)
        .order_by(EvaluationType.id)
    ).all()
    return [_evaluation_type_dict(t) for t in types]


@router.post("/evaluation-types", status_code=status.HTTP_201_CREATED)
def create_evaluation_type(
    data: EvaluationTypeCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    if obtener_tipo(db, institution.id, data.code) is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Ya existe el tipo '{data.code}'"
        )
    etype = EvaluationType(
        institution_id=institution.id,
        code=data.code,
        name=data.name,
        weight=data.weight,
    )
    db.add(etype)
    db.commit()
    db.refresh(etype)
    return _evaluation_type_dict(etype)


@router.put("/evaluation-types/{type_id}")
def update_evaluation_type(
    type_id: int,
    data: EvaluationTypeUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    etype = db.get(EvaluationType, type_id)
    if etype is None or etype.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de evaluación no encontrado")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(etype, field, value)
    db.commit()
    db.refresh(etype)
    return _evaluation_type_dict(etype)


@router.delete("/evaluation-types/{type_id}", response_model=Message)
def delete_evaluation_type(
    type_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    etype = db.get(EvaluationType, type_id)
    if etype is None or etype.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de evaluación no encontrado")
    if db.scalar(
        select(Evaluation.id).where(Evaluation.evaluation_type_id == type_id).limit(1)
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El tipo está en uso por evaluaciones; no se puede eliminar",
        )
    db.delete(etype)
    db.commit()
    return Message(detail="Tipo de evaluación eliminado")


# ---------------------------------- Evaluaciones ------------------------------

def _evaluation_dict(db: Session, evaluation: Evaluation) -> dict:
    etype = db.get(EvaluationType, evaluation.evaluation_type_id)
    subperiod = (
        db.get(Subperiod, evaluation.subperiod_id)
        if evaluation.subperiod_id
        else None
    )
    notas_count = db.scalar(
        select(func.count(GradeNote.id)).where(
            GradeNote.evaluation_id == evaluation.id
        )
    ) or 0
    return {
        "id": evaluation.id,
        "name": evaluation.name,
        "period_id": evaluation.period_id,
        "subject_id": evaluation.subject_id,
        "salon_id": evaluation.salon_id,
        "subperiod_id": evaluation.subperiod_id,
        "subperiod_name": subperiod.name if subperiod else None,
        "subperiod_closed": subperiod.is_closed if subperiod else False,
        "type_id": evaluation.evaluation_type_id,
        "type_code": etype.code if etype else None,
        "type_name": etype.name if etype else None,
        "type_weight": etype.weight if etype else None,
        "notas_count": notas_count,
    }


@router.get("/evaluations", response_model=list[dict])
def list_evaluations(
    period_id: int | None = None,
    subject_id: int | None = None,
    salon_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Evaluation).where(
        Evaluation.institution_id == institution.id
    )
    if period_id:
        query = query.where(Evaluation.period_id == period_id)
    if subject_id:
        query = query.where(Evaluation.subject_id == subject_id)
    if salon_id:
        query = query.where(Evaluation.salon_id == salon_id)
    allowed_subject_ids = scoped_subject_ids(db, user)
    if allowed_subject_ids is not None:
        if not allowed_subject_ids:
            return []
        query = query.where(Evaluation.subject_id.in_(allowed_subject_ids))
    evaluations = db.scalars(query.order_by(Evaluation.subject_id, Evaluation.id)).all()
    return [_evaluation_dict(db, e) for e in evaluations]


@router.post("/evaluations", status_code=status.HTTP_201_CREATED)
def create_evaluation(
    data: EvaluationCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    subject = db.get(Subject, data.subject_id)
    if subject is None or subject.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Materia no encontrada")
    allowed_subject_ids = scoped_subject_ids(db, teacher)
    if allowed_subject_ids is not None and data.subject_id not in allowed_subject_ids:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo puedes crear evaluaciones de tus cursos asignados",
        )
    etype = db.get(EvaluationType, data.evaluation_type_id)
    if etype is None or etype.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de evaluación no encontrado")
    if data.salon_id is not None:
        salon = db.get(Salon, data.salon_id)
        if salon is None or salon.institution_id != institution.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Salón no encontrado")
        allowed_salon_ids = scoped_salon_ids(db, teacher)
        if allowed_salon_ids is not None and data.salon_id not in allowed_salon_ids:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes crear evaluaciones para tus salones asignados",
            )
        if not can_manage_salon_subject(db, teacher, data.salon_id, data.subject_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "La materia no está asignada a ese salón para este docente",
            )

    period_id = data.period_id
    if period_id is None:
        active = db.scalar(
            select(AcademicPeriod)
            .where(
                AcademicPeriod.is_active.is_(True),
                AcademicPeriod.institution_id == institution.id,
            )
            .limit(1)
        )
        if active is None:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "No hay un período activo; selecciona un período",
            )
        period_id = active.id
    subperiod_id = data.subperiod_id
    if subperiod_id is None:
        default = obtener_subperiodo_default(db, period_id)
        subperiod_id = default.id if default else None

    evaluation = find_or_create_evaluation(
        db,
        institution_id=institution.id,
        period_id=period_id,
        subperiod_id=subperiod_id,
        subject_id=data.subject_id,
        salon_id=data.salon_id,
        evaluation_type_id=data.evaluation_type_id,
    )
    db.commit()
    return _evaluation_dict(db, evaluation)


@router.post(
    "/evaluations/{evaluation_id}/notas",
    response_model=list[dict],
    status_code=status.HTTP_201_CREATED,
)
def register_evaluation_notas(
    evaluation_id: int,
    data: EvaluationNotasCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    """Registra (upsert) notas de una evaluación para varias matrículas."""
    evaluation = db.get(Evaluation, evaluation_id)
    if evaluation is None or evaluation.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Evaluación no encontrada")
    allowed_subject_ids = scoped_subject_ids(db, teacher)
    if (
        allowed_subject_ids is not None
        and evaluation.subject_id not in allowed_subject_ids
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo puedes registrar notas de tus cursos asignados",
        )
    if evaluation.subperiod_id:
        subperiod = db.get(Subperiod, evaluation.subperiod_id)
        if subperiod and subperiod.is_closed:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"El subperíodo '{subperiod.name}' está cerrado",
            )
    min_pass = _min_pass_value(db, institution.id)
    pares: list[tuple[int, int]] = []
    for item in data.items:
        enrollment = db.get(Enrollment, item.enrollment_id)
        if (
            enrollment is None
            or enrollment.student.institution_id != institution.id
        ):
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Matrícula {item.enrollment_id} no encontrada",
            )
        if not can_access_enrollment(db, teacher, item.enrollment_id):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes registrar notas de estudiantes asignados a tus clases",
            )
        if not can_manage_enrollment_subject(
            db, teacher, item.enrollment_id, evaluation.subject_id
        ):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "La evaluación no corresponde a una clase asignada al docente",
            )
        if (
            evaluation.salon_id is not None
            and enrollment.salon_id != evaluation.salon_id
        ):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"La matrícula {item.enrollment_id} no pertenece al salón "
                "de la evaluación",
            )
        nota = get_or_create_nota(db, evaluation.id, item.enrollment_id)
        nota.score = item.score
        db.flush()
        pares.append((item.enrollment_id, evaluation.subject_id))
    registrar_auditoria(
        db,
        user=teacher,
        tabla="notas",
        operacion="UPDATE",
        registro_id=evaluation.id,
        detalle={
            "evaluacion": evaluation.name,
            "evaluation_id": evaluation.id,
            "subject_id": evaluation.subject_id,
            "cantidad_notas": len(pares),
        },
        institution_id=evaluation.institution_id,
    )
    db.commit()
    return [_grade_dict(db, enr, subj, min_pass) for enr, subj in pares]


# ---------------------------------- Subperíodos -------------------------------

@router.get("/subperiods", response_model=list[dict])
def list_subperiods(
    period_id: int | None = None,
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Subperiod).where(
        Subperiod.institution_id == institution.id
    )
    if period_id:
        query = query.where(Subperiod.period_id == period_id)
    subperiods = db.scalars(
        query.order_by(Subperiod.period_id, Subperiod.position)
    ).all()
    return [
        {
            "id": s.id,
            "period_id": s.period_id,
            "name": s.name,
            "position": s.position,
            "is_active": s.is_active,
            "is_closed": s.is_closed,
        }
        for s in subperiods
    ]


@router.post("/subperiods", status_code=status.HTTP_201_CREATED)
def create_subperiod(
    data: SubperiodCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    period = db.get(AcademicPeriod, data.period_id)
    if period is None or period.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período no encontrado")
    if db.scalar(
        select(Subperiod.id).where(
            Subperiod.period_id == data.period_id,
            Subperiod.position == data.position,
        )
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Ya existe un subperíodo en la posición {data.position}",
        )
    has_active = db.scalar(
        select(Subperiod.id).where(
            Subperiod.period_id == data.period_id,
            Subperiod.is_active.is_(True),
        )
    )
    subperiod = Subperiod(
        institution_id=institution.id,
        period_id=data.period_id,
        name=data.name,
        position=data.position,
        is_active=period.is_active and not has_active,
    )
    db.add(subperiod)
    db.commit()
    db.refresh(subperiod)
    return {
        "id": subperiod.id,
        "period_id": subperiod.period_id,
        "name": subperiod.name,
        "position": subperiod.position,
        "is_active": subperiod.is_active,
        "is_closed": subperiod.is_closed,
    }


@router.post("/subperiods/{subperiod_id}/close", response_model=Message)
def close_subperiod(
    subperiod_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    """Cierra un subperíodo invocando `sp_cerrar_subperiodo` (congela notas)."""
    subperiod = db.get(Subperiod, subperiod_id)
    if subperiod is None or subperiod.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Subperíodo no encontrado")
    db.execute(
        text("SELECT sp_cerrar_subperiodo(:sid)"),
        {"sid": subperiod_id},
    )
    db.commit()
    subperiod = db.get(Subperiod, subperiod_id)
    return Message(detail=f"Subperíodo '{subperiod.name}' cerrado")

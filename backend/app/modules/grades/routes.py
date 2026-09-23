"""Rutas HTTP del módulo Notas y Calificaciones.

Registro de notas: administradores y docentes.
Consulta: cualquier usuario autenticado.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.academics.models import Subject
from app.modules.auth.models import User
from app.modules.grades.models import Grade
from app.modules.grades.schemas import (
    GradeBulkCreate,
    GradeOut,
    GradeRead,
    GradeUpsert,
    Message,
)
from app.modules.institutions.models import Institution
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/grades", tags=["Notas y calificaciones"])

# Docentes y administradores pueden registrar notas
teacher_roles = require_roles("admin", "docente")


def _compute_out(
    grade: Grade,
    min_pass_value: float | None,
) -> GradeOut:
    """Calcula promedio y estado de un registro de notas."""
    out = GradeOut.model_validate(grade)
    partials = [p for p in (grade.partial_one, grade.partial_two, grade.partial_three) if p is not None]
    out.missing_partials = sum(
        1 for p in (grade.partial_one, grade.partial_two, grade.partial_three) if p is None
    )
    if grade.final_note is not None:
        out.average = round(grade.final_note, 2)
    elif partials:
        out.average = round(sum(partials) / len(partials), 2)
    if out.average is not None and min_pass_value is not None:
        out.passed = out.average >= min_pass_value
    return out


def _min_pass_value(db: Session) -> float | None:
    """Nota mínima aprobatoria de la escala de notas de la institución."""
    from app.modules.institutions.models import GradingScale

    scale = db.scalar(select(GradingScale).order_by(GradingScale.id).limit(1))
    return scale.min_pass_value if scale else None


@router.get("", response_model=list[GradeOut])
def list_grades(
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    subject_id: int | None = None,
    enrollment_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Lista notas. Filtrado por período, programa, grado, materia o matrícula."""
    # Filtramos vía matrículas para soportar los filtros académicos
    query = select(Grade)
    if enrollment_id:
        query = query.where(Grade.enrollment_id == enrollment_id)
    if subject_id:
        query = query.where(Grade.subject_id == subject_id)

    enrollment_ids: list[int] | None = None
    if period_id or program_id or grade_id:
        eq = select(Enrollment.id)
        if period_id:
            eq = eq.where(Enrollment.period_id == period_id)
        if program_id:
            eq = eq.where(Enrollment.program_id == program_id)
        if grade_id:
            eq = eq.where(Enrollment.grade_id == grade_id)
        enrollment_ids = list(db.scalars(eq).all())

    if enrollment_id is None and subject_id is None and enrollment_ids is None:
        # Devuelve estudiantes con notas registradas (evita cargar todo el historial)
        query = query.order_by(Grade.id.desc()).limit(500)
    elif enrollment_ids is not None:
        query = query.where(Grade.enrollment_id.in_(enrollment_ids))

    min_pass = _min_pass_value(db)
    grades = db.scalars(query).all()
    return [_compute_out(g, min_pass) for g in grades]


@router.post(
    "/bulk",
    response_model=list[GradeOut],
    status_code=status.HTTP_201_CREATED,
)
def bulk_create_grades(
    data: GradeBulkCreate,
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
):
    """Crea o actualiza (upsert) varias notas a la vez."""
    results: list[GradeOut] = []
    for item in data.items:
        enrollment = db.get(Enrollment, item.enrollment_id)
        if enrollment is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Matrícula {item.enrollment_id} no encontrada",
            )
        if db.get(Subject, item.subject_id) is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Materia {item.subject_id} no encontrada",
            )
        grade = db.scalar(
            select(Grade).where(
                Grade.enrollment_id == item.enrollment_id,
                Grade.subject_id == item.subject_id,
            )
        )
        if grade is None:
            grade = Grade(
                enrollment_id=item.enrollment_id,
                subject_id=item.subject_id,
            )
            db.add(grade)
        for field in ("partial_one", "partial_two", "partial_three", "final_note", "comment"):
            setattr(grade, field, getattr(item, field))
        db.flush()
        results.append(grade)

    db.commit()
    min_pass = _min_pass_value(db)
    return [_compute_out(g, min_pass) for g in db.scalars(
        select(Grade).where(Grade.id.in_([g.id for g in results]))
    ).all()]


@router.get("/{grade_id}", response_model=GradeOut)
def get_grade(
    grade_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    grade = db.get(Grade, grade_id)
    if grade is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nota no encontrada")
    return _compute_out(grade, _min_pass_value(db))


@router.put("/{grade_id}", response_model=GradeOut)
def update_grade(
    grade_id: int,
    data: GradeUpsert,
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
):
    grade = db.get(Grade, grade_id)
    if grade is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nota no encontrada")
    for field in ("partial_one", "partial_two", "partial_three", "final_note", "comment"):
        setattr(grade, field, getattr(data, field))
    db.commit()
    db.refresh(grade)
    return _compute_out(grade, _min_pass_value(db))


@router.delete("/{grade_id}", response_model=Message)
def delete_grade(
    grade_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles("admin")),
):
    grade = db.get(Grade, grade_id)
    if grade is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Nota no encontrada")
    db.delete(grade)
    db.commit()
    return Message(detail="Nota eliminada")
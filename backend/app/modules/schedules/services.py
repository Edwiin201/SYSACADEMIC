"""Lógica compartida del módulo Horarios (Fase E).

`find_or_create_assignment` resuelve la **asignación docente**
(`asignaciones_docentes`): quién dicta qué materia a qué grupo, con salón
opcional. Es la entidad de la que cuelgan los horarios semanales
(`schedules.assignment_id`) y las sesiones de clase.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.schedules.models import TeacherAssignment


def find_or_create_assignment(
    db: Session,
    *,
    institution_id: int,
    teacher_id: int | None,
    subject_id: int,
    program_id: int,
    grade_id: int,
    section_id: int | None,
    salon_id: int | None,
    period_id: int | None = None,
    active: bool = True,
) -> TeacherAssignment:
    """Busca la asignación exacta o la crea (find-or-create idempotente).

    PostgreSQL trata los NULL como distintos en las UNIQUE, por eso el
    emparejamiento se hace aquí con match exacto campo a campo.
    """
    query = select(TeacherAssignment)
    for col, val in (
        ("period_id", period_id),
        ("teacher_id", teacher_id),
        ("subject_id", subject_id),
        ("program_id", program_id),
        ("grade_id", grade_id),
        ("section_id", section_id),
        ("salon_id", salon_id),
    ):
        attr = getattr(TeacherAssignment, col)
        query = query.where(attr.is_(None) if val is None else attr == val)
    assignment = db.scalar(query)
    if assignment is not None:
        return assignment

    assignment = TeacherAssignment(
        institution_id=institution_id,
        period_id=period_id,
        teacher_id=teacher_id,
        subject_id=subject_id,
        program_id=program_id,
        grade_id=grade_id,
        section_id=section_id,
        salon_id=salon_id,
        is_active=active,
    )
    db.add(assignment)
    db.flush()
    return assignment
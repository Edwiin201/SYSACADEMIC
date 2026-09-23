"""Lógica compartida del módulo Asistencia (Fase E).

- `get_or_create_session`: una sesión por (asignación, fecha) o la sesión
  "genérica" por (salón, fecha) cuando se registra sin asignación (la UI
  original de asistencia por grupo y día).
- `teacher_covers_group`: regla de permiso para docentes: solo pueden
  registrar en salones/grupos donde tienen una asignación activa.
"""
from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.modules.attendance.models import ClassSession
from app.modules.schedules.models import TeacherAssignment
from app.modules.students.models import Enrollment


def get_or_create_session(
    db: Session,
    *,
    assignment_id: int | None,
    salon_id: int | None,
    session_date: date,
) -> ClassSession:
    """Sesión por (asignación, fecha) o genérica por (salón, fecha)."""
    query = select(ClassSession).where(
        ClassSession.session_date == session_date
    )
    if assignment_id is not None:
        query = query.where(ClassSession.assignment_id == assignment_id)
    else:
        query = query.where(ClassSession.assignment_id.is_(None))
        query = query.where(
            ClassSession.salon_id.is_(None)
            if salon_id is None
            else ClassSession.salon_id == salon_id
        )
    session = db.scalar(query)
    if session is not None:
        return session
    session = ClassSession(
        assignment_id=assignment_id,
        salon_id=salon_id,
        session_date=session_date,
        status="dictada",
    )
    db.add(session)
    db.flush()
    return session


def teacher_covers_group(
    db: Session,
    teacher_id: int,
    enrollment: Enrollment,
    salon_id: int | None,
) -> bool:
    """True si el docente tiene una asignación activa para ese grupo/salón."""
    query = select(TeacherAssignment.id).where(
        TeacherAssignment.teacher_id == teacher_id,
        TeacherAssignment.is_active.is_(True),
        TeacherAssignment.program_id == enrollment.program_id,
        TeacherAssignment.grade_id == enrollment.grade_id,
        or_(
            TeacherAssignment.section_id == enrollment.section_id,
            TeacherAssignment.section_id.is_(None),
        ),
    )
    if salon_id is None:
        query = query.where(TeacherAssignment.salon_id.is_(None))
    else:
        query = query.where(
            or_(
                TeacherAssignment.salon_id == salon_id,
                TeacherAssignment.salon_id.is_(None),
            )
        )
    return db.scalar(query) is not None
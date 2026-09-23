"""Backfill de la Fase E: horarios existentes → asignaciones docentes.

Cada horario sin `assignment_id` recibe (o reusa) su asignación. Los
horarios demo no tienen docente: se les crea una asignación sin docente
(grupo + materia) para que `schedules.assignment_id` quede poblado.
Idempotente: solo procesa horarios sin asignación.

**Fase I:** la columna legacy `schedules.teacher_user_id` se eliminó; el
docente canónico vive en la asignación, así que aquí no hay mapeo extra.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.schedules.models import Schedule
from app.modules.schedules.services import find_or_create_assignment


def backfill_asignaciones() -> None:
    db = SessionLocal()
    try:
        schedules = db.scalars(
            select(Schedule).where(Schedule.assignment_id.is_(None))
        ).all()
        if not schedules:
            return
        for schedule in schedules:
            assignment = find_or_create_assignment(
                db,
                institution_id=schedule.institution_id,
                teacher_id=None,
                subject_id=schedule.subject_id,
                program_id=schedule.program_id,
                grade_id=schedule.grade_id,
                section_id=schedule.section_id,
                salon_id=None,
            )
            schedule.assignment_id = assignment.id
        db.commit()
        print(
            f"[OK] {len(schedules)} horarios enlazados a asignaciones docentes"
        )
    finally:
        db.close()
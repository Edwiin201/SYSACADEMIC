"""Backfill de la Fase E: horarios existentes → asignaciones docentes.

Cada horario sin `assignment_id` recibe (o reusa) su asignación. Los
horarios demo no tienen docente: se les crea una asignación sin docente
(grupo + materia) para que `schedules.assignment_id` quede poblado.
Idempotente: solo procesa horarios sin asignación.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.people.models import Teacher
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
        # Índice user_id -> teacher_id para reusar el docente legacy.
        teacher_by_user: dict[int, int | None] = {}
        for schedule in schedules:
            teacher_id = None
            if schedule.teacher_user_id is not None:
                if schedule.teacher_user_id not in teacher_by_user:
                    teacher_by_user[schedule.teacher_user_id] = db.scalar(
                        select(Teacher.id).where(
                            Teacher.user_id == schedule.teacher_user_id
                        )
                    )
                teacher_id = teacher_by_user[schedule.teacher_user_id]
            assignment = find_or_create_assignment(
                db,
                institution_id=schedule.institution_id,
                teacher_id=teacher_id,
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
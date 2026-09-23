"""Backfill de la Fase E: asistencia legacy → sesiones de clase.

Las filas antiguas de `attendance` (por matrícula + fecha) se migran a
una sesión genérica por (salón, fecha) y a asistencias por estudiante
(`student_attendance`), para que el historial siga visible en la UI.
Idempotente: solo migra si aún no existe ninguna asistencia por sesión.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.attendance.models import Attendance, StudentAttendance
from app.modules.attendance.services import get_or_create_session
from app.modules.students.models import Enrollment


def backfill_sesiones() -> None:
    db = SessionLocal()
    try:
        legacy = db.scalars(select(Attendance)).all()
        if not legacy:
            return
        if db.scalar(select(StudentAttendance.id).limit(1)):
            return  # ya migrado
        for row in legacy:
            enrollment = db.get(Enrollment, row.enrollment_id)
            salon_id = enrollment.salon_id if enrollment else None
            session = get_or_create_session(
                db,
                assignment_id=None,
                salon_id=salon_id,
                session_date=row.date,
            )
            exists = db.scalar(
                select(StudentAttendance.id).where(
                    StudentAttendance.session_id == session.id,
                    StudentAttendance.enrollment_id == row.enrollment_id,
                )
            )
            if exists:
                continue
            db.add(
                StudentAttendance(
                    session_id=session.id,
                    enrollment_id=row.enrollment_id,
                    status=row.status,
                    created_at=row.created_at,
                )
            )
        db.commit()
        print(
            f"[OK] {len(legacy)} asistencias legacy migradas a sesiones de clase"
        )
    finally:
        db.close()
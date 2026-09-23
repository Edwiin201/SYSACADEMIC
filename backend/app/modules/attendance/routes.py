"""Rutas HTTP del módulo Asistencia.

Registro: administradores y docentes. Consulta: usuarios autenticados.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.attendance.models import Attendance
from app.modules.attendance.schemas import (
    AttendanceBulkCreate,
    AttendanceRead,
    Message,
)
from app.modules.auth.models import User
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/attendance", tags=["Asistencia"])

teacher_roles = require_roles("admin", "docente")


@router.get("", response_model=list[AttendanceRead])
def list_attendance(
    date_filter: date | None = None,
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    enrollment_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Consulta de asistencias. Por fecha y/o filtros académicos."""
    query = select(Attendance)
    if date_filter:
        query = query.where(Attendance.date == date_filter)
    if enrollment_id:
        query = query.where(Attendance.enrollment_id == enrollment_id)

    # Filtro por curso vía matrículas
    if period_id or program_id or grade_id:
        eq = select(Enrollment.id)
        if period_id:
            eq = eq.where(Enrollment.period_id == period_id)
        if program_id:
            eq = eq.where(Enrollment.program_id == program_id)
        if grade_id:
            eq = eq.where(Enrollment.grade_id == grade_id)
        ids = list(db.scalars(eq).all())
        query = query.where(Attendance.enrollment_id.in_(ids))

    return db.scalars(query.order_by(Attendance.date.desc(), Attendance.id)).all()


@router.post(
    "/bulk",
    response_model=list[AttendanceRead],
    status_code=status.HTTP_201_CREATED,
)
def bulk_create_attendance(
    data: AttendanceBulkCreate,
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
):
    """Registra (upsert) la asistencia de un grupo en una fecha."""
    results: list[Attendance] = []
    for item in data.items:
        if db.get(Enrollment, item.enrollment_id) is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Matrícula {item.enrollment_id} no encontrada",
            )
        record = db.scalar(
            select(Attendance).where(
                Attendance.enrollment_id == item.enrollment_id,
                Attendance.date == data.date,
            )
        )
        if record is None:
            record = Attendance(
                enrollment_id=item.enrollment_id,
                date=data.date,
                status=item.status,
            )
            db.add(record)
        else:
            record.status = item.status
        db.flush()
        results.append(record)

    db.commit()
    return results


@router.delete("/{attendance_id}", response_model=Message)
def delete_attendance(
    attendance_id: int,
    db: Session = Depends(get_db),
    _teacher: User = Depends(teacher_roles),
):
    record = db.get(Attendance, attendance_id)
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Registro de asistencia no encontrado")
    db.delete(record)
    db.commit()
    return Message(detail="Registro de asistencia eliminado")
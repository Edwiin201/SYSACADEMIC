"""Modelos del módulo Asistencia.

Fase E: el registro de asistencia pasa a escribirse por **sesión de clase**
(`class_sessions`) y **asistencia por estudiante** (`student_attendance`),
con la regla del trigger `fn_validar_asistencia_estudiante`: el estudiante
debe pertenecer al salón de la sesión. La tabla `attendance` legacy se
conserva (limpieza en Fase I) y sus filas se migran a sesiones.
"""
from datetime import date, datetime, time

from sqlalchemy import (
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ESTADOS_ASISTENCIA = ("presente", "ausente", "tardanza", "justificado")
ESTADOS_SESION = ("dictada", "planificada", "cancelada")


class Attendance(Base):
    """Registro legacy: asistencia por matrícula y fecha (antes de Fase E)."""
    __tablename__ = "attendance"

    id: Mapped[int] = mapped_column(primary_key=True)
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    date: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "date", name="uq_attendance_enrollment_date"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Attendance {self.date} enrollment={self.enrollment_id} {self.status}>"


class ClassSession(Base):
    """Sesión de clase dictada (`sesiones_clase`, Fase E).

    Una sesión cuelga de una asignación docente (curso concreto) o es
    "genérica" (sin asignación, cuando se registra asistencia por grupo y
    fecha como en la UI original). El índice parcial garantiza una sola
    sesión genérica por (salón, fecha).
    """
    __tablename__ = "class_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int | None] = mapped_column(
        ForeignKey("teacher_assignments.id", ondelete="CASCADE"), index=True
    )
    salon_id: Mapped[int | None] = mapped_column(
        ForeignKey("salons.id", ondelete="SET NULL"), index=True
    )
    session_date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[time | None] = mapped_column(Time)
    # planificada, dictada, cancelada
    status: Mapped[str] = mapped_column(String(20), default="dictada", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "assignment_id", "session_date", name="uq_session_assignment_date"
        ),
        Index(
            "uq_session_generic_date",
            "salon_id",
            "session_date",
            unique=True,
            postgresql_where=text("assignment_id IS NULL"),
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<ClassSession {self.session_date} assignment={self.assignment_id}>"


class StudentAttendance(Base):
    """Asistencia de un estudiante a una sesión (`asistencias_estudiantes`)."""
    __tablename__ = "student_attendance"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("class_sessions.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(String(20), index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "session_id", "enrollment_id", name="uq_attendance_session_enrollment"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<StudentAttendance session={self.session_id} enroll={self.enrollment_id}>"
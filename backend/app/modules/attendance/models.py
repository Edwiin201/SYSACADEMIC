"""Modelos del módulo Asistencia.

Un registro por estudiante (matrícula) y fecha, con un estado:
presente, ausente, tardanza o justificado.
"""
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ESTADOS_ASISTENCIA = ("presente", "ausente", "tardanza", "justificado")


class Attendance(Base):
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
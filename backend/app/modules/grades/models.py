"""Modelos del módulo Notas y Calificaciones.

Cada fila corresponde a las notas de un estudiante en una materia
(dentro de su matrícula). Se guardan hasta tres notas parciales y una
nota final; si la final no se fija, se calcula como el promedio de las
parciales. El estado aprobado/desaprobado se determina según la escala
de notas de la institución.
"""
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

TIPOS_NOTAS = ("parcial1", "parcial2", "parcial3", "final")


class Grade(Base):
    __tablename__ = "grades"

    id: Mapped[int] = mapped_column(primary_key=True)
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    partial_one: Mapped[float | None] = mapped_column(Float)
    partial_two: Mapped[float | None] = mapped_column(Float)
    partial_three: Mapped[float | None] = mapped_column(Float)
    final_note: Mapped[float | None] = mapped_column(Float)
    comment: Mapped[str | None] = mapped_column(String(300))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("enrollment_id", "subject_id", name="uq_grade_enrollment_subject"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Grade enrollment={self.enrollment_id} subject={self.subject_id}>"
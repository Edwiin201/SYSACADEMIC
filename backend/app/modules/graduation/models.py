"""Modelo del módulo Egreso (`expedientes_egreso`, Fase H).

Expediente de egreso de una matrícula: calcula el promedio ponderado
(`fn_promedio_estudiante` + créditos) desde `notas` y el plan de estudios,
y guarda la foto (`promedio_final`, `creditos_aprobados`) al momento del egreso.
"""
from datetime import date, datetime

from sqlalchemy import (
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

TIPOS_EGRESO = ("EGRESO", "TRASLADO", "RETIRO")


class GraduationRecord(Base):
    __tablename__ = "expedientes_egreso"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    # EGRESO | TRASLADO | RETIRO
    tipo: Mapped[str] = mapped_column(String(20), default="EGRESO")
    fecha: Mapped[date] = mapped_column(Date)
    promedio_final: Mapped[float | None] = mapped_column(Float)
    creditos_aprobados: Mapped[int] = mapped_column(Integer, default=0)
    motivo: Mapped[str | None] = mapped_column(String(300))
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("enrollment_id", name="uq_expediente_enrollment"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GraduationRecord enr={self.enrollment_id} tipo={self.tipo}>"
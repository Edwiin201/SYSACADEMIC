"""Modelos del módulo Institutions: configuración de la institución educativa.

Este módulo permite adaptar el sistema a cualquier institución:
- Tipo colegio o universidad.
- Períodos académicos (semestre, trimestre, año escolar...).
- Escalas de notas configurables.
"""
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

TIPOS_INSTITUCION = ("universidad", "colegio")
TIPOS_PERIODO = ("semestre", "cuatrimestre", "trimestre", "bimestre", "anio")
MONEDAS = ("PEN", "USD", "EUR", "COP", "MXN")


class Institution(Base):
    __tablename__ = "institutions"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    # "universidad" | "colegio"
    type: Mapped[str] = mapped_column(String(20), index=True)
    acronym: Mapped[str | None] = mapped_column(String(20))
    ruc: Mapped[str | None] = mapped_column(String(20), unique=True)
    address: Mapped[str | None] = mapped_column(String(300))
    phone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    periods: Mapped[list["AcademicPeriod"]] = relationship(
        back_populates="institution", cascade="all, delete-orphan"
    )
    grading_scales: Mapped[list["GradingScale"]] = relationship(
        back_populates="institution", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Institution {self.name} ({self.type})>"


class AcademicPeriod(Base):
    __tablename__ = "academic_periods"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    # semestre, cuatrimestre, trimestre, bimestre, anio
    period_type: Mapped[str] = mapped_column(String(20), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    institution: Mapped[Institution] = relationship(back_populates="periods")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<AcademicPeriod {self.name}>"


class GradingScale(Base):
    __tablename__ = "grading_scales"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    max_value: Mapped[float] = mapped_column(Float)
    min_pass_value: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    institution: Mapped[Institution] = relationship(back_populates="grading_scales")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GradingScale {self.name} (0-{self.max_value})>"


class InstitutionConfig(Base):
    """Configuración institucional (`configuracion_institucion`, Fase H).

    Absorbe los valores de la escala de notas activa (nota_min/max) y agrega
    la nota aprobatoria, el tipo de período y la moneda.
    """
    __tablename__ = "configuracion_institucion"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    nota_min: Mapped[float] = mapped_column(Float, default=0)
    nota_max: Mapped[float] = mapped_column(Float, default=20)
    nota_aprobatoria: Mapped[float] = mapped_column(Float, default=10.5)
    tipo_periodo: Mapped[str] = mapped_column(String(20), default="semestre")
    moneda: Mapped[str] = mapped_column(String(10), default="PEN")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint("institution_id", name="uq_config_institution"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<InstitutionConfig notas {self.nota_min}-{self.nota_max} aprob={self.nota_aprobatoria}>"
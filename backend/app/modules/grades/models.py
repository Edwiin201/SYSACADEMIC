"""Modelos del módulo Notas y Calificaciones.

**Fase F (propuesta de tesis):** `Subperiod` (`subperiodos_academicos`),
`EvaluationType` (`tipos_evaluacion`), `Evaluation` (`evaluaciones`) y
`GradeNote` (`notas`, una nota por estudiante y evaluación). El promedio se
calcula con `fn_promedio_estudiante` (ponderado por peso; la nota final fija
el promedio si está registrada).

**Fase I (limpieza):** la tabla legacy `grades` (tres parciales + final por
matrícula/materia) fue eliminada; sus datos fueron migrados al esquema nuevo
en el backfill de la Fase F.
"""
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

TIPOS_NOTAS = ("parcial1", "parcial2", "parcial3", "final")


class Subperiod(Base):
    """Subperíodo académico (`subperiodos_academicos`, Fase F).

    Divide el período en etapas (parciales, bimestres...). Cerrar un
    subperíodo congela sus notas (sp_cerrar_subperiodo).
    """
    __tablename__ = "subperiods"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(default=1)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    is_closed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("period_id", "position", name="uq_subperiod_period_position"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Subperiod {self.name} period={self.period_id}>"


class EvaluationType(Base):
    """Tipo de evaluación (`tipos_evaluacion`, Fase F).

    P1/P2/P3/FINAL con `peso` para el promedio ponderado.
    """
    __tablename__ = "evaluation_types"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    code: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(80))
    weight: Mapped[float] = mapped_column(Float, default=25.0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "institution_id", "code", name="uq_evaluation_type_institution_code"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<EvaluationType {self.code} w={self.weight}>"


class Evaluation(Base):
    """Evaluación de un curso para un grupo en un período (`evaluaciones`)."""
    __tablename__ = "evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int | None] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="SET NULL"), index=True
    )
    subperiod_id: Mapped[int | None] = mapped_column(
        ForeignKey("subperiods.id", ondelete="SET NULL"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    salon_id: Mapped[int | None] = mapped_column(
        ForeignKey("salons.id", ondelete="SET NULL"), index=True
    )
    evaluation_type_id: Mapped[int] = mapped_column(
        ForeignKey("evaluation_types.id", ondelete="RESTRICT"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "period_id",
            "subject_id",
            "salon_id",
            "evaluation_type_id",
            name="uq_evaluation_group",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Evaluation {self.name} subject={self.subject_id}>"


class GradeNote(Base):
    """Nota de un estudiante en una evaluación (`notas`, Fase F)."""
    __tablename__ = "notas"

    id: Mapped[int] = mapped_column(primary_key=True)
    evaluation_id: Mapped[int] = mapped_column(
        ForeignKey("evaluations.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    score: Mapped[float | None] = mapped_column(Float)
    comment: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "evaluation_id", "enrollment_id", name="uq_nota_evaluation_enrollment"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GradeNote evaluation={self.evaluation_id} enrollment={self.enrollment_id}>"
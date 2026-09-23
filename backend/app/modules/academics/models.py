"""Modelos del módulo Académico: estructura académica configurable.

Se adapta al tipo de institución:
- Universidad:  Carrera (programa) -> Ciclo/Semestre (grado) -> Materia (con créditos)
- Colegio:      Nivel (programa)   -> Grado (grado)         -> Sección (A, B) -> Materia
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

TIPOS_PROGRAMA = ("carrera", "nivel")


class AcademicProgram(Base):
    """Programa académico: Carrera (universidad) o Nivel (colegio)."""
    __tablename__ = "academic_programs"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(150))
    # "carrera" (universidad) | "nivel" (colegio)
    kind: Mapped[str] = mapped_column(String(20), index=True)
    code: Mapped[str | None] = mapped_column(String(20))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    grades: Mapped[list["GradeLevel"]] = relationship(
        back_populates="program", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<AcademicProgram {self.name} ({self.kind})>"


class GradeLevel(Base):
    """Grado dentro de un programa: Semestre/Ciclo (universidad) o Grado (colegio)."""
    __tablename__ = "grade_levels"

    id: Mapped[int] = mapped_column(primary_key=True)
    program_id: Mapped[int] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    order_index: Mapped[int] = mapped_column(Integer, default=1)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    program: Mapped[AcademicProgram] = relationship(back_populates="grades")
    sections: Mapped[list["Section"]] = relationship(
        back_populates="grade", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<GradeLevel {self.name}>"


class Section(Base):
    """Sección/paralelo de un grado (típico de colegio: A, B, C)."""
    __tablename__ = "sections"

    id: Mapped[int] = mapped_column(primary_key=True)
    grade_id: Mapped[int] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(30))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    grade: Mapped[GradeLevel] = relationship(back_populates="sections")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Section {self.name}>"


class Subject(Base):
    """Materia/asignatura de un programa (con créditos para universidad)."""
    __tablename__ = "subjects"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    program_id: Mapped[int | None] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="SET NULL"), index=True
    )
    grade_id: Mapped[int | None] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(String(150))
    code: Mapped[str | None] = mapped_column(String(20))
    credits: Mapped[int] = mapped_column(Integer, default=0)
    weekly_hours: Mapped[float] = mapped_column(Float, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Subject {self.name}>"
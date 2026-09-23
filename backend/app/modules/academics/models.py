"""Modelos del módulo Académico: estructura académica configurable.

Se adapta al tipo de institución:
- Universidad:  Carrera (programa) -> Ciclo/Semestre (grado) -> Materia (con créditos)
- Colegio:      Nivel (programa)   -> Grado (grado)         -> Sección (A, B) -> Materia
"""
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

TIPOS_PROGRAMA = ("carrera", "nivel")
TIPOS_TURNO = ("manana", "tarde", "noche")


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


class StudyPlan(Base):
    """Plan de estudios de un programa (malla curricular, Fase C).

    Equivale a `planes_estudio` de la propuesta: agrupa los cursos
    obligatorios de la carrera/nivel con sus créditos requeridos.
    """
    __tablename__ = "study_plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    program_id: Mapped[int] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(String(300))
    total_credits: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    courses: Mapped[list["StudyPlanCourse"]] = relationship(
        back_populates="plan", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<StudyPlan {self.name}>"


class StudyPlanCourse(Base):
    """Curso dentro de un plan de estudios (`plan_estudio_cursos`)."""
    __tablename__ = "study_plan_courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    plan_id: Mapped[int] = mapped_column(
        ForeignKey("study_plans.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    # None = usa los créditos de la materia
    credits: Mapped[int | None] = mapped_column(Integer)
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=1)

    plan: Mapped[StudyPlan] = relationship(back_populates="courses")

    __table_args__ = (
        UniqueConstraint("plan_id", "subject_id", name="uq_plan_course_subject"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<StudyPlanCourse plan={self.plan_id} subject={self.subject_id}>"


class Classroom(Base):
    """Aula física de la institución (`aulas`)."""
    __tablename__ = "classrooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(60))
    capacity: Mapped[int] = mapped_column(Integer, default=30)
    notes: Mapped[str | None] = mapped_column(String(250))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Classroom {self.name}>"


class Salon(Base):
    """Salón de clase por período académico (`salones`).

    Para colegio: período + grado + sección + turno (mañana/tarde/noche).
    Para universidad: período + ciclo/semestre, sin sección; capacidad y
    aula opcionales. Es la entidad que escribirá la matrícula (Fase D) y
    valida los cupos (ocupación vs capacidad).
    """
    __tablename__ = "salons"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="RESTRICT"), index=True
    )
    grade_id: Mapped[int] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="RESTRICT"), index=True
    )
    section_id: Mapped[int | None] = mapped_column(
        ForeignKey("sections.id", ondelete="SET NULL"), index=True
    )
    classroom_id: Mapped[int | None] = mapped_column(
        ForeignKey("classrooms.id", ondelete="SET NULL"), index=True
    )
    # manana, tarde, noche
    shift: Mapped[str | None] = mapped_column(String(20), index=True)
    capacity: Mapped[int] = mapped_column(Integer, default=30)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "period_id", "grade_id", "section_id", name="uq_salon_period_grade_section"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Salon period={self.period_id} grade={self.grade_id} section={self.section_id}>"
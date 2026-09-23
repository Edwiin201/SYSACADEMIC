"""Modelos del módulo Horarios.

Un horario asigna una materia (y opcionalmente docente y aula) a un día
y franja horaria dentro de un programa, grado y sección.
"""
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    String,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

DIAS_SEMANA = ("lunes", "martes", "miercoles", "jueves", "viernes", "sabado")


class Schedule(Base):
    __tablename__ = "schedules"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    program_id: Mapped[int] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="CASCADE"), index=True
    )
    grade_id: Mapped[int] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="CASCADE"), index=True
    )
    section_id: Mapped[int | None] = mapped_column(
        ForeignKey("sections.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    teacher_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    # Asignación docente de la que cuelga este horario (Fase E)
    assignment_id: Mapped[int | None] = mapped_column(
        ForeignKey("teacher_assignments.id", ondelete="SET NULL"), index=True
    )
    day_of_week: Mapped[str] = mapped_column(String(10), index=True)
    start_time: Mapped[datetime.time] = mapped_column(Time)
    end_time: Mapped[datetime.time] = mapped_column(Time)
    classroom: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Schedule {self.day_of_week} {self.start_time}-{self.end_time}>"


class TeacherAssignment(Base):
    """Asignación docente: quién dicta qué materia a qué grupo (Fase E).

    Equivale a `asignaciones_docentes` de la propuesta: un curso (materia)
    dictado por un docente a un programa/grado/sección, con salón opcional.
    El horario semanal (`schedules.assignment_id`) cuelga de esta asignación
    y las sesiones de clase (Fase E) se generan desde ella.

    `period_id` es opcional: los horarios semanales son plantillas
    reutilizables entre períodos; el período real de cada sesión lo aporta
    la matrícula del estudiante.
    """
    __tablename__ = "teacher_assignments"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int | None] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="SET NULL"), index=True
    )
    teacher_id: Mapped[int | None] = mapped_column(
        ForeignKey("teachers.id", ondelete="SET NULL"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    program_id: Mapped[int] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="RESTRICT"), index=True
    )
    grade_id: Mapped[int] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="RESTRICT"), index=True
    )
    section_id: Mapped[int | None] = mapped_column(
        ForeignKey("sections.id", ondelete="SET NULL"), index=True
    )
    salon_id: Mapped[int | None] = mapped_column(
        ForeignKey("salons.id", ondelete="SET NULL"), index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        # Identidad lógica de la asignación (PG trata NULLs como distintos,
        # por eso el find-or-create en Python hace el match exacto).
        UniqueConstraint(
            "period_id",
            "teacher_id",
            "subject_id",
            "program_id",
            "grade_id",
            "section_id",
            "salon_id",
            name="uq_teacher_assignment_group",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"<TeacherAssignment teacher={self.teacher_id} "
            f"subject={self.subject_id} group={self.program_id}/{self.grade_id}/{self.section_id}>"
        )
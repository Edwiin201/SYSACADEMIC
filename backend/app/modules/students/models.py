"""Modelos del módulo Estudiantes: registro y matrícula.

- Estudiante: datos personales y expediente (con datos del representante
  para el caso de colegio).
- Matrícula: inscripción del estudiante en un período, programa, grado
  y sección específicos.
"""
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

TIPOS_DOCUMENTO = ("dni", "carnet", "pasaporte", "otros")
GENEROS = ("masculino", "femenino", "otros")
ESTADOS_MATRICULA = ("activo", "retirado", "egresado", "suspendido")
ESTADOS_LISTA_ESPERA = ("esperando", "admitido", "retirado")


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    # Datos demográficos en tabla personas (Fase B)
    person_id: Mapped[int | None] = mapped_column(
        ForeignKey("persons.id", ondelete="RESTRICT"), unique=True, index=True
    )
    # Cuenta de usuario asociada (role = estudiante o representante)
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), unique=True
    )
    first_name: Mapped[str] = mapped_column(String(80))
    last_name: Mapped[str] = mapped_column(String(80))
    document_type: Mapped[str] = mapped_column(String(20), default="dni")
    document_number: Mapped[str] = mapped_column(String(20), index=True)
    birth_date: Mapped[date | None] = mapped_column(Date)
    gender: Mapped[str | None] = mapped_column(String(20))
    address: Mapped[str | None] = mapped_column(String(300))
    phone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(120))
    # Datos del representante (importante en colegios)
    representative_name: Mapped[str | None] = mapped_column(String(150))
    representative_phone: Mapped[str | None] = mapped_column(String(30))
    representative_email: Mapped[str | None] = mapped_column(String(120))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    enrollments: Mapped[list["Enrollment"]] = relationship(
        back_populates="student", cascade="all, delete-orphan"
    )

    __table_args__ = (
        UniqueConstraint(
            "institution_id", "document_type", "document_number",
            name="uq_student_document",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Student {self.first_name} {self.last_name}>"


class Enrollment(Base):
    """Matrícula de un estudiante en un período académico."""
    __tablename__ = "enrollments"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="RESTRICT"), index=True
    )
    program_id: Mapped[int] = mapped_column(
        ForeignKey("academic_programs.id", ondelete="RESTRICT"), index=True
    )
    grade_id: Mapped[int] = mapped_column(
        ForeignKey("grade_levels.id", ondelete="RESTRICT"), index=True
    )
    section_id: Mapped[int | None] = mapped_column(
        ForeignKey("sections.id", ondelete="RESTRICT"), index=True
    )
    # Salón de clase del período (Fase C: malla curricular, salones y aulas)
    salon_id: Mapped[int | None] = mapped_column(
        ForeignKey("salons.id", ondelete="RESTRICT"), index=True
    )
    # activo, retirado, egresado, suspendido
    status: Mapped[str] = mapped_column(String(20), default="activo", index=True)
    enrolled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    student: Mapped[Student] = relationship(back_populates="enrollments")

    __table_args__ = (
        UniqueConstraint(
            "student_id", "period_id",
            name="uq_enrollment_student_period",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Enrollment student={self.student_id} period={self.period_id}>"


class EnrollmentCourse(Base):
    """Curso inscrito en una matrícula (`matricula_cursos`, Fase D).

    Se puebla automáticamente desde los cursos obligatorios del plan de
    estudios del programa al matricular con salón.
    """
    __tablename__ = "enrollment_courses"

    id: Mapped[int] = mapped_column(primary_key=True)
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[int] = mapped_column(
        ForeignKey("subjects.id", ondelete="RESTRICT"), index=True
    )
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)
    credits: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "subject_id", name="uq_enrollment_course_subject"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<EnrollmentCourse enroll={self.enrollment_id} subject={self.subject_id}>"


class SalonWaitlist(Base):
    """Cola de espera de un salón lleno (`salon_lista_espera`, Fase D).

    Equivalente Python a `sp_solicitar_matricula`: cuando la ocupación del
    salón alcanza su capacidad, el estudiante entra a la cola con
    posición = MAX(posición) + 1 dentro de la misma transacción.
    """
    __tablename__ = "salon_waitlist"

    id: Mapped[int] = mapped_column(primary_key=True)
    salon_id: Mapped[int] = mapped_column(
        ForeignKey("salons.id", ondelete="CASCADE"), index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, index=True)
    # esperando, admitido, retirado
    status: Mapped[str] = mapped_column(String(20), default="esperando", index=True)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "salon_id", "student_id", name="uq_waitlist_salon_student"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<SalonWaitlist salon={self.salon_id} student={self.student_id} pos={self.position}>"
"""Modelos del módulo Personas: persona compartida, docentes y apoderados.

Replica la propuesta de la tesis:
- personas: datos demográficos compartidos por cualquier rol.
- docentes: docente (persona + usuario) con código y especialidad.
- apoderados: padre/representante (persona + usuario opcional).
- estudiante_apoderado: relación N:M con parentesco y permisos de recojo.
"""
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

TIPOS_DOCUMENTO = ("dni", "carnet", "pasaporte", "otros")


class Person(Base):
    """Datos demográficos de una persona (estudiante, docente, apoderado)."""
    __tablename__ = "persons"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_type: Mapped[str] = mapped_column(String(20), default="dni")
    document_number: Mapped[str] = mapped_column(String(30), index=True)
    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    birth_date: Mapped[date | None] = mapped_column(Date)
    gender: Mapped[str | None] = mapped_column(String(20))
    phone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(150))
    address: Mapped[str | None] = mapped_column(String(250))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "document_type", "document_number", name="uq_person_document"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Person {self.document_type}:{self.document_number} {self.first_name}>"


class Teacher(Base):
    """Docente de la institución (persona + cuenta de usuario)."""
    __tablename__ = "teachers"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="RESTRICT"), index=True
    )
    person_id: Mapped[int] = mapped_column(
        ForeignKey("persons.id", ondelete="RESTRICT"), unique=True
    )
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), unique=True
    )
    code: Mapped[str] = mapped_column(String(30))
    specialty: Mapped[str | None] = mapped_column(String(150))
    hire_date: Mapped[date | None] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "institution_id", "code", name="uq_teacher_institution_code"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Teacher {self.code}>"


class Guardian(Base):
    """Apoderado/representante de uno o más estudiantes."""
    __tablename__ = "guardians"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="RESTRICT"), index=True
    )
    person_id: Mapped[int] = mapped_column(
        ForeignKey("persons.id", ondelete="RESTRICT"), unique=True
    )
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), unique=True
    )
    occupation: Mapped[str | None] = mapped_column(String(120))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Guardian #{self.id}>"


class StudentGuardian(Base):
    """Relación N:M estudiante <-> apoderado."""
    __tablename__ = "student_guardians"

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), primary_key=True
    )
    guardian_id: Mapped[int] = mapped_column(
        ForeignKey("guardians.id", ondelete="CASCADE"), primary_key=True
    )
    relationship: Mapped[str] = mapped_column(String(40), default="representante")
    is_primary_contact: Mapped[bool] = mapped_column(Boolean, default=False)
    authorized_pickup: Mapped[bool] = mapped_column(Boolean, default=False)

    def __repr__(self) -> str:  # pragma: no cover
        return f"<StudentGuardian student={self.student_id} guardian={self.guardian_id}>"
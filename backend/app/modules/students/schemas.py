"""Esquemas Pydantic del módulo Estudiantes."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.modules.students.models import (
    ESTADOS_MATRICULA,
    GENEROS,
    TIPOS_DOCUMENTO,
)


class StudentCreate(BaseModel):
    first_name: str = Field(min_length=2, max_length=80)
    last_name: str = Field(min_length=2, max_length=80)
    document_type: str = Field(default="dni", max_length=20)
    document_number: str = Field(min_length=4, max_length=20)
    birth_date: date | None = None
    gender: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    representative_name: str | None = Field(default=None, max_length=150)
    representative_phone: str | None = Field(default=None, max_length=30)
    representative_email: EmailStr | None = None
    # Si es True (por defecto), se crea la cuenta de usuario del estudiante
    create_account: bool = True

    @model_validator(mode="after")
    def validar(self):
        if self.document_type not in TIPOS_DOCUMENTO:
            raise ValueError(
                f"Tipo de documento inválido. Debe ser uno de: {', '.join(TIPOS_DOCUMENTO)}"
            )
        if self.gender is not None and self.gender not in GENEROS:
            raise ValueError(f"Género inválido. Debe ser uno de: {', '.join(GENEROS)}")
        return self


class StudentUpdate(BaseModel):
    first_name: str = Field(min_length=2, max_length=80)
    last_name: str = Field(min_length=2, max_length=80)
    document_type: str = Field(default="dni", max_length=20)
    document_number: str = Field(min_length=4, max_length=20)
    birth_date: date | None = None
    gender: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    representative_name: str | None = Field(default=None, max_length=150)
    representative_phone: str | None = Field(default=None, max_length=30)
    representative_email: EmailStr | None = None

    @model_validator(mode="after")
    def validar(self):
        if self.document_type not in TIPOS_DOCUMENTO:
            raise ValueError(
                f"Tipo de documento inválido. Debe ser uno de: {', '.join(TIPOS_DOCUMENTO)}"
            )
        return self


class StudentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    user_id: int | None
    first_name: str
    last_name: str
    document_type: str
    document_number: str
    birth_date: date | None
    gender: str | None
    address: str | None
    phone: str | None
    email: EmailStr | None
    representative_name: str | None
    representative_phone: str | None
    representative_email: EmailStr | None
    is_active: bool
    created_at: datetime


class EnrollmentCreate(BaseModel):
    student_id: int
    period_id: int
    program_id: int
    grade_id: int
    section_id: int | None = None
    salon_id: int | None = None
    status: str = "activo"

    @model_validator(mode="after")
    def validar(self):
        if self.status not in ESTADOS_MATRICULA:
            raise ValueError(
                f"Estado de matrícula inválido. Debe ser uno de: {', '.join(ESTADOS_MATRICULA)}"
            )
        return self


class EnrollmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    student_id: int
    period_id: int
    program_id: int
    grade_id: int
    section_id: int | None
    salon_id: int | None
    status: str
    enrolled_at: datetime


class Message(BaseModel):
    detail: str
"""Esquemas Pydantic del módulo Personas (docentes y apoderados)."""
from datetime import date

from pydantic import BaseModel, EmailStr, Field


class PersonaBase(BaseModel):
    first_name: str = Field(min_length=2, max_length=100)
    last_name: str = Field(min_length=2, max_length=100)
    document_type: str = Field(default="dni", max_length=20)
    document_number: str = Field(min_length=1, max_length=30)
    birth_date: date | None = None
    gender: str | None = Field(default=None, max_length=20)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=250)


class TeacherCreate(PersonaBase):
    code: str | None = Field(default=None, max_length=30)
    specialty: str | None = Field(default=None, max_length=150)
    hire_date: date | None = None
    create_account: bool = True


class TeacherUpdate(BaseModel):
    code: str | None = Field(default=None, max_length=30)
    specialty: str | None = Field(default=None, max_length=150)
    hire_date: date | None = None
    is_active: bool | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=250)


class GuardianCreate(PersonaBase):
    occupation: str | None = Field(default=None, max_length=120)
    create_account: bool = False
    student_id: int | None = None
    relationship: str = Field(default="representante", max_length=40)
    is_primary_contact: bool = False
    authorized_pickup: bool = False


class GuardianUpdate(BaseModel):
    occupation: str | None = Field(default=None, max_length=120)
    is_active: bool | None = None
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=250)


class GuardianLink(BaseModel):
    guardian_id: int
    relationship: str = Field(default="representante", max_length=40)
    is_primary_contact: bool = False
    authorized_pickup: bool = False
"""Esquemas Pydantic del módulo Académico."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.academics.models import TIPOS_PROGRAMA


class AcademicProgramCreate(BaseModel):
    name: str = Field(min_length=3, max_length=150)
    kind: str = Field(description="carrera (universidad) | nivel (colegio)")
    code: str | None = Field(default=None, max_length=20)
    is_active: bool = True

    @model_validator(mode="after")
    def validar_kind(self):
        if self.kind not in TIPOS_PROGRAMA:
            raise ValueError(
                f"Tipo de programa inválido. Debe ser uno de: {', '.join(TIPOS_PROGRAMA)}"
            )
        return self


class AcademicProgramRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    name: str
    kind: str
    code: str | None
    is_active: bool
    created_at: datetime


class GradeLevelCreate(BaseModel):
    program_id: int
    name: str = Field(min_length=1, max_length=80)
    order_index: int = Field(default=1, ge=1)
    is_active: bool = True


class GradeLevelRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    program_id: int
    name: str
    order_index: int
    is_active: bool
    created_at: datetime


class SectionCreate(BaseModel):
    grade_id: int
    name: str = Field(min_length=1, max_length=30)
    is_active: bool = True


class SectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    grade_id: int
    name: str
    is_active: bool
    created_at: datetime


class SubjectCreate(BaseModel):
    name: str = Field(min_length=3, max_length=150)
    code: str | None = Field(default=None, max_length=20)
    program_id: int | None = None
    grade_id: int | None = None
    credits: int = Field(default=0, ge=0)
    weekly_hours: float = Field(default=0, ge=0)
    is_active: bool = True


class SubjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    name: str
    code: str | None
    program_id: int | None
    grade_id: int | None
    credits: int
    weekly_hours: float
    is_active: bool
    created_at: datetime


class Message(BaseModel):
    detail: str
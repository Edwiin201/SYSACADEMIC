"""Esquemas Pydantic del módulo Institutions."""
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.modules.institutions.models import TIPOS_INSTITUCION, TIPOS_PERIODO


# ── Institución ───────────────────────────────────────────────────
class InstitutionCreate(BaseModel):
    name: str = Field(min_length=3, max_length=200)
    type: str = Field(description="universidad | colegio")
    acronym: str | None = Field(default=None, max_length=20)
    ruc: str | None = Field(default=None, max_length=20)
    address: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None

    @model_validator(mode="after")
    def validar_tipo(self):
        if self.type not in TIPOS_INSTITUCION:
            raise ValueError(
                f"Tipo de institución inválido. Debe ser: {', '.join(TIPOS_INSTITUCION)}"
            )
        return self


class InstitutionUpdate(InstitutionCreate):
    pass


class InstitutionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    type: str
    acronym: str | None
    ruc: str | None
    address: str | None
    phone: str | None
    email: EmailStr | None
    created_at: datetime


# ── Período académico ─────────────────────────────────────────────
class AcademicPeriodCreate(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    period_type: str
    start_date: date
    end_date: date
    is_active: bool = False

    @model_validator(mode="after")
    def validar(self):
        if self.period_type not in TIPOS_PERIODO:
            raise ValueError(
                f"Tipo de período inválido. Debe ser uno de: {', '.join(TIPOS_PERIODO)}"
            )
        if self.end_date < self.start_date:
            raise ValueError("La fecha de fin no puede ser anterior a la de inicio")
        return self


class AcademicPeriodRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    name: str
    period_type: str
    start_date: date
    end_date: date
    is_active: bool
    created_at: datetime


# ── Escala de notas ───────────────────────────────────────────────
class GradingScaleCreate(BaseModel):
    name: str = Field(min_length=3, max_length=80)
    max_value: float = Field(gt=0)
    min_pass_value: float = Field(ge=0)

    @model_validator(mode="after")
    def validar(self):
        if self.min_pass_value >= self.max_value:
            raise ValueError(
                "La nota mínima aprobatoria debe ser menor al valor máximo"
            )
        return self


class GradingScaleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    name: str
    max_value: float
    min_pass_value: float
    created_at: datetime


class Message(BaseModel):
    detail: str
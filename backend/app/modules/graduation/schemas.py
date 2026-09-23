"""Esquemas Pydantic del módulo Egreso (Fase H)."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.graduation.models import TIPOS_EGRESO


class GraduationCreate(BaseModel):
    enrollment_id: int
    tipo: str = "EGRESO"
    fecha: date
    motivo: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def validar_tipo(self):
        if self.tipo not in TIPOS_EGRESO:
            raise ValueError(
                f"Tipo de egreso inválido. Use: {', '.join(TIPOS_EGRESO)}"
            )
        return self


class GraduationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    enrollment_id: int
    tipo: str
    fecha: date
    promedio_final: float | None
    creditos_aprobados: int
    motivo: str | None
    creado_en: datetime


class Message(BaseModel):
    detail: str
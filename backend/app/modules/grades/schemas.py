"""Esquemas Pydantic del módulo Notas y Calificaciones."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.grades.models import TIPOS_NOTAS


class GradeUpsert(BaseModel):
    enrollment_id: int
    subject_id: int
    partial_one: float | None = Field(default=None, ge=0)
    partial_two: float | None = Field(default=None, ge=0)
    partial_three: float | None = Field(default=None, ge=0)
    final_note: float | None = Field(default=None, ge=0)
    comment: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def validar(self):
        for name, value in {
            "partial_one": self.partial_one,
            "partial_two": self.partial_two,
            "partial_three": self.partial_three,
            "final_note": self.final_note,
        }.items():
            if value is not None and value > 20:
                raise ValueError(f"{name} no puede superar 20")
        return self


class GradeBulkCreate(BaseModel):
    """Lista de notas para registrar (upsert) de una vez."""
    items: list[GradeUpsert]


class GradeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    enrollment_id: int
    subject_id: int
    partial_one: float | None
    partial_two: float | None
    partial_three: float | None
    final_note: float | None
    comment: str | None
    recorded_at: datetime


class GradeOut(GradeRead):
    """GradeRead + promedio calculado y estado aprobado/desaprobado."""
    average: float | None = None
    passed: bool | None = None
    missing_partials: int = 0


class Message(BaseModel):
    detail: str
"""Esquemas Pydantic del módulo Notas y Calificaciones."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.grades.models import TIPOS_NOTAS


# ------------------------------ Fase F: evaluaciones -------------------------

class EvaluationTypeCreate(BaseModel):
    code: str = Field(min_length=1, max_length=20, pattern="^[a-z0-9_]+$")
    name: str = Field(min_length=1, max_length=80)
    weight: float = Field(default=25.0, ge=0, le=100)


class EvaluationTypeUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    weight: float | None = Field(default=None, ge=0, le=100)
    is_active: bool | None = None


class EvaluationCreate(BaseModel):
    period_id: int | None = None
    subject_id: int
    salon_id: int | None = None
    evaluation_type_id: int
    subperiod_id: int | None = None


class EvaluationNotaItem(BaseModel):
    enrollment_id: int
    score: float | None = Field(default=None, ge=0, le=20)


class EvaluationNotasCreate(BaseModel):
    """Notas de una evaluación para varias matrículas (upsert)."""
    items: list[EvaluationNotaItem] = Field(min_length=1)


class SubperiodCreate(BaseModel):
    period_id: int
    name: str = Field(min_length=1, max_length=80)
    position: int = Field(default=1, ge=1)


# ------------------------------------- Legacy --------------------------------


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
"""Esquemas Pydantic del módulo Horarios."""
from datetime import datetime, time

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.schedules.models import DIAS_SEMANA


class ScheduleCreate(BaseModel):
    program_id: int
    grade_id: int
    section_id: int | None = None
    subject_id: int
    # Fase E: docente y salón se resuelven en una asignación docente.
    teacher_id: int | None = None
    salon_id: int | None = None
    # Legacy: id de usuario docente (se mantiene por compatibilidad).
    teacher_user_id: int | None = None
    day_of_week: str
    start_time: time
    end_time: time
    classroom: str | None = Field(default=None, max_length=50)

    @model_validator(mode="after")
    def validar(self):
        if self.day_of_week not in DIAS_SEMANA:
            raise ValueError(
                f"Día inválido. Debe ser uno de: {', '.join(DIAS_SEMANA)}"
            )
        if self.end_time <= self.start_time:
            raise ValueError("La hora de fin debe ser posterior a la de inicio")
        return self


class ScheduleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    program_id: int
    grade_id: int
    section_id: int | None
    subject_id: int
    teacher_user_id: int | None
    day_of_week: str
    start_time: time
    end_time: time
    classroom: str | None
    created_at: datetime


class Message(BaseModel):
    detail: str
"""Esquemas Pydantic del módulo Asistencia."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.attendance.models import ESTADOS_ASISTENCIA


class AttendanceItem(BaseModel):
    enrollment_id: int
    status: str

    @model_validator(mode="after")
    def validar(self):
        if self.status not in ESTADOS_ASISTENCIA:
            raise ValueError(
                f"Estado de asistencia inválido. Debe ser uno de: {', '.join(ESTADOS_ASISTENCIA)}"
            )
        return self


class AttendanceBulkCreate(BaseModel):
    date: date
    items: list[AttendanceItem] = Field(min_length=1)
    # Fase E: asignación docente de la sesión. Sin él se usa la sesión
    # "genérica" del salón del grupo (comportamiento legacy).
    assignment_id: int | None = None


class AttendanceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    enrollment_id: int
    date: date
    status: str
    created_at: datetime


class Message(BaseModel):
    detail: str
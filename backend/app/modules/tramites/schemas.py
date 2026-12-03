"""Esquemas del módulo Solicitudes de trámite."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

ESTADOS_SOLICITUD = ("PENDIENTE", "APROBADA", "RECHAZADA", "ENTREGADA", "CANCELADA")


class TipoSolicitudCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str = Field(min_length=3, max_length=120)
    description: str | None = Field(default=None, max_length=300)
    requires_enrollment: bool = True
    is_active: bool = True

    @model_validator(mode="after")
    def normalizar_codigo(self):
        self.code = self.code.strip().lower().replace(" ", "-")
        if not self.code:
            raise ValueError("El código no puede estar vacío")
        return self


class TipoSolicitudRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    code: str
    name: str
    description: str | None
    requires_enrollment: bool
    is_active: bool
    created_at: datetime


class SolicitudCreate(BaseModel):
    tipo_id: int
    detalle: str | None = Field(default=None, max_length=1000)
    # Solo lo envía el administrador cuando registra en nombre del estudiante.
    student_id: int | None = None
    enrollment_id: int | None = None


class SolicitudUpdate(BaseModel):
    estado: str
    respuesta: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validar_estado(self):
        if self.estado not in ESTADOS_SOLICITUD:
            raise ValueError(
                f"Estado inválido. Debe ser uno de: {', '.join(ESTADOS_SOLICITUD)}"
            )
        return self


class Message(BaseModel):
    detail: str
"""Esquemas Pydantic del módulo Auth."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

ROLES_PERMITIDOS = (
    "super_admin",
    "admin_institucional",
    "admin",  # compatibilidad con clientes anteriores
    "docente",
    "estudiante",
    "apoderado",
    "representante",  # compatibilidad con clientes anteriores
)


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(default="estudiante", max_length=30)

    @model_validator(mode="after")
    def validar_rol(self):
        if self.role not in ROLES_PERMITIDOS:
            raise ValueError(
                f"Rol inválido. Debe ser uno de: {', '.join(ROLES_PERMITIDOS)}"
            )
        return self


class UserUpdate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=150)
    password: str | None = Field(default=None, min_length=6, max_length=128)
    role: str = Field(default="estudiante", max_length=30)
    is_active: bool = True

    @model_validator(mode="after")
    def validar_rol(self):
        if self.role not in ROLES_PERMITIDOS:
            raise ValueError(
                f"Rol inválido. Debe ser uno de: {', '.join(ROLES_PERMITIDOS)}"
            )
        return self


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: EmailStr
    full_name: str
    role: str
    role_code: str
    is_active: bool
    created_at: datetime
    # Permisos RBAC del rol del usuario (se llena en /me)
    permisos: list[str] = []


class Message(BaseModel):
    detail: str

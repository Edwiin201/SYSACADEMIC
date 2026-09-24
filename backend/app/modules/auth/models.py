"""Modelos de datos del módulo Auth: usuarios, roles y permisos (RBAC)."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

# Mapeo rol RBAC -> rol legacy de la app (compatibilidad con el frontend).
# El SUPERADMIN y el administrador institucional se ven como "admin".
CODIGO_A_ROLE_LEGACY = {
    "SUPERADMIN": "admin",
    "ADMIN_INSTITUCION": "admin",
    "DOCENTE": "docente",
    "ESTUDIANTE": "estudiante",
    "APODERADO": "representante",
}


class Role(Base):
    """Rol del sistema: SUPERADMIN, ADMIN_INSTITUCION, DOCENTE, ESTUDIANTE, APODERADO."""
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(String(250))
    is_system: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Role {self.code}>"


class Permission(Base):
    """Permiso puntual del sistema: matrículas:gestionar, notas:registrar, etc."""
    __tablename__ = "permissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    module: Mapped[str] = mapped_column(String(50), index=True)
    description: Mapped[str | None] = mapped_column(String(200))

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Permission {self.code}>"


class RolePermission(Base):
    """Asignación de permisos a roles (matriz RBAC N:M)."""
    __tablename__ = "role_permissions"

    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True
    )
    permission_id: Mapped[int] = mapped_column(
        ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int | None] = mapped_column(
        ForeignKey("institutions.id", ondelete="RESTRICT"), index=True
    )
    person_id: Mapped[int | None] = mapped_column(
        ForeignKey("persons.id", ondelete="RESTRICT"), unique=True
    )
    role_id: Mapped[int | None] = mapped_column(
        ForeignKey("roles.id", ondelete="RESTRICT"), index=True
    )
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    hashed_password: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    role_obj: Mapped[Role | None] = relationship()

    @property
    def role(self) -> str:
        """Rol legacy derivado del rol RBAC (compatibilidad con el frontend)."""
        code = self.role_obj.code if self.role_obj else None
        # Ambos administradores conservan el rol legacy "admin". La
        # distinción exacta se expone por separado mediante `role_code`.
        if code in ("SUPERADMIN", "ADMIN_INSTITUCION"):
            return "admin"
        return CODIGO_A_ROLE_LEGACY.get(code or "", "estudiante")

    @property
    def role_code(self) -> str:
        """Código RBAC sin pérdida de información para clientes modernos."""
        return self.role_obj.code if self.role_obj else "ESTUDIANTE"

    def __repr__(self) -> str:  # pragma: no cover
        return f"<User {self.username} ({self.role})>"

"""Dependencias reutilizables de FastAPI (autenticación y permisos)."""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token
from app.modules.auth.models import Permission, RolePermission, User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Devuelve el usuario autenticado a partir del token JWT."""
    if credentials is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "No se envió token de autenticación"
        )
    user_id = decode_access_token(credentials.credentials)
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token inválido o expirado")
    user = db.get(User, int(user_id))
    if user is None or not user.is_active:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Usuario no encontrado o inactivo"
        )
    return user


def require_roles(*roles: str):
    """Factories de dependencia: restringe el acceso a ciertos roles."""

    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No tiene permisos para realizar esta acción"
            )
        return user

    return checker


def tiene_permiso(
    db: Session,
    user: User | None,
    permiso_codigo: str,
    institucion_id: int | None = None,
) -> bool:
    """Equivalente en Python de fn_usuario_tiene_permiso (Fase A).

    Verifica que el rol del usuario tenga el permiso puntual y, si se pasa
    institucion_id, que el usuario pertenezca a esa institucion.
    """
    if user is None or user.role_id is None or not user.is_active:
        return False
    permiso = db.scalar(select(Permission).where(Permission.code == permiso_codigo))
    if permiso is None:
        return False
    asignado = db.scalar(
        select(RolePermission).where(
            RolePermission.role_id == user.role_id,
            RolePermission.permission_id == permiso.id,
        )
    )
    if asignado is None:
        return False
    if institucion_id is not None and user.institution_id is not None:
        return user.institution_id == institucion_id
    return True


def listar_permisos(db: Session, user: User | None) -> list[str]:
    """Devuelve los codigos de permisos que tiene el rol del usuario."""
    if user is None or user.role_id is None:
        return []
    rows = db.execute(
        select(Permission.code)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .where(RolePermission.role_id == user.role_id)
        .order_by(Permission.code)
    ).all()
    return [code for (code,) in rows]


def require_permission(codigo: str):
    """Factory de dependencia: exige un permiso puntual (RBAC fino)."""

    def checker(
        user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        if not tiene_permiso(db, user, codigo):
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No tiene permisos para realizar esta acción"
            )
        return user

    return checker
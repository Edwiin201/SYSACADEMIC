"""Rutas HTTP del módulo Auth: login y gestión de usuarios."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, listar_permisos, require_roles
from app.core.tenant import get_active_institution
from app.core.security import create_access_token, hash_password, verify_password
from app.modules.auth.models import Role, User
from app.modules.auth.schemas import (
    LoginRequest,
    Message,
    TokenResponse,
    UserCreate,
    UserRead,
    UserUpdate,
)
from app.modules.auth.seed import codigo_para_usuario
from app.modules.institutions.models import Institution

router = APIRouter(prefix="/auth", tags=["Autenticación y usuarios"])


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    """Autentica un usuario y devuelve un token JWT."""
    user = db.scalar(select(User).where(User.username == data.username))
    if user is None or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Usuario o contraseña incorrectos"
        )
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El usuario está inactivo")
    return TokenResponse(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserRead)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Devuelve los datos del usuario autenticado y sus permisos RBAC."""
    data = UserRead.model_validate(user)
    data.permisos = listar_permisos(db, user)
    return data


@router.post("/users", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(
    data: UserCreate,
    db: Session = Depends(get_db),
    creator: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Crea un usuario nuevo. Solo accesible para administradores."""
    exists = db.scalar(
        select(User).where(
            or_(User.username == data.username, User.email == data.email)
        )
    )
    if exists:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "El nombre de usuario o el email ya existen"
        )
    target_role_code = codigo_para_usuario(data.role)
    if target_role_code == "SUPERADMIN" and creator.role_code != "SUPERADMIN":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo un superadministrador puede crear otro superadministrador",
        )
    rol = db.scalar(select(Role).where(Role.code == target_role_code))
    user = User(
        username=data.username,
        email=data.email,
        full_name=data.full_name,
        hashed_password=hash_password(data.password),
        role_id=rol.id if rol else None,
        institution_id=(
            None
            if target_role_code == "SUPERADMIN"
            else institution.id
        ),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.get("/users", response_model=list[UserRead])
def list_users(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Lista todos los usuarios. Solo accesible para administradores."""
    query = select(User)
    if admin.role_code != "SUPERADMIN":
        query = query.where(User.institution_id == admin.institution_id)
    return db.scalars(query.order_by(User.id)).all()


@router.put("/users/{user_id}", response_model=UserRead)
def update_user(
    user_id: int,
    data: UserUpdate,
    db: Session = Depends(get_db),
    creator: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Actualiza datos, rol y estado de un usuario (solo administradores)."""
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")

    # El admin institucional solo puede editar usuarios de SU institución y
    # nunca a un superadmin. El superadmin edita a cualquiera.
    if creator.role_code != "SUPERADMIN" and (
        target.role_code == "SUPERADMIN" or target.institution_id != institution.id
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "No puedes editar a ese usuario",
        )

    target_role_code = codigo_para_usuario(data.role)
    if target_role_code == "SUPERADMIN" and creator.role_code != "SUPERADMIN":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo un superadministrador puede asignar el rol de superadministrador",
        )

    email_owner = db.scalar(select(User).where(User.email == data.email))
    if email_owner is not None and email_owner.id != user_id:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "El email ya está en uso por otro usuario"
        )

    rol = db.scalar(select(Role).where(Role.code == target_role_code))
    target.email = data.email
    target.full_name = data.full_name
    target.role_id = rol.id if rol else target.role_id
    target.is_active = data.is_active
    if data.password:
        target.hashed_password = hash_password(data.password)
    db.commit()
    db.refresh(target)
    return target


@router.delete("/users/{user_id}", response_model=Message)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    creator: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Elimina un usuario. Protegido: no puedes eliminar tu propia cuenta."""
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    if target.id == creator.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "No puedes eliminar tu propia cuenta",
        )
    if creator.role_code != "SUPERADMIN" and (
        target.role_code == "SUPERADMIN" or target.institution_id != institution.id
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "No puedes eliminar a ese usuario",
        )
    db.delete(target)
    db.commit()
    return Message(detail="Usuario eliminado")

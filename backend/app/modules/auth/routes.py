"""Rutas HTTP del módulo Auth: login y gestión de usuarios."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, listar_permisos, require_roles
from app.core.security import create_access_token, hash_password, verify_password
from app.modules.auth.models import Role, User
from app.modules.auth.schemas import (
    LoginRequest,
    TokenResponse,
    UserCreate,
    UserRead,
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
    institucion = (
        db.get(Institution, creator.institution_id)
        if creator.institution_id is not None
        else db.scalar(select(Institution).limit(1))
    )
    user = User(
        username=data.username,
        email=data.email,
        full_name=data.full_name,
        hashed_password=hash_password(data.password),
        role_id=rol.id if rol else None,
        institution_id=(
            None
            if target_role_code == "SUPERADMIN"
            else (institucion.id if institucion else None)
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

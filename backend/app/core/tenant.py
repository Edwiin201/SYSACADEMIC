"""Contexto multi-institución (tenant) — Fase I.

Resuelve la "institución activa" de cada request:

- **SUPERADMIN** (global): puede apuntar a cualquier institución con el
  header `X-Institution-Id`; sin header usa la primera (comportamiento
  demo actual).
- **ADMIN_INSTITUCION / usuarios de institución**: siempre operan en su
  propia `institution_id`; intentar cambiar con el header responde 403.

Los listados y escrituras de los módulos se aíslan por este contexto:
cada consulta filtra por `institution_id == activa.id` y cada alta sella
`institution_id = activa.id`.
"""
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.modules.auth.models import User
from app.modules.institutions.models import Institution

HEADER_INSTITUCION = "X-Institution-Id"


def _es_superadmin(user: User) -> bool:
    return bool(user.role_obj and user.role_obj.code == "SUPERADMIN")


def _primera_institucion(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    return institution


def get_active_institution(
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Institution:
    """Dependencia: institución activa del request (multitenant)."""
    header = request.headers.get(HEADER_INSTITUCION)

    if _es_superadmin(user):
        if header:
            try:
                institution_id = int(header)
            except (TypeError, ValueError):
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    "El header X-Institution-Id debe ser un número",
                ) from None
            institution = db.get(Institution, institution_id)
            if institution is None:
                raise HTTPException(
                    status.HTTP_404_NOT_FOUND, "Institución no encontrada"
                )
            return institution
        return _primera_institucion(db)

    # Usuario institucional: solo su institución. El header se tolera únicamente
    # si apunta a su propia institución (lo envía el switcher del superadmin).
    if header:
        try:
            header_id = int(header)
        except (TypeError, ValueError):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El header X-Institution-Id debe ser un número",
            ) from None
        if user.institution_id is not None and header_id != user.institution_id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Tu usuario solo puede operar en su institución",
            )
    if user.institution_id is None:
        return _primera_institucion(db)
    institution = db.get(Institution, user.institution_id)
    if institution is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Institución no encontrada"
        )
    return institution
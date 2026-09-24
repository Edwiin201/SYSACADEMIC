"""Rutas HTTP del módulo Auditoría (traza de acciones críticas, Fase H).

Lectura del historial: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_roles
from app.modules.audit.models import AuditLog
from app.modules.auth.models import User

router = APIRouter(prefix="/audit", tags=["Auditoría"])

admin_only = require_roles("admin")

OPERACIONES_VALIDAS = ("INSERT", "UPDATE", "DELETE")


@router.get("", response_model=list[dict])
def list_audit(
    tabla: str | None = None,
    operacion: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
):
    """Historial de auditoría (más reciente primero), con filtros opcionales."""
    if operacion and operacion.upper() not in OPERACIONES_VALIDAS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Operación inválida. Use: {', '.join(OPERACIONES_VALIDAS)}",
        )
    query = select(AuditLog)
    if admin.role_code != "SUPERADMIN":
        query = query.where(AuditLog.institution_id == admin.institution_id)
    if tabla:
        query = query.where(AuditLog.tabla == tabla)
    if operacion:
        query = query.where(AuditLog.operacion == operacion.upper())
    entries = db.scalars(query.order_by(AuditLog.fecha.desc()).limit(limit)).all()
    return [
        {
            "id": e.id,
            "institution_id": e.institution_id,
            "user_id": e.user_id,
            "username": e.username,
            "tabla": e.tabla,
            "operacion": e.operacion,
            "registro_id": e.registro_id,
            "detalle": e.detalle,
            "fecha": e.fecha,
        }
        for e in entries
    ]

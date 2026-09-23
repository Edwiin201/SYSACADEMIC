"""Servicio de auditoría: registro de acciones críticas (Fase H).

`registrar_auditoria` agrega la entrada sin hacer commit (el caller controla
la transacción); así la auditoría se persiste junto con la acción registrada.
"""
from app.modules.audit.models import AuditLog
from app.modules.auth.models import User


def registrar_auditoria(
    db,
    *,
    user: User | None,
    tabla: str,
    operacion: str,
    registro_id: int | None = None,
    detalle: dict | None = None,
    institution_id: int | None = None,
) -> None:
    """Agrega (sin commit) una entrada de auditoría en `auditoria`."""
    db.add(
        AuditLog(
            institution_id=institution_id,
            user_id=user.id if user else None,
            username=user.username if user else None,
            tabla=tabla,
            operacion=operacion,
            registro_id=registro_id,
            detalle=detalle,
        )
    )
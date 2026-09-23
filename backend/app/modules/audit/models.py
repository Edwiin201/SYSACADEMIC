"""Modelo del módulo Auditoría (`auditoria`, Fase H).

Registro de acciones críticas: update de nota, emisión/abono de cobros y
egreso. Es la implementación Python de la tabla `auditoria` de la propuesta
de tesis (usuario, tabla, operación, registro, detalle JSONB y fecha).
"""
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AuditLog(Base):
    __tablename__ = "auditoria"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int | None] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    username: Mapped[str | None] = mapped_column(String(80))
    # notas, pagos, cuentas_por_cobrar, expedientes_egreso, ...
    tabla: Mapped[str] = mapped_column(String(60), index=True)
    # INSERT | UPDATE | DELETE
    operacion: Mapped[str] = mapped_column(String(10), index=True)
    registro_id: Mapped[int | None] = mapped_column(BigInteger)
    detalle: Mapped[dict | None] = mapped_column(JSONB)
    fecha: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<AuditLog {self.operacion} {self.tabla} #{self.registro_id}>"
"""Modelos del módulo Solicitudes de trámite (tipos configurables + solicitudes).

- `tipos_solicitud`: catálogo de trámites disponibles por institución
  (constancia de estudios, transferencia, egreso, bachiller, carné, etc.).
  Es configurable: el administrador los crea, edita o desactiva.
- `solicitudes`: pedido concreto de un estudiante sobre un tipo, con flujo
  de estado PENDIENTE → APROBADA/RECHAZADA → ENTREGADA (o CANCELADA).
"""
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ESTADOS_SOLICITUD = ("PENDIENTE", "APROBADA", "RECHAZADA", "ENTREGADA", "CANCELADA")


class TipoSolicitud(Base):
    __tablename__ = "tipos_solicitud"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    # Código corto estable para agrupar/reportar (gracias a él, universidad y
    # colegio comparten nombres de trámite aunque difieran los catálogos).
    code: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(String(300))
    # True = la solicitud exige una matrícula activa del estudiante.
    requires_enrollment: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "institution_id", "code", name="uq_tipo_solicitud_institucion_code"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<TipoSolicitud {self.code}>"


class Solicitud(Base):
    __tablename__ = "solicitudes"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    tipo_id: Mapped[int] = mapped_column(
        ForeignKey("tipos_solicitud.id", ondelete="RESTRICT"), index=True
    )
    enrollment_id: Mapped[int | None] = mapped_column(
        ForeignKey("enrollments.id", ondelete="SET NULL"), index=True
    )
    # PENDIENTE | APROBADA | RECHAZADA | ENTREGADA | CANCELADA
    estado: Mapped[str] = mapped_column(String(20), default="PENDIENTE", index=True)
    # Motivo o nota del estudiante (p. ej. "Para trámite de convalidación").
    detalle: Mapped[str | None] = mapped_column(Text)
    # Respuesta o comentario del administrador al resolver.
    respuesta: Mapped[str | None] = mapped_column(Text)
    solicitado_por_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    resuelto_por_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    fecha_solicitud: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    fecha_resolucion: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Solicitud id={self.id} estado={self.estado}>"
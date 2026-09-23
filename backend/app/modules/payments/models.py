"""Modelos del módulo Pagos y Cobros.

- Concepto de pago: matrícula, pensión, carnet, etc. (configurables).
- Pago/cobro: obligación de un estudiante (matrícula) por un concepto
  dentro de un período, con monto, fecha de vencimiento, estado y
  abonos registrados.
"""
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

ESTADOS_PAGO = ("pendiente", "pagado", "parcial", "anulado")
METODOS_PAGO = ("efectivo", "transferencia", "tarjeta", "deposito", "otros")


class PaymentConcept(Base):
    __tablename__ = "payment_concepts"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    code: Mapped[str] = mapped_column(String(20), index=True)
    name: Mapped[str] = mapped_column(String(100))
    default_amount: Mapped[float] = mapped_column(Float, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("institution_id", "code", name="uq_concept_code"),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<PaymentConcept {self.code}: {self.name} ({self.default_amount})>"


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    period_id: Mapped[int] = mapped_column(
        ForeignKey("academic_periods.id", ondelete="RESTRICT"), index=True
    )
    concept_id: Mapped[int] = mapped_column(
        ForeignKey("payment_concepts.id", ondelete="RESTRICT"), index=True
    )
    amount: Mapped[float] = mapped_column(Float, default=0)
    due_date: Mapped[date | None] = mapped_column(Date)
    # pendiente, pagado, parcial, anulado
    status: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    paid_amount: Mapped[float] = mapped_column(Float, default=0)
    payment_method: Mapped[str | None] = mapped_column(String(20))
    reference: Mapped[str | None] = mapped_column(String(80))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "concept_id", "period_id",
            name="uq_payment_enrollment_concept_period",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Payment enrollment={self.enrollment_id} concept={self.concept_id} amount={self.amount}>"
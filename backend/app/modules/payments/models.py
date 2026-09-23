"""Modelos del módulo Pagos y Cobros.

- `PaymentConcept`: concepto de pago (matrícula, pensión, carnet...) configurable.
- `Payment`: **legacy** (obligación + abono en una misma fila). Se conserva y
  sus filas se migran a las tablas nuevas en Fase G.
- Fase G (propuesta de tesis): `Receivable` (`cuentas_por_cobrar`), `PaymentRecord`
  (`pagos`, cabecera) y `PaymentRecordDetail` (`pago_detalles`, abonos). Al
  registrar un pago se crea la cabecera + un abono y se recalcula el saldo y
  estado de la cuenta (`fn_aplicar_pago_cuenta`). Los endpoints legacy de `/payments`
  leen/escriben en estas tablas nuevas.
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
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

ESTADOS_PAGO = ("pendiente", "pagado", "parcial", "anulado")
ESTADOS_CUENTA = ESTADOS_PAGO
ESTADOS_PAGO_RECORD = ("realizado", "anulado")
METODOS_PAGO = ("efectivo", "transferencia", "tarjeta", "deposito", "otros")
TIPOS_BECA = ("PORCENTAJE", "MONTO")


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
    """Registro legacy: obligación + abono en una sola fila (antes de Fase G)."""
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


class Receivable(Base):
    """Cuenta por cobrar (`cuentas_por_cobrar`, Fase G).

    La deuda se descompone en `monto_original` y `saldo`. Cada abono se
    registra como `PaymentRecord` + `PaymentRecordDetail` y recalcula el
    saldo (equivalente Python a `fn_aplicar_pago_cuenta`).
    """
    __tablename__ = "cuentas_por_cobrar"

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
    monto_original: Mapped[float] = mapped_column(Float, default=0)
    saldo: Mapped[float] = mapped_column(Float, default=0)
    due_date: Mapped[date | None] = mapped_column(Date)
    # pendiente, pagado, parcial, anulado
    estado: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "concept_id", "period_id",
            name="uq_cuenta_enrollment_concept_period",
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Receivable enr={self.enrollment_id} concepto={self.concept_id} saldo={self.saldo}>"


class PaymentRecord(Base):
    """Cabecera de pago (`pagos`, Fase G)."""
    __tablename__ = "pagos"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    numero_operacion: Mapped[str | None] = mapped_column(String(80))
    medio: Mapped[str] = mapped_column(String(20), default="efectivo", index=True)
    monto_total: Mapped[float] = mapped_column(Float, default=0)
    # realizado, anulado
    estado: Mapped[str] = mapped_column(String(20), default="realizado", index=True)
    fecha: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    detalles: Mapped[list["PaymentRecordDetail"]] = relationship(
        back_populates="pago", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<PaymentRecord {self.medio} {self.monto_total}>"


class PaymentRecordDetail(Base):
    """Abono a una cuenta por cobrar (`pago_detalles`, Fase G)."""
    __tablename__ = "pago_detalles"

    id: Mapped[int] = mapped_column(primary_key=True)
    pago_id: Mapped[int] = mapped_column(
        ForeignKey("pagos.id", ondelete="CASCADE"), index=True
    )
    cuenta_id: Mapped[int] = mapped_column(
        ForeignKey("cuentas_por_cobrar.id", ondelete="CASCADE"), index=True
    )
    monto_abono: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    pago: Mapped[PaymentRecord] = relationship(back_populates="detalles")

    def __repr__(self) -> str:  # pragma: no cover
        return f"<PaymentRecordDetail pago={self.pago_id} cuenta={self.cuenta_id} abono={self.monto_abono}>"


class Scholarship(Base):
    """Convenio de beca (`becas_convenios`, Fase H).

    `tipo`: PORCENTAJE (descuento % sobre el monto) o MONTO (descuento fijo).
    """
    __tablename__ = "becas_convenios"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    # PORCENTAJE | MONTO
    tipo: Mapped[str] = mapped_column(String(20), default="PORCENTAJE", index=True)
    valor: Mapped[float] = mapped_column(Float, default=0)
    vigencia_fin: Mapped[date | None] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Scholarship {self.name} ({self.tipo} {self.valor})>"


class StudentBenefit(Base):
    """Beca asignada a un estudiante por período (`estudiante_beneficios`, Fase H).

    Se vincula a la matrícula (`enrollment_id`) por ser la unidad estudiante +
    período, conservando `student_id` como en la propuesta de tesis. `descuento`
    es un porcentaje adicional si aplica.
    """
    __tablename__ = "estudiante_beneficios"

    id: Mapped[int] = mapped_column(primary_key=True)
    institution_id: Mapped[int] = mapped_column(
        ForeignKey("institutions.id", ondelete="CASCADE"), index=True
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    enrollment_id: Mapped[int] = mapped_column(
        ForeignKey("enrollments.id", ondelete="CASCADE"), index=True
    )
    beca_id: Mapped[int] = mapped_column(
        ForeignKey("becas_convenios.id", ondelete="RESTRICT"), index=True
    )
    # % adicional si aplica (además del valor de la beca)
    descuento: Mapped[float] = mapped_column(Float, default=0)
    aplicado: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "enrollment_id", "beca_id", name="uq_beneficio_enrollment_beca"
        ),
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<StudentBenefit enr={self.enrollment_id} beca={self.beca_id}>"
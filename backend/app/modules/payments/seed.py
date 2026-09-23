"""Backfill de la Fase G: cobros legacy → cuentas por cobrar y pagos.

Cada fila de `payments` (legacy) se convierte en una cuenta por cobrar
(`cuentas_por_cobrar`) y, si tenía abono (`paid_amount > 0`), en un pago
(`pagos`) con su detalle (`pago_detalles`) que lo liquida. La tabla legacy
se conserva. Idempotente: solo migra cuentas que aún no existen.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.institutions.models import Institution
from app.modules.payments.models import (
    Payment,
    PaymentRecord,
    PaymentRecordDetail,
    Receivable,
)


def backfill_cuentas() -> None:
    db = SessionLocal()
    try:
        institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
        if institution is None:
            return
        legacy = db.scalars(select(Payment)).all()
        creadas = 0
        for payment in legacy:
            exists = db.scalar(
                select(Receivable.id).where(
                    Receivable.enrollment_id == payment.enrollment_id,
                    Receivable.concept_id == payment.concept_id,
                    Receivable.period_id == payment.period_id,
                )
            )
            if exists:
                continue
            paid = payment.paid_amount or 0
            saldo = round(max(payment.amount - paid, 0), 2)
            if payment.status == "anulado":
                estado = "anulado"
            elif saldo <= 0.001:
                estado = "pagado"
            elif paid > 0:
                estado = "parcial"
            else:
                estado = "pendiente"

            cuenta = Receivable(
                institution_id=institution.id,
                enrollment_id=payment.enrollment_id,
                period_id=payment.period_id,
                concept_id=payment.concept_id,
                monto_original=payment.amount,
                saldo=saldo,
                due_date=payment.due_date,
                estado=estado,
            )
            db.add(cuenta)
            db.flush()

            if paid > 0:
                pago = PaymentRecord(
                    institution_id=institution.id,
                    enrollment_id=payment.enrollment_id,
                    numero_operacion=payment.reference,
                    medio=payment.payment_method or "otros",
                    monto_total=round(paid, 2),
                    estado="realizado",
                    fecha=payment.paid_at,
                )
                db.add(pago)
                db.flush()
                db.add(
                    PaymentRecordDetail(
                        pago_id=pago.id,
                        cuenta_id=cuenta.id,
                        monto_abono=round(paid, 2),
                    )
                )
            creadas += 1

        db.commit()
        if creadas:
            print(
                f"[OK] {creadas} cobros legacy migrados a cuentas por cobrar "
                "y pagos detallados"
            )
    finally:
        db.close()
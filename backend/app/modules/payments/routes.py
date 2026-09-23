"""Rutas HTTP del módulo Pagos y Cobros.

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.academics.models import GradeLevel
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.payments.models import ESTADOS_PAGO, Payment, PaymentConcept
from app.modules.payments.schemas import (
    Message,
    PaymentConceptCreate,
    PaymentConceptRead,
    PaymentCreate,
    PaymentGenerate,
    PaymentOut,
    PaymentPay,
)
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/payments", tags=["Pagos y cobros"])

admin_only = require_roles("admin")


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    return institution


def _concept_or_404(db: Session, concept_id: int) -> PaymentConcept:
    concept = db.get(PaymentConcept, concept_id)
    if concept is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Concepto de pago no encontrado")
    return concept


def _payment_or_404(db: Session, payment_id: int) -> Payment:
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cobro no encontrado")
    return payment


def _to_out(payment: Payment) -> PaymentOut:
    """Calcula saldo pendiente, estado efectivo y si está vencido."""
    out = PaymentOut.model_validate(payment)
    out.outstanding = round(max(payment.amount - payment.paid_amount, 0), 2)
    if payment.status == "anulado":
        out.effective_status = "anulado"
    elif out.outstanding <= 0:
        out.effective_status = "pagado"
    elif payment.paid_amount > 0:
        out.effective_status = "parcial"
    else:
        out.effective_status = "pendiente"
    out.overdue = (
        out.effective_status in ("pendiente", "parcial")
        and payment.due_date is not None
        and payment.due_date < date.today()
    )
    return out


# ── Conceptos de pago ─────────────────────────────────────────────
@router.get("/concepts", response_model=list[PaymentConceptRead])
def list_concepts(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    return db.scalars(
        select(PaymentConcept).order_by(PaymentConcept.id)
    ).all()


@router.post(
    "/concepts",
    response_model=PaymentConceptRead,
    status_code=status.HTTP_201_CREATED,
)
def create_concept(
    data: PaymentConceptCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
    duplicate = db.scalar(
        select(PaymentConcept).where(PaymentConcept.code == data.code)
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ya existe un concepto con ese código",
        )
    concept = PaymentConcept(institution_id=institution.id, **data.model_dump())
    db.add(concept)
    db.commit()
    db.refresh(concept)
    return concept


@router.put("/concepts/{concept_id}", response_model=PaymentConceptRead)
def update_concept(
    concept_id: int,
    data: PaymentConceptCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    concept = _concept_or_404(db, concept_id)
    for field, value in data.model_dump().items():
        setattr(concept, field, value)
    db.commit()
    db.refresh(concept)
    return concept


@router.delete("/concepts/{concept_id}", response_model=Message)
def delete_concept(
    concept_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    concept = _concept_or_404(db, concept_id)
    db.delete(concept)
    db.commit()
    return Message(detail="Concepto de pago eliminado")


# ── Cobros ─────────────────────────────────────────────────────────
@router.get("", response_model=list[PaymentOut])
def list_payments(
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Payment)
    if period_id:
        query = query.where(Payment.period_id == period_id)
    if status_filter:
        if status_filter not in ESTADOS_PAGO:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Estado inválido")
        query = query.where(Payment.status == status_filter)

    if program_id or grade_id:
        eq = select(Enrollment.id)
        if program_id:
            eq = eq.where(Enrollment.program_id == program_id)
        if grade_id:
            eq = eq.where(Enrollment.grade_id == grade_id)
        ids = list(db.scalars(eq).all())
        query = query.where(Payment.enrollment_id.in_(ids))

    payments = db.scalars(query.order_by(Payment.id)).all()
    return [_to_out(p) for p in payments]


@router.post(
    "",
    response_model=PaymentOut,
    status_code=status.HTTP_201_CREATED,
)
def create_payment(
    data: PaymentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
    enrollment = db.get(Enrollment, data.enrollment_id)
    if enrollment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Matrícula no encontrada")
    _concept_or_404(db, data.concept_id)
    if db.get(AcademicPeriod, data.period_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período no encontrado")

    duplicate = db.scalar(
        select(Payment).where(
            Payment.enrollment_id == data.enrollment_id,
            Payment.concept_id == data.concept_id,
            Payment.period_id == data.period_id,
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ese estudiante ya tiene un cobro de este concepto en el período",
        )

    payment = Payment(institution_id=institution.id, **data.model_dump())
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return _to_out(payment)


@router.post(
    "/generate",
    response_model=list[PaymentOut],
    status_code=status.HTTP_201_CREATED,
)
def generate_payments(
    data: PaymentGenerate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    """Genera cobros en masa para todos los matriculados activos del período."""
    institution = _get_institution(db)
    concept = _concept_or_404(db, data.concept_id)
    if db.get(AcademicPeriod, data.period_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período no encontrado")

    amount = data.amount if data.amount is not None else concept.default_amount
    enrollments = db.scalars(
        select(Enrollment).where(
            Enrollment.period_id == data.period_id,
            Enrollment.status == "activo",
        )
    ).all()

    created: list[Payment] = []
    skipped = 0
    for enrollment in enrollments:
        exists = db.scalar(
            select(Payment).where(
                Payment.enrollment_id == enrollment.id,
                Payment.concept_id == data.concept_id,
                Payment.period_id == data.period_id,
            )
        )
        if exists:
            skipped += 1
            continue
        payment = Payment(
            institution_id=institution.id,
            enrollment_id=enrollment.id,
            period_id=data.period_id,
            concept_id=data.concept_id,
            amount=amount,
            due_date=data.due_date,
        )
        db.add(payment)
        created.append(payment)

    db.commit()
    for p in created:
        db.refresh(p)
    print(
        f"[OK] Cobros generados: {len(created)}, omitidos (ya existían): {skipped}"
    )
    return [_to_out(p) for p in created]


@router.post("/{payment_id}/pay", response_model=PaymentOut)
def pay_payment(
    payment_id: int,
    data: PaymentPay,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    """Registra un abono (total o parcial) al cobro."""
    payment = _payment_or_404(db, payment_id)
    if payment.status == "anulado":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El cobro está anulado")

    remaining = payment.amount - payment.paid_amount
    if data.amount > remaining + 0.001:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"El abono supera el saldo pendiente ({remaining:.2f})",
        )

    payment.paid_amount = round(payment.paid_amount + data.amount, 2)
    payment.payment_method = data.method
    payment.reference = data.reference
    payment.paid_at = datetime.now()
    payment.status = (
        "pagado"
        if payment.paid_amount >= payment.amount - 0.001
        else "parcial"
    )
    db.commit()
    db.refresh(payment)
    return _to_out(payment)


@router.put("/{payment_id}", response_model=PaymentOut)
def update_payment(
    payment_id: int,
    data: PaymentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    payment = _payment_or_404(db, payment_id)
    for field in ("enrollment_id", "period_id", "concept_id", "amount", "due_date"):
        setattr(payment, field, getattr(data, field))
    # Recalcular estado tras cambiar el monto
    if payment.status == "pagado" and payment.paid_amount >= payment.amount - 0.001:
        payment.status = "pagado"
    elif payment.paid_amount >= payment.amount - 0.001:
        payment.status = "pagado"
    elif payment.paid_amount > 0:
        payment.status = "parcial"
    else:
        payment.status = "pendiente"
    db.commit()
    db.refresh(payment)
    return _to_out(payment)


@router.delete("/{payment_id}", response_model=Message)
def delete_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    payment = _payment_or_404(db, payment_id)
    db.delete(payment)
    db.commit()
    return Message(detail="Cobro eliminado")
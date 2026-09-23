"""Rutas HTTP del módulo Pagos y Cobros (reescrito en Fase G).

Desde la Fase G las obligaciones viven en **`cuentas_por_cobrar`**
(monto_original + saldo) y cada abono crea un **`pagos`** (cabecera) con su
**`pago_detalles`** (abono), recalculando saldo y estado del cobro
(equivalente Python a `fn_aplicar_pago_cuenta`). Los endpoints legacy
(`/payments`, `/payments/generate`, `/payments/{id}/pay`...) conservan su
contrato para que la página Pagos no cambie, pero leen/escriben en las
tablas nuevas. Nueva consulta: `/payments/records` (historial de operaciones).

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.payments.models import (
    ESTADOS_PAGO,
    PaymentConcept,
    PaymentRecord,
    PaymentRecordDetail,
    Receivable,
)
from app.modules.payments.schemas import (
    Message,
    PaymentConceptCreate,
    PaymentConceptRead,
    PaymentCreate,
    PaymentGenerate,
    PaymentOut,
    PaymentPay,
    PaymentRecordOut,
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


def _recalcular_estado(cuenta: Receivable) -> None:
    """Estado efectivo de la cuenta según su saldo (`fn_aplicar_pago_cuenta`)."""
    if cuenta.estado == "anulado":
        return
    if cuenta.saldo <= 0.001:
        cuenta.estado = "pagado"
    elif cuenta.saldo + 0.001 < cuenta.monto_original:
        cuenta.estado = "parcial"
    else:
        cuenta.estado = "pendiente"


def _ultimo_pago(db: Session, cuenta_id: int) -> PaymentRecord | None:
    """Último pago que abonó a la cuenta (para método/referencia/fecha)."""
    return db.scalar(
        select(PaymentRecord)
        .join(PaymentRecordDetail, PaymentRecordDetail.pago_id == PaymentRecord.id)
        .where(PaymentRecordDetail.cuenta_id == cuenta_id)
        .order_by(PaymentRecord.fecha.desc(), PaymentRecord.id.desc())
        .limit(1)
    )


def _to_out(db: Session, cuenta: Receivable) -> PaymentOut:
    """Vista legacy de una cuenta por cobrar (mismo contrato que antes)."""
    paid = round(max(cuenta.monto_original - cuenta.saldo, 0), 2)
    ultimo = _ultimo_pago(db, cuenta.id)
    out = PaymentOut(
        id=cuenta.id,
        institution_id=cuenta.institution_id,
        enrollment_id=cuenta.enrollment_id,
        period_id=cuenta.period_id,
        concept_id=cuenta.concept_id,
        amount=cuenta.monto_original,
        due_date=cuenta.due_date,
        status=cuenta.estado,
        paid_amount=paid,
        payment_method=ultimo.medio if ultimo else None,
        reference=ultimo.numero_operacion if ultimo else None,
        paid_at=ultimo.fecha if ultimo else None,
        created_at=cuenta.created_at,
    )
    out.outstanding = round(cuenta.saldo, 2)
    out.effective_status = cuenta.estado
    if out.effective_status == "anulado":
        pass
    elif out.outstanding <= 0.001:
        out.effective_status = "pagado"
    elif paid > 0:
        out.effective_status = "parcial"
    else:
        out.effective_status = "pendiente"
    out.overdue = (
        out.effective_status in ("pendiente", "parcial")
        and cuenta.due_date is not None
        and cuenta.due_date < date.today()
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


# ── Cobros (cuentas por cobrar) ────────────────────────────────────
@router.get("", response_model=list[PaymentOut])
def list_payments(
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Receivable)
    if period_id:
        query = query.where(Receivable.period_id == period_id)
    if status_filter:
        if status_filter not in ESTADOS_PAGO:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Estado inválido")
        query = query.where(Receivable.estado == status_filter)

    if program_id or grade_id:
        eq = select(Enrollment.id)
        if program_id:
            eq = eq.where(Enrollment.program_id == program_id)
        if grade_id:
            eq = eq.where(Enrollment.grade_id == grade_id)
        ids = list(db.scalars(eq).all())
        query = query.where(Receivable.enrollment_id.in_(ids))

    cuentas = db.scalars(query.order_by(Receivable.id)).all()
    return [_to_out(db, c) for c in cuentas]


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
        select(Receivable).where(
            Receivable.enrollment_id == data.enrollment_id,
            Receivable.concept_id == data.concept_id,
            Receivable.period_id == data.period_id,
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ese estudiante ya tiene un cobro de este concepto en el período",
        )

    cuenta = Receivable(
        institution_id=institution.id,
        enrollment_id=data.enrollment_id,
        period_id=data.period_id,
        concept_id=data.concept_id,
        monto_original=data.amount,
        saldo=data.amount,
        due_date=data.due_date,
        estado="pendiente",
    )
    db.add(cuenta)
    db.commit()
    db.refresh(cuenta)
    return _to_out(db, cuenta)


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
    """Genera cuentas por cobrar en masa para los matriculados activos."""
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

    created: list[Receivable] = []
    skipped = 0
    for enrollment in enrollments:
        exists = db.scalar(
            select(Receivable.id).where(
                Receivable.enrollment_id == enrollment.id,
                Receivable.concept_id == data.concept_id,
                Receivable.period_id == data.period_id,
            )
        )
        if exists:
            skipped += 1
            continue
        cuenta = Receivable(
            institution_id=institution.id,
            enrollment_id=enrollment.id,
            period_id=data.period_id,
            concept_id=data.concept_id,
            monto_original=amount,
            saldo=amount,
            due_date=data.due_date,
            estado="pendiente",
        )
        db.add(cuenta)
        created.append(cuenta)

    db.commit()
    for c in created:
        db.refresh(c)
    print(
        f"[OK] Cuentas por cobrar generadas: {len(created)}, "
        f"omitidos (ya existían): {skipped}"
    )
    return [_to_out(db, c) for c in created]


@router.post("/{payment_id}/pay", response_model=PaymentOut)
def pay_payment(
    payment_id: int,
    data: PaymentPay,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    """Registra un abono creando `pagos` + `pago_detalles` (fn_aplicar_pago_cuenta)."""
    cuenta = db.scalar(
        select(Receivable).where(Receivable.id == payment_id).with_for_update()
    )
    if cuenta is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cobro no encontrado")
    if cuenta.estado == "anulado":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El cobro está anulado")

    if data.amount > cuenta.saldo + 0.001:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"El abono supera el saldo pendiente ({cuenta.saldo:.2f})",
        )

    pago = PaymentRecord(
        institution_id=cuenta.institution_id,
        enrollment_id=cuenta.enrollment_id,
        numero_operacion=data.reference,
        medio=data.method,
        monto_total=round(data.amount, 2),
        estado="realizado",
    )
    db.add(pago)
    db.flush()
    db.add(
        PaymentRecordDetail(
            pago_id=pago.id,
            cuenta_id=cuenta.id,
            monto_abono=round(data.amount, 2),
        )
    )
    cuenta.saldo = round(cuenta.saldo - data.amount, 2)
    _recalcular_estado(cuenta)
    db.commit()
    db.refresh(cuenta)
    return _to_out(db, cuenta)


@router.put("/{payment_id}", response_model=PaymentOut)
def update_payment(
    payment_id: int,
    data: PaymentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    cuenta = db.get(Receivable, payment_id)
    if cuenta is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cobro no encontrado")
    abonado = round(cuenta.monto_original - cuenta.saldo, 2)
    cuenta.enrollment_id = data.enrollment_id
    cuenta.period_id = data.period_id
    cuenta.concept_id = data.concept_id
    cuenta.monto_original = data.amount
    cuenta.due_date = data.due_date
    cuenta.saldo = round(max(data.amount - abonado, 0), 2)
    _recalcular_estado(cuenta)
    db.commit()
    db.refresh(cuenta)
    return _to_out(db, cuenta)


@router.delete("/{payment_id}", response_model=Message)
def delete_payment(
    payment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    cuenta = db.get(Receivable, payment_id)
    if cuenta is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cobro no encontrado")
    if db.scalar(
        select(PaymentRecordDetail.id).where(
            PaymentRecordDetail.cuenta_id == payment_id
        ).limit(1)
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El cobro tiene pagos registrados; no se puede eliminar",
        )
    db.delete(cuenta)
    db.commit()
    return Message(detail="Cobro eliminado")


# ── Historial de operaciones (Fase G) ──────────────────────────────
@router.get("/records", response_model=list[PaymentRecordOut])
def list_payment_records(
    period_id: int | None = None,
    program_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Historial de pagos registrados con sus abonos por concepto."""
    query = (
        select(PaymentRecord)
        .join(Enrollment, PaymentRecord.enrollment_id == Enrollment.id)
    )
    if period_id:
        query = query.where(Enrollment.period_id == period_id)
    if program_id:
        query = query.where(Enrollment.program_id == program_id)
    records = db.scalars(
        query.order_by(PaymentRecord.fecha.desc(), PaymentRecord.id.desc())
    ).all()

    result = []
    for rec in records:
        abonos = db.execute(
            select(PaymentRecordDetail, Receivable, PaymentConcept)
            .join(Receivable, Receivable.id == PaymentRecordDetail.cuenta_id)
            .join(PaymentConcept, PaymentConcept.id == Receivable.concept_id)
            .where(PaymentRecordDetail.pago_id == rec.id)
        ).all()
        result.append(
            {
                "id": rec.id,
                "enrollment_id": rec.enrollment_id,
                "numero_operacion": rec.numero_operacion,
                "medio": rec.medio,
                "monto_total": rec.monto_total,
                "estado": rec.estado,
                "fecha": rec.fecha,
                "abonos": [
                    {
                        "cuenta_id": d.cuenta_id,
                        "concepto": concepto.name,
                        "monto_abono": d.monto_abono,
                    }
                    for d, _r, concepto in abonos
                ],
            }
        )
    return result
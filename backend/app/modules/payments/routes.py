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
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_permission, require_roles
from app.core.tenant import get_active_institution
from app.modules.audit.services import registrar_auditoria
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.payments.models import (
    ESTADOS_PAGO,
    PaymentConcept,
    PaymentRecord,
    PaymentRecordDetail,
    Receivable,
    Scholarship,
    StudentBenefit,
)
from app.modules.payments.schemas import (
    BenefitCreate,
    Message,
    PaymentConceptCreate,
    PaymentConceptRead,
    PaymentCreate,
    PaymentGenerate,
    PaymentOut,
    PaymentPay,
    PaymentRecordOut,
    ScholarshipCreate,
    ScholarshipRead,
)
from app.modules.students.models import Enrollment, Student

router = APIRouter(prefix="/payments", tags=["Pagos y cobros"])

admin_only = require_roles("admin")
finance_access = require_permission("finanzas:gestionar")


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


def _calcular_descuento_cuenta(
    db: Session, enrollment_id: int, monto: float
) -> tuple[float, float, list[str]]:
    """Descuento por beneficios activos (`fn_calcular_descuento_cuenta`).

    Suma becas PORCENTAJE (valor + descuento adicional) y MONTO (fijo).
    Devuelve (monto_final, descuento, becas_aplicadas).
    """
    beneficios = db.execute(
        select(StudentBenefit, Scholarship)
        .join(Scholarship, Scholarship.id == StudentBenefit.beca_id)
        .where(
            StudentBenefit.enrollment_id == enrollment_id,
            StudentBenefit.aplicado.is_(True),
            Scholarship.is_active.is_(True),
        )
    ).all()
    pct = 0.0
    fijo = 0.0
    aplicadas: list[str] = []
    for beneficio, beca in beneficios:
        if beca.tipo == "PORCENTAJE":
            pct += beca.valor + (beneficio.descuento or 0)
            aplicadas.append(f"{beca.name} ({pct:.0f}%)")
        else:
            fijo += beca.valor
            aplicadas.append(f"{beca.name} ({beca.valor:.2f})")
    if not beneficios:
        return monto, 0.0, aplicadas
    pct = min(pct, 100)
    descuento = round(monto * (pct / 100) + fijo, 2)
    final = round(max(monto - descuento, 0), 2)
    return final, descuento, aplicadas


# ── Conceptos de pago ─────────────────────────────────────────────
@router.get("/concepts", response_model=list[PaymentConceptRead])
def list_concepts(
    db: Session = Depends(get_db),
    _finance: User = Depends(finance_access),
    institution: Institution = Depends(get_active_institution),
):
    return db.scalars(
        select(PaymentConcept)
        .where(PaymentConcept.institution_id == institution.id)
        .order_by(PaymentConcept.id)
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
    institution: Institution = Depends(get_active_institution),
):
    duplicate = db.scalar(
        select(PaymentConcept).where(
            PaymentConcept.code == data.code,
            PaymentConcept.institution_id == institution.id,
        )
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
    institution: Institution = Depends(get_active_institution),
):
    concept = _concept_or_404(db, concept_id)
    if concept.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Concepto de pago no encontrado"
        )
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
    institution: Institution = Depends(get_active_institution),
):
    concept = _concept_or_404(db, concept_id)
    if concept.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Concepto de pago no encontrado"
        )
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
    _finance: User = Depends(finance_access),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Receivable).where(
        Receivable.institution_id == institution.id
    )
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
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    enrollment = db.get(Enrollment, data.enrollment_id)
    if enrollment is None or enrollment.student.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Matrícula no encontrada")
    concept = _concept_or_404(db, data.concept_id)
    if concept.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Concepto de pago no encontrado"
        )
    period = db.get(AcademicPeriod, data.period_id)
    if period is None or period.institution_id != institution.id:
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

    monto_final, descuento, becas = _calcular_descuento_cuenta(
        db, data.enrollment_id, data.amount
    )
    cuenta = Receivable(
        institution_id=institution.id,
        enrollment_id=data.enrollment_id,
        period_id=data.period_id,
        concept_id=data.concept_id,
        monto_original=monto_final,
        saldo=monto_final,
        due_date=data.due_date,
        estado="pendiente",
    )
    db.add(cuenta)
    db.flush()
    registrar_auditoria(
        db,
        user=admin,
        tabla="cuentas_por_cobrar",
        operacion="INSERT",
        registro_id=cuenta.id,
        detalle={
            "enrollment_id": data.enrollment_id,
            "concept_id": data.concept_id,
            "monto_bruto": data.amount,
            "monto_final": monto_final,
            "descuento": descuento,
            "becas": becas,
        },
        institution_id=institution.id,
    )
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
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    """Genera cuentas por cobrar en masa para los matriculados activos.

    (Fase H) Aplica el descuento por beca al emitir cada cuenta
    (`fn_calcular_descuento_cuenta`).
    """
    concept = _concept_or_404(db, data.concept_id)
    if concept.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Concepto de pago no encontrado"
        )
    period = db.get(AcademicPeriod, data.period_id)
    if period is None or period.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período no encontrado")

    amount = data.amount if data.amount is not None else concept.default_amount
    enrollments = db.scalars(
        select(Enrollment)
        .join(Student, Enrollment.student_id == Student.id)
        .where(
            Enrollment.period_id == data.period_id,
            Enrollment.status == "activo",
            Student.institution_id == institution.id,
        )
    ).all()

    created: list[Receivable] = []
    skipped = 0
    descuentos: list[dict] = []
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
        monto_final, descuento, becas = _calcular_descuento_cuenta(
            db, enrollment.id, amount
        )
        cuenta = Receivable(
            institution_id=institution.id,
            enrollment_id=enrollment.id,
            period_id=data.period_id,
            concept_id=data.concept_id,
            monto_original=monto_final,
            saldo=monto_final,
            due_date=data.due_date,
            estado="pendiente",
        )
        db.add(cuenta)
        db.flush()
        created.append(cuenta)
        if descuento > 0:
            descuentos.append(
                {
                    "enrollment_id": enrollment.id,
                    "monto_bruto": amount,
                    "monto_final": monto_final,
                    "descuento": descuento,
                    "becas": becas,
                }
            )

    registrar_auditoria(
        db,
        user=admin,
        tabla="cuentas_por_cobrar",
        operacion="INSERT",
        detalle={
            "period_id": data.period_id,
            "concept_id": data.concept_id,
            "creadas": len(created),
            "omitidas": skipped,
            "con_descuento": descuentos,
        },
        institution_id=institution.id,
    )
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
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    """Registra un abono invocando `sp_registrar_pago` (Fase I).

    El procedimiento valida el saldo con `fn_aplicar_pago_cuenta` (FOR UPDATE),
    crea `pagos` + `pago_detalles` y recalcula saldo/estado de la cuenta.
    """
    cuenta = db.get(Receivable, payment_id)
    if cuenta is None or cuenta.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Cobro no encontrado")
    if cuenta.estado == "anulado":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El cobro está anulado")

    try:
        row = db.execute(
            text(
                "SELECT * FROM sp_registrar_pago"
                "(:inst, :mat, :cuenta, :monto, :medio, :nop_operacion)"
            ),
            {
                "inst": cuenta.institution_id,
                "mat": cuenta.enrollment_id,
                "cuenta": cuenta.id,
                "monto": round(data.amount, 2),
                "medio": data.method,
                "nop_operacion": data.reference,
            },
        ).mappings().one()
    except SQLAlchemyError as exc:  # el procedimiento valida el saldo
        detalle = str(getattr(exc, "orig", None) or exc)
        if "excede el saldo" in detalle:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"El abono supera el saldo pendiente ({cuenta.saldo:.2f})",
            ) from None
        raise

    registrar_auditoria(
        db,
        user=admin,
        tabla="pagos",
        operacion="INSERT",
        registro_id=row["pago_id"],
        detalle={
            "cuenta_id": cuenta.id,
            "enrollment_id": cuenta.enrollment_id,
            "monto": round(data.amount, 2),
            "medio": data.method,
            "numero_operacion": data.reference,
            "saldo_restante": float(row["saldo_restante"]),
        },
        institution_id=cuenta.institution_id,
    )
    db.commit()
    db.refresh(cuenta)
    return _to_out(db, cuenta)


@router.put("/{payment_id}", response_model=PaymentOut)
def update_payment(
    payment_id: int,
    data: PaymentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    cuenta = db.get(Receivable, payment_id)
    if cuenta is None or cuenta.institution_id != institution.id:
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
    institution: Institution = Depends(get_active_institution),
):
    cuenta = db.get(Receivable, payment_id)
    if cuenta is None or cuenta.institution_id != institution.id:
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
    _finance: User = Depends(finance_access),
    institution: Institution = Depends(get_active_institution),
):
    """Historial de pagos registrados con sus abonos por concepto."""
    query = (
        select(PaymentRecord)
        .join(Enrollment, PaymentRecord.enrollment_id == Enrollment.id)
        .join(Student, Enrollment.student_id == Student.id)
        .where(Student.institution_id == institution.id)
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


# ── Becas y beneficios (Fase H) ───────────────────────────────────
@router.get("/scholarships", response_model=list[ScholarshipRead])
def list_scholarships(
    db: Session = Depends(get_db),
    _finance: User = Depends(finance_access),
    institution: Institution = Depends(get_active_institution),
):
    return db.scalars(
        select(Scholarship)
        .where(Scholarship.institution_id == institution.id)
        .order_by(Scholarship.id)
    ).all()


@router.post(
    "/scholarships",
    response_model=ScholarshipRead,
    status_code=status.HTTP_201_CREATED,
)
def create_scholarship(
    data: ScholarshipCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    beca = Scholarship(institution_id=institution.id, **data.model_dump())
    db.add(beca)
    db.flush()
    registrar_auditoria(
        db,
        user=admin,
        tabla="becas_convenios",
        operacion="INSERT",
        registro_id=beca.id,
        detalle={"name": beca.name, "tipo": beca.tipo, "valor": beca.valor},
        institution_id=institution.id,
    )
    db.commit()
    db.refresh(beca)
    return beca


@router.put("/scholarships/{scholarship_id}", response_model=ScholarshipRead)
def update_scholarship(
    scholarship_id: int,
    data: ScholarshipCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    beca = db.get(Scholarship, scholarship_id)
    if beca is None or beca.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Convenio de beca no encontrado"
        )
    for field, value in data.model_dump().items():
        setattr(beca, field, value)
    db.commit()
    db.refresh(beca)
    return beca


@router.delete("/scholarships/{scholarship_id}", response_model=Message)
def delete_scholarship(
    scholarship_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    beca = db.get(Scholarship, scholarship_id)
    if beca is None or beca.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Convenio de beca no encontrado"
        )
    if db.scalar(
        select(StudentBenefit.id).where(
            StudentBenefit.beca_id == scholarship_id
        ).limit(1)
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "La beca está asignada a estudiantes; desactívela en su lugar",
        )
    db.delete(beca)
    db.commit()
    return Message(detail="Convenio de beca eliminado")


@router.get("/benefits", response_model=list[dict])
def list_benefits(
    student_id: int | None = None,
    period_id: int | None = None,
    db: Session = Depends(get_db),
    _finance: User = Depends(finance_access),
    institution: Institution = Depends(get_active_institution),
):
    """Beneficios asignados con nombres de beca y estudiante."""
    rows = db.execute(
        select(StudentBenefit, Scholarship, Enrollment, Student)
        .join(Scholarship, Scholarship.id == StudentBenefit.beca_id)
        .join(Enrollment, Enrollment.id == StudentBenefit.enrollment_id)
        .join(Student, Student.id == StudentBenefit.student_id)
        .where(Student.institution_id == institution.id)
        .order_by(StudentBenefit.id)
    ).all()
    result = []
    for b, beca, _e, student in rows:
        if student_id and b.student_id != student_id:
            continue
        if period_id and _e.period_id != period_id:
            continue
        result.append(
            {
                "id": b.id,
                "student_id": b.student_id,
                "estudiante": f"{student.last_name}, {student.first_name}",
                "enrollment_id": b.enrollment_id,
                "period_id": _e.period_id,
                "beca_id": b.beca_id,
                "beca": beca.name,
                "beca_tipo": beca.tipo,
                "beca_valor": beca.valor,
                "descuento": b.descuento,
                "aplicado": b.aplicado,
                "created_at": b.created_at,
            }
        )
    return result


@router.post(
    "/benefits",
    response_model=dict,
    status_code=status.HTTP_201_CREATED,
)
def assign_benefit(
    data: BenefitCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    """Asigna una beca a un estudiante para el período (resuelve la matrícula)."""
    student = db.get(Student, data.student_id)
    if student is None or student.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Estudiante no encontrado")
    beca = db.get(Scholarship, data.beca_id)
    if beca is None or beca.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Convenio de beca no encontrado")
    enrollment = db.scalar(
        select(Enrollment).where(
            Enrollment.student_id == data.student_id,
            Enrollment.period_id == data.period_id,
        )
    )
    if enrollment is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "El estudiante no tiene matrícula en el período indicado",
        )
    exists = db.scalar(
        select(StudentBenefit.id).where(
            StudentBenefit.enrollment_id == enrollment.id,
            StudentBenefit.beca_id == data.beca_id,
        )
    )
    if exists:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ese estudiante ya tiene esta beca asignada en el período",
        )
    beneficio = StudentBenefit(
        institution_id=institution.id,
        student_id=data.student_id,
        enrollment_id=enrollment.id,
        beca_id=data.beca_id,
        descuento=data.descuento,
        aplicado=data.aplicado,
    )
    db.add(beneficio)
    db.flush()
    registrar_auditoria(
        db,
        user=admin,
        tabla="estudiante_beneficios",
        operacion="INSERT",
        registro_id=beneficio.id,
        detalle={
            "student_id": data.student_id,
            "enrollment_id": enrollment.id,
            "beca_id": data.beca_id,
            "descuento": data.descuento,
        },
        institution_id=institution.id,
    )
    db.commit()
    db.refresh(beneficio)
    return {
        "id": beneficio.id,
        "student_id": beneficio.student_id,
        "estudiante": f"{student.last_name}, {student.first_name}",
        "enrollment_id": beneficio.enrollment_id,
        "period_id": enrollment.period_id,
        "beca_id": beneficio.beca_id,
        "beca": beca.name,
        "beca_tipo": beca.tipo,
        "beca_valor": beca.valor,
        "descuento": beneficio.descuento,
        "aplicado": beneficio.aplicado,
        "created_at": beneficio.created_at,
    }


@router.post("/benefits/{benefit_id}/toggle", response_model=dict)
def toggle_benefit(
    benefit_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    """Activa/desactiva la aplicación del beneficio (aplicado)."""
    beneficio = db.get(StudentBenefit, benefit_id)
    if beneficio is None or beneficio.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Beneficio no encontrado"
        )
    beneficio.aplicado = not beneficio.aplicado
    registrar_auditoria(
        db,
        user=admin,
        tabla="estudiante_beneficios",
        operacion="UPDATE",
        registro_id=beneficio.id,
        detalle={"aplicado": beneficio.aplicado},
        institution_id=beneficio.institution_id,
    )
    db.commit()
    db.refresh(beneficio)
    return {
        "id": beneficio.id,
        "aplicado": beneficio.aplicado,
        "enrollment_id": beneficio.enrollment_id,
    }


@router.delete("/benefits/{benefit_id}", response_model=Message)
def delete_benefit(
    benefit_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    beneficio = db.get(StudentBenefit, benefit_id)
    if beneficio is None or beneficio.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Beneficio no encontrado")
    db.delete(beneficio)
    db.commit()
    return Message(detail="Beneficio eliminado")

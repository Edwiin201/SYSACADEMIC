"""Esquemas Pydantic del módulo Pagos y Cobros."""
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.payments.models import (
    ESTADOS_PAGO,
    METODOS_PAGO,
    TIPOS_BECA,
)


class PaymentConceptCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=3, max_length=100)
    default_amount: float = Field(default=0, ge=0)
    is_active: bool = True


class PaymentConceptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    code: str
    name: str
    default_amount: float
    is_active: bool
    created_at: datetime


class PaymentCreate(BaseModel):
    enrollment_id: int
    period_id: int
    concept_id: int
    amount: float = Field(gt=0)
    due_date: date | None = None


class PaymentPay(BaseModel):
    """Registra un abono a un cobro existente."""
    amount: float = Field(gt=0)
    method: str = "efectivo"
    reference: str | None = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def validar(self):
        if self.method not in METODOS_PAGO:
            raise ValueError(
                f"Método inválido. Debe ser uno de: {', '.join(METODOS_PAGO)}"
            )
        return self


class PaymentGenerate(BaseModel):
    """Genera cobros en masa para todos los matriculados de un período."""
    period_id: int
    concept_id: int
    amount: float | None = Field(default=None, gt=0)
    due_date: date | None = None


class PaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    enrollment_id: int
    period_id: int
    concept_id: int
    amount: float
    due_date: date | None
    status: str
    paid_amount: float
    payment_method: str | None
    reference: str | None
    paid_at: datetime | None
    created_at: datetime


class PaymentOut(PaymentRead):
    """PaymentRead + saldo pendiente y estado efectivo."""
    outstanding: float = 0
    effective_status: str = "pendiente"
    overdue: bool = False


class PaymentRecordDetailOut(BaseModel):
    """Abono dentro de un pago (pago_detalle)."""
    cuenta_id: int
    concepto: str
    monto_abono: float


class PaymentRecordOut(BaseModel):
    """Pago cabecera con sus abonos (`pagos` + `pago_detalles`, Fase G)."""
    id: int
    enrollment_id: int
    numero_operacion: str | None
    medio: str
    monto_total: float
    estado: str
    fecha: datetime
    abonos: list[PaymentRecordDetailOut] = []


# ── Becas y beneficios (Fase H) ───────────────────────────────────
class ScholarshipCreate(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    tipo: str = "PORCENTAJE"
    valor: float = Field(ge=0)
    vigencia_fin: date | None = None
    is_active: bool = True

    @model_validator(mode="after")
    def validar(self):
        if self.tipo not in TIPOS_BECA:
            raise ValueError(
                f"Tipo de beca inválido. Use: {', '.join(TIPOS_BECA)}"
            )
        if self.tipo == "PORCENTAJE" and self.valor > 100:
            raise ValueError("El porcentaje no puede superar 100")
        return self


class ScholarshipRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    institution_id: int
    name: str
    tipo: str
    valor: float
    vigencia_fin: date | None
    is_active: bool
    created_at: datetime


class BenefitCreate(BaseModel):
    student_id: int
    period_id: int
    beca_id: int
    descuento: float = Field(default=0, ge=0, le=100)
    aplicado: bool = True


class Message(BaseModel):
    detail: str
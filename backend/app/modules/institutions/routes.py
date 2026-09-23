"""Rutas HTTP del módulo Institutions (configuración institucional).

Lectura: cualquier usuario autenticado. Escritura: solo administradores.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.auth.models import User
from app.modules.institutions.models import (
    AcademicPeriod,
    GradingScale,
    Institution,
    InstitutionConfig,
)
from app.modules.institutions.schemas import (
    AcademicPeriodCreate,
    AcademicPeriodRead,
    GradingScaleCreate,
    GradingScaleRead,
    InstitutionConfigRead,
    InstitutionConfigUpdate,
    InstitutionCreate,
    InstitutionRead,
    InstitutionUpdate,
    Message,
)

router = APIRouter(tags=["Instituciones y configuración"])

admin_only = require_roles("admin")


def _get_institution_or_404(db: Session, institution_id: int) -> Institution:
    institution = db.get(Institution, institution_id)
    if institution is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Institución no encontrada")
    return institution


def _get_period_or_404(db: Session, period_id: int) -> AcademicPeriod:
    period = db.get(AcademicPeriod, period_id)
    if period is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período académico no encontrado")
    return period


def _get_scale_or_404(db: Session, scale_id: int) -> GradingScale:
    scale = db.get(GradingScale, scale_id)
    if scale is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Escala de notas no encontrada")
    return scale


# ── Institución ───────────────────────────────────────────────────
@router.get("/institutions/current", response_model=InstitutionRead)
def get_current_institution(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Devuelve la institución del sistema (la primera registrada)."""
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Aún no se ha configurado la institución. Créala con POST /institutions",
        )
    return institution


@router.post(
    "/institutions",
    response_model=InstitutionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_institution(
    data: InstitutionCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    """Crea la institución educativa (universidad o colegio)."""
    if data.ruc:
        exists = db.scalar(select(Institution).where(Institution.ruc == data.ruc))
        if exists:
            raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una institución con ese RUC")
    institution = Institution(**data.model_dump())
    db.add(institution)
    db.commit()
    db.refresh(institution)
    return institution


@router.put("/institutions/{institution_id}", response_model=InstitutionRead)
def update_institution(
    institution_id: int,
    data: InstitutionUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution_or_404(db, institution_id)
    for field, value in data.model_dump().items():
        setattr(institution, field, value)
    db.commit()
    db.refresh(institution)
    return institution


# ── Períodos académicos ───────────────────────────────────────────
@router.get("/academic-periods", response_model=list[AcademicPeriodRead])
def list_periods(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    return db.scalars(select(AcademicPeriod).order_by(AcademicPeriod.start_date)).all()


@router.post(
    "/academic-periods",
    response_model=AcademicPeriodRead,
    status_code=status.HTTP_201_CREATED,
)
def create_period(
    data: AcademicPeriodCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    period = AcademicPeriod(institution_id=institution.id, **data.model_dump())
    db.add(period)
    db.commit()
    db.refresh(period)
    return period


@router.put("/academic-periods/{period_id}", response_model=AcademicPeriodRead)
def update_period(
    period_id: int,
    data: AcademicPeriodCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    period = _get_period_or_404(db, period_id)
    for field, value in data.model_dump().items():
        setattr(period, field, value)
    db.commit()
    db.refresh(period)
    return period


@router.delete("/academic-periods/{period_id}", response_model=Message)
def delete_period(
    period_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    period = _get_period_or_404(db, period_id)
    db.delete(period)
    db.commit()
    return Message(detail="Período académico eliminado")


# ── Escalas de notas ──────────────────────────────────────────────
@router.get("/grading-scales", response_model=list[GradingScaleRead])
def list_scales(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    return db.scalars(select(GradingScale).order_by(GradingScale.id)).all()


@router.post(
    "/grading-scales",
    response_model=GradingScaleRead,
    status_code=status.HTTP_201_CREATED,
)
def create_scale(
    data: GradingScaleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    scale = GradingScale(institution_id=institution.id, **data.model_dump())
    db.add(scale)
    db.commit()
    db.refresh(scale)
    return scale


@router.put("/grading-scales/{scale_id}", response_model=GradingScaleRead)
def update_scale(
    scale_id: int,
    data: GradingScaleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    scale = _get_scale_or_404(db, scale_id)
    for field, value in data.model_dump().items():
        setattr(scale, field, value)
    db.commit()
    db.refresh(scale)
    return scale


@router.delete("/grading-scales/{scale_id}", response_model=Message)
def delete_scale(
    scale_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    scale = _get_scale_or_404(db, scale_id)
    db.delete(scale)
    db.commit()
    return Message(detail="Escala de notas eliminada")


# ── Configuración institucional (Fase H) ──────────────────────────
def _get_config_or_404(db: Session) -> InstitutionConfig:
    config = db.scalar(select(InstitutionConfig).order_by(InstitutionConfig.id).limit(1))
    if config is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Configuración no creada aún. Reinicia el backend o crea la "
            "institución y la escala de notas.",
        )
    return config


@router.get("/institutions/config", response_model=InstitutionConfigRead)
def get_institution_config(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    """Configuración institucional (notas, moneda, tipo de período)."""
    return _get_config_or_404(db)


@router.put("/institutions/config", response_model=InstitutionConfigRead)
def update_institution_config(
    data: InstitutionConfigUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    config = _get_config_or_404(db)
    for field, value in data.model_dump().items():
        setattr(config, field, value)
    db.commit()
    db.refresh(config)
    return config
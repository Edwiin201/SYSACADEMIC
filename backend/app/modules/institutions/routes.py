"""Rutas HTTP del módulo Institutions (configuración institucional).

Lectura: cualquier usuario autenticado. Escritura: solo administradores.
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_permission, require_roles
from app.core.tenant import get_active_institution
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
institution_editor = require_permission("instituciones:editar")


def _es_superadmin(user: User) -> bool:
    return bool(user.role_obj and user.role_obj.code == "SUPERADMIN")


def _superadmin_only(user: User = Depends(get_current_user)) -> User:
    """Gestionar instituciones (crear/editar) es exclusivo del SUPERADMIN."""
    if not _es_superadmin(user):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Solo el superadministrador puede gestionar instituciones",
        )
    return user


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
    institution: Institution = Depends(get_active_institution),
):
    """Institución activa del usuario (multitenant, Fase I).

    - SUPERADMIN: la que indique `X-Institution-Id` o la primera.
    - Usuarios institucionales: siempre su propia institución.
    """
    return institution


@router.get("/institutions/active", response_model=InstitutionRead)
def get_active_institution_endpoint(
    institution: Institution = Depends(get_active_institution),
):
    """Alias explícito de la institución activa (para el superadmin)."""
    return institution


@router.get("/institutions", response_model=list[InstitutionRead])
def list_institutions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Lista instituciones: SUPERADMIN ve todas; los demás solo la suya."""
    if _es_superadmin(user):
        return db.scalars(
            select(Institution).order_by(Institution.id)
        ).all()
    return db.scalars(
        select(Institution)
        .where(Institution.id == user.institution_id)
        .order_by(Institution.id)
    ).all()


@router.post(
    "/institutions",
    response_model=InstitutionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_institution(
    data: InstitutionCreate,
    db: Session = Depends(get_db),
    _superadmin: User = Depends(_superadmin_only),
):
    """Crea una institución educativa (universidad o colegio).

    Multitenant (Fase I): exclusivo del SUPERADMIN; cada institución
    aísla sus períodos, salones, estudiantes, pagos y notas.
    """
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
    _editor: User = Depends(institution_editor),
    active_institution: Institution = Depends(get_active_institution),
):
    institution = _get_institution_or_404(db, institution_id)
    if institution.id != active_institution.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No puedes editar otra institución")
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
    institution: Institution = Depends(get_active_institution),
):
    return db.scalars(
        select(AcademicPeriod)
        .where(AcademicPeriod.institution_id == institution.id)
        .order_by(AcademicPeriod.start_date)
    ).all()


@router.post(
    "/academic-periods",
    response_model=AcademicPeriodRead,
    status_code=status.HTTP_201_CREATED,
)
def create_period(
    data: AcademicPeriodCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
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
    institution: Institution = Depends(get_active_institution),
):
    period = _get_period_or_404(db, period_id)
    if period.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Período académico no encontrado"
        )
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
    institution: Institution = Depends(get_active_institution),
):
    period = _get_period_or_404(db, period_id)
    if period.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Período académico no encontrado"
        )
    db.delete(period)
    db.commit()
    return Message(detail="Período académico eliminado")


# ── Escalas de notas ──────────────────────────────────────────────
@router.get("/grading-scales", response_model=list[GradingScaleRead])
def list_scales(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    return db.scalars(
        select(GradingScale)
        .where(GradingScale.institution_id == institution.id)
        .order_by(GradingScale.id)
    ).all()


@router.post(
    "/grading-scales",
    response_model=GradingScaleRead,
    status_code=status.HTTP_201_CREATED,
)
def create_scale(
    data: GradingScaleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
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
    institution: Institution = Depends(get_active_institution),
):
    scale = _get_scale_or_404(db, scale_id)
    if scale.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Escala de notas no encontrada"
        )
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
    institution: Institution = Depends(get_active_institution),
):
    scale = _get_scale_or_404(db, scale_id)
    if scale.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Escala de notas no encontrada"
        )
    db.delete(scale)
    db.commit()
    return Message(detail="Escala de notas eliminada")


# ── Configuración institucional (Fase H) ──────────────────────────
def _get_config_or_404(db: Session, institution: Institution) -> InstitutionConfig:
    config = db.scalar(
        select(InstitutionConfig)
        .where(InstitutionConfig.institution_id == institution.id)
        .order_by(InstitutionConfig.id)
        .limit(1)
    )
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
    institution: Institution = Depends(get_active_institution),
):
    """Configuración institucional (notas, moneda, tipo de período)."""
    return _get_config_or_404(db, institution)


@router.put("/institutions/config", response_model=InstitutionConfigRead)
def update_institution_config(
    data: InstitutionConfigUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    config = _get_config_or_404(db, institution)
    for field, value in data.model_dump().items():
        setattr(config, field, value)
    db.commit()
    db.refresh(config)
    return config

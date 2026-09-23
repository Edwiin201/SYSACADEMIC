"""Semillas del módulo Institutions (Fase H).

`ensure_institution_config`: crea la configuración institucional si no existe,
absorbiendo los valores de la primera escala de notas (nota_min=0,
nota_max, nota_aprobatoria=min_pass) como define la propuesta de tesis.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.institutions.models import (
    GradingScale,
    Institution,
    InstitutionConfig,
)


def ensure_institution_config() -> None:
    db = SessionLocal()
    try:
        institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
        if institution is None:
            return
        if db.scalar(select(InstitutionConfig.id).limit(1)):
            return
        scale = db.scalar(
            select(GradingScale).order_by(GradingScale.id).limit(1)
        )
        db.add(
            InstitutionConfig(
                institution_id=institution.id,
                nota_min=0,
                nota_max=scale.max_value if scale else 20,
                nota_aprobatoria=scale.min_pass_value if scale else 10.5,
                tipo_periodo=institution.type,
                moneda="PEN",
            )
        )
        db.commit()
        print("[OK] Configuración institucional creada (notas + moneda)")
    finally:
        db.close()
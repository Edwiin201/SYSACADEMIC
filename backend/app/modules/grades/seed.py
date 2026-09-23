"""Backfill de la Fase F: notas legacy → evaluaciones y notas ponderadas.

- Siembra los tipos de evaluación por defecto (P1/P2/P3/Final) y un
  subperíodo "Período completo" por período académico.
- (Fase I) La migración de la tabla `grades` (legacy) se retiró: sus datos
  ya fueron migrados a `evaluaciones` + `notas` y la tabla fue eliminada.
- Idempotente: solo migra si aún no existe ninguna nota por evaluación.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.grades.models import EvaluationType, Subperiod
from app.modules.grades.services import obtener_tipo
from app.modules.institutions.models import AcademicPeriod, Institution

# (code, nombre, peso %) — con pesos iguales equivale al promedio simple
TIPOS_DEFAULT = [
    ("parcial1", "Parcial 1", 25.0),
    ("parcial2", "Parcial 2", 25.0),
    ("parcial3", "Parcial 3", 25.0),
    ("final", "Final", 25.0),
]


def _seed_tipos(db: SessionLocal, institution_id: int) -> None:
    for code, name, weight in TIPOS_DEFAULT:
        if obtener_tipo(db, institution_id, code) is not None:
            continue
        db.add(
            EvaluationType(
                institution_id=institution_id,
                code=code,
                name=name,
                weight=weight,
            )
        )


def _seed_subperiodos(db: SessionLocal, institution_id: int) -> None:
    periods = db.scalars(
        select(AcademicPeriod).where(
            AcademicPeriod.institution_id == institution_id
        )
    ).all()
    for period in periods:
        if db.scalar(
            select(Subperiod.id).where(Subperiod.period_id == period.id).limit(1)
        ):
            continue
        db.add(
            Subperiod(
                institution_id=institution_id,
                period_id=period.id,
                name="Período completo",
                position=1,
                is_active=period.is_active,
            )
        )


def backfill_evaluaciones() -> None:
    db = SessionLocal()
    try:
        institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
        if institution is None:
            return
        _seed_tipos(db, institution.id)
        _seed_subperiodos(db, institution.id)

        db.commit()
    finally:
        db.close()
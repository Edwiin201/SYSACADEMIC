"""Backfill de la Fase F: notas legacy → evaluaciones y notas ponderadas.

- Siembra los tipos de evaluación por defecto (P1/P2/P3/Final) y un
  subperíodo "Período completo" por período académico.
- Migra las filas de `grades` (legacy) a `evaluaciones` + `notas`:
  cada parcial/final de una (matrícula, materia) se convierte en una
  evaluación del tipo correspondiente con su nota. Con los pesos por
  defecto (iguales), el promedio ponderado coincide con el legacy.
- Idempotente: solo migra si aún no existe ninguna nota por evaluación.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.grades.models import (
    EvaluationType,
    Grade,
    GradeNote,
    Subperiod,
)
from app.modules.grades.services import (
    find_or_create_evaluation,
    get_or_create_nota,
    obtener_subperiodo_default,
    obtener_tipo,
)
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.students.models import Enrollment

# (code, nombre, peso %) — con pesos iguales equivale al promedio simple
TIPOS_DEFAULT = [
    ("parcial1", "Parcial 1", 25.0),
    ("parcial2", "Parcial 2", 25.0),
    ("parcial3", "Parcial 3", 25.0),
    ("final", "Final", 25.0),
]

CAMPOS_LEGACY = (
    ("parcial1", "partial_one"),
    ("parcial2", "partial_two"),
    ("parcial3", "partial_three"),
    ("final", "final_note"),
)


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

        legacy = db.scalars(select(Grade)).all()
        if legacy and not db.scalar(select(GradeNote.id).limit(1)):
            for grade in legacy:
                enrollment = db.get(Enrollment, grade.enrollment_id)
                period_id = enrollment.period_id if enrollment else None
                salon_id = enrollment.salon_id if enrollment else None
                subperiod = obtener_subperiodo_default(db, period_id)
                for code, field in CAMPOS_LEGACY:
                    value = getattr(grade, field)
                    if value is None:
                        continue
                    etype = obtener_tipo(db, institution.id, code)
                    if etype is None:
                        continue
                    evaluation = find_or_create_evaluation(
                        db,
                        institution_id=institution.id,
                        period_id=period_id,
                        subperiod_id=subperiod.id if subperiod else None,
                        subject_id=grade.subject_id,
                        salon_id=salon_id,
                        evaluation_type_id=etype.id,
                    )
                    nota = get_or_create_nota(db, evaluation.id, grade.enrollment_id)
                    nota.score = value
                    if code == "final" and grade.comment:
                        nota.comment = grade.comment
            db.commit()
            print(
                f"[OK] {len(legacy)} registros de notas legacy migrados "
                "a evaluaciones ponderadas"
            )
        else:
            db.commit()
    finally:
        db.close()
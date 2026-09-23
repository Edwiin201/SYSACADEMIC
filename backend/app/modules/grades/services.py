"""Lógica compartida del módulo Notas (Fase F).

- `calcular_promedio`: equivalente Python de `fn_promedio_estudiante`.
  La nota "final" fija el promedio si existe; si no, pondera los parciales
  presentes re-normalizando por la suma de sus pesos (con los pesos por
  defecto iguales coincide con el promedio simple legacy).
- `find_or_create_evaluation` / `get_or_create_nota`: escritura idempotente
  en `evaluaciones` y `notas`.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.grades.models import (
    Evaluation,
    EvaluationType,
    GradeNote,
    Subperiod,
)

TIPOS_PONDERABLES = ("parcial1", "parcial2", "parcial3")


def calcular_promedio(
    db: Session, enrollment_id: int, subject_id: int
) -> tuple[float | None, dict[str, float | None]]:
    """Promedio ponderado y notas por código de tipo (`fn_promedio_estudiante`)."""
    rows = db.execute(
        select(EvaluationType.code, EvaluationType.weight, GradeNote.score)
        .select_from(Evaluation)
        .join(GradeNote, GradeNote.evaluation_id == Evaluation.id)
        .join(EvaluationType, EvaluationType.id == Evaluation.evaluation_type_id)
        .where(
            Evaluation.subject_id == subject_id,
            GradeNote.enrollment_id == enrollment_id,
        )
    ).all()

    notas: dict[str, float | None] = {}
    for code, _weight, score in rows:
        if code not in notas:
            notas[code] = score

    final = notas.get("final")
    if final is not None:
        return round(final, 2), notas

    parciales = [
        (score, weight)
        for code, weight, score in rows
        if code in TIPOS_PONDERABLES and score is not None and (weight or 0) > 0
    ]
    if not parciales:
        return None, notas
    total = sum(score * weight for score, weight in parciales)
    pesos = sum(weight for _score, weight in parciales)
    if not pesos:
        return None, notas
    return round(total / pesos, 2), notas


def obtener_subperiodo_default(db: Session, period_id: int | None) -> Subperiod | None:
    """Primer subperíodo de un período (semilla automática de Fase F)."""
    if period_id is None:
        return None
    return db.scalar(
        select(Subperiod)
        .where(Subperiod.period_id == period_id)
        .order_by(Subperiod.position)
        .limit(1)
    )


def obtener_tipo(db: Session, institution_id: int, code: str) -> EvaluationType | None:
    return db.scalar(
        select(EvaluationType).where(
            EvaluationType.institution_id == institution_id,
            EvaluationType.code == code,
        )
    )


def find_or_create_evaluation(
    db: Session,
    *,
    institution_id: int,
    period_id: int | None,
    subperiod_id: int | None,
    subject_id: int,
    salon_id: int | None,
    evaluation_type_id: int,
) -> Evaluation:
    """Sesión de evaluación exacta o crea (find-or-create, match con NULL)."""
    query = select(Evaluation)
    for col, val in (
        ("period_id", period_id),
        ("subperiod_id", subperiod_id),
        ("subject_id", subject_id),
        ("salon_id", salon_id),
        ("evaluation_type_id", evaluation_type_id),
    ):
        attr = getattr(Evaluation, col)
        query = query.where(attr.is_(None) if val is None else attr == val)
    evaluation = db.scalar(query)
    if evaluation is not None:
        return evaluation

    etype = db.get(EvaluationType, evaluation_type_id)
    evaluation = Evaluation(
        institution_id=institution_id,
        period_id=period_id,
        subperiod_id=subperiod_id,
        subject_id=subject_id,
        salon_id=salon_id,
        evaluation_type_id=evaluation_type_id,
        name=etype.name if etype else f"Evaluación #{evaluation_type_id}",
    )
    db.add(evaluation)
    db.flush()
    return evaluation


def get_or_create_nota(
    db: Session, evaluation_id: int, enrollment_id: int
) -> GradeNote:
    nota = db.scalar(
        select(GradeNote).where(
            GradeNote.evaluation_id == evaluation_id,
            GradeNote.enrollment_id == enrollment_id,
        )
    )
    if nota is not None:
        return nota
    nota = GradeNote(evaluation_id=evaluation_id, enrollment_id=enrollment_id)
    db.add(nota)
    db.flush()
    return nota
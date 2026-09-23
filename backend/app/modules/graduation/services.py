"""Servicios del módulo Egreso (Fase H).

- `nota_aprobatoria`: umbral desde `configuracion_institucion` (valor absorbido
  de la escala de notas) con fallback a la escala y al estándar 10.5.
- `calcular_egreso`: promedio ponderado por créditos de las materias con nota
  (`fn_promedio_estudiante` por materia) y créditos aprobados desde el plan
  (`enrollment_courses`).
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.grades.services import calcular_promedio
from app.modules.graduation.models import GraduationRecord
from app.modules.institutions.models import GradingScale, InstitutionConfig
from app.modules.students.models import Enrollment, EnrollmentCourse


def nota_aprobatoria(db: Session) -> float:
    """Nota mínima aprobatoria configurada (config → escala → 10.5)."""
    config = db.scalar(select(InstitutionConfig).limit(1))
    if config is not None:
        return config.nota_aprobatoria
    scale = db.scalar(select(GradingScale).order_by(GradingScale.id).limit(1))
    if scale is not None:
        return scale.min_pass_value
    return 10.5


def calcular_egreso(
    db: Session, enrollment_id: int
) -> tuple[float | None, int, int, list[dict]]:
    """Calcula promedio final, créditos aprobados, créditos totales y detalle.

    Promedio ponderado por créditos de las materias con nota registrada; si
    ninguna tiene créditos, promedio simple de las notas por materia.
    """
    courses = db.scalars(
        select(EnrollmentCourse).where(
            EnrollmentCourse.enrollment_id == enrollment_id
        )
    ).all()
    minimo = nota_aprobatoria(db)
    total_creditos = sum(ec.credits or 0 for ec in courses)

    detalle: list[dict] = []
    aprobados = 0
    for ec in courses:
        promedio, _notas = calcular_promedio(db, enrollment_id, ec.subject_id)
        ok = promedio is not None and promedio >= minimo
        if ok:
            aprobados += ec.credits or 0
        detalle.append(
            {
                "subject_id": ec.subject_id,
                "promedio": promedio,
                "creditos": ec.credits or 0,
                "aprobado": ok,
            }
        )

    pares = [(d["promedio"], d["creditos"]) for d in detalle if d["promedio"] is not None]
    if not pares:
        promedio_final: float | None = None
    else:
        pesos = sum(c for _p, c in pares)
        if pesos > 0:
            promedio_final = round(
                sum(p * c for p, c in pares) / pesos, 2
            )
        else:
            promedio_final = round(sum(p for p, _c in pares) / len(pares), 2)

    return promedio_final, aprobados, total_creditos, detalle


def obtener_o_calcular(db: Session, enrollment_id: int) -> dict:
    """Resuelve expediente existente o calcula uno nuevo (vista de datos)."""
    record = db.scalar(
        select(GraduationRecord).where(
            GraduationRecord.enrollment_id == enrollment_id
        )
    )
    promedio, aprobados, totales, detalle = calcular_egreso(db, enrollment_id)
    enrollment = db.get(Enrollment, enrollment_id)
    return {
        "record": record,
        "promedio_calculado": promedio,
        "creditos_aprobados_calculados": aprobados,
        "creditos_totales": totales,
        "detalle_cursos": detalle,
        "estudiante": (
            f"{enrollment.student.last_name}, {enrollment.student.first_name}"
            if enrollment else None
        ),
        "period_id": enrollment.period_id if enrollment else None,
    }
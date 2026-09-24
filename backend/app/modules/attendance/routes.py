"""Rutas HTTP del módulo Asistencia (reescrita en la Fase E).

El registro se hace por **sesión de clase**: cada alta crea (upsert) la
sesión de la asignación en la fecha y una asistencia por estudiante de la
matrícula, validando:

- que el estudiante pertenezca al salón de la sesión
  (`fn_validar_asistencia_estudiante`), y
- que los docentes solo registren en sus propias asignaciones (403 en
  caso contrario, o 403 si no cubren el grupo de la sesión genérica).

La tabla `attendance` legacy se conserva (limpieza en Fase I).
"""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.access_scope import scoped_enrollment_ids
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.academics.models import Salon
from app.modules.attendance.models import ClassSession, StudentAttendance
from app.modules.attendance.schemas import (
    AttendanceBulkCreate,
    Message,
)
from app.modules.attendance.services import get_or_create_session, teacher_covers_group
from app.modules.auth.models import User
from app.modules.institutions.models import Institution
from app.modules.people.models import Teacher
from app.modules.schedules.models import TeacherAssignment
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/attendance", tags=["Asistencia"])

teacher_roles = require_roles("admin", "docente")


def _attendance_dict(sa: StudentAttendance, session: ClassSession) -> dict:
    return {
        "id": sa.id,
        "enrollment_id": sa.enrollment_id,
        "date": session.session_date,
        "status": sa.status,
        "created_at": sa.created_at,
    }


@router.get("", response_model=list[dict])
def list_attendance(
    date_filter: date | None = None,
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    enrollment_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Consulta de asistencias. Por fecha y/o filtros académicos (scope institución)."""
    query = select(StudentAttendance, ClassSession).join(
        ClassSession, StudentAttendance.session_id == ClassSession.id
    )
    # Scope institución: sesión cuelga del salón de la institución activa
    query = query.join(
        Salon,
        ClassSession.salon_id == Salon.id,
    ).where(Salon.institution_id == institution.id)
    allowed_enrollment_ids = scoped_enrollment_ids(db, user)
    if allowed_enrollment_ids is not None:
        if not allowed_enrollment_ids:
            return []
        if enrollment_id is not None and enrollment_id not in allowed_enrollment_ids:
            return []
        query = query.where(StudentAttendance.enrollment_id.in_(allowed_enrollment_ids))
    if date_filter:
        query = query.where(ClassSession.session_date == date_filter)
    if enrollment_id:
        query = query.where(StudentAttendance.enrollment_id == enrollment_id)

    # Filtro por curso vía matrículas
    if period_id or program_id or grade_id:
        eq = select(Enrollment.id)
        if period_id:
            eq = eq.where(Enrollment.period_id == period_id)
        if program_id:
            eq = eq.where(Enrollment.program_id == program_id)
        if grade_id:
            eq = eq.where(Enrollment.grade_id == grade_id)
        ids = list(db.scalars(eq).all())
        if not ids:
            return []
        query = query.where(StudentAttendance.enrollment_id.in_(ids))

    rows = db.execute(
        query.order_by(ClassSession.session_date.desc(), StudentAttendance.id)
    ).all()
    return [_attendance_dict(sa, session) for sa, session in rows]


@router.post(
    "/bulk",
    response_model=list[dict],
    status_code=status.HTTP_201_CREATED,
)
def bulk_create_attendance(
    data: AttendanceBulkCreate,
    db: Session = Depends(get_db),
    user: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    """Registra (upsert) la asistencia de un grupo en una sesión/fecha."""
    enrollments: dict[int, Enrollment] = {}
    for item in data.items:
        if item.enrollment_id in enrollments:
            continue
        enrollment = db.get(Enrollment, item.enrollment_id)
        if (
            enrollment is None
            or enrollment.student.institution_id != institution.id
        ):
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"Matrícula {item.enrollment_id} no encontrada",
            )
        enrollments[item.enrollment_id] = enrollment

    is_admin = user.role == "admin"
    teacher = None
    if not is_admin:
        teacher = db.scalar(select(Teacher).where(Teacher.user_id == user.id))
        if teacher is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Tu cuenta de usuario no está vinculada a un docente",
            )

    assignment = None
    if data.assignment_id is not None:
        assignment = db.get(TeacherAssignment, data.assignment_id)
        if assignment is None or assignment.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Asignación no encontrada"
            )
        if not is_admin and assignment.teacher_id != teacher.id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo puedes registrar asistencia en tus propias asignaciones",
            )
        salon_id = assignment.salon_id
    else:
        # Sesión "genérica": si todo el grupo comparte salón se conserva
        # ese contexto; si mezcla salones (UI legacy) se usa la sesión del
        # día sin salón y se omite la validación de pertenencia.
        salones = {e.salon_id for e in enrollments.values()}
        salon_id = next(iter(salones), None) if len(salones) == 1 else None
        if not is_admin:
            for enrollment in enrollments.values():
                if not teacher_covers_group(
                    db, teacher.id, enrollment, enrollment.salon_id
                ):
                    raise HTTPException(
                        status.HTTP_403_FORBIDDEN,
                        f"No tienes una asignación para el grupo de la "
                        f"matrícula {enrollment.id}",
                    )

    session = get_or_create_session(
        db,
        assignment_id=assignment.id if assignment else None,
        salon_id=salon_id,
        session_date=data.date,
    )

    # Regla del trigger fn_validar_asistencia_estudiante: el estudiante
    # debe pertenecer al salón de la sesión.
    if session.salon_id is not None:
        for enrollment in enrollments.values():
            if enrollment.salon_id != session.salon_id:
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST,
                    f"La matrícula {enrollment.id} no pertenece al salón "
                    "de la sesión",
                )

    # Fase I: cada registro se delega a `sp_registrar_asistencia` (upsert) y la
    # pertenencia al salón queda garantizada por el trigger
    # `fn_validar_asistencia_estudiante` a nivel de base de datos.
    for item in data.items:
        db.execute(
            text("SELECT sp_registrar_asistencia(:s, :enr, :estado)"),
            {
                "s": session.id,
                "enr": item.enrollment_id,
                "estado": item.status,
            },
        )

    db.commit()
    records = db.scalars(
        select(StudentAttendance).where(
            StudentAttendance.session_id == session.id,
            StudentAttendance.enrollment_id.in_(
                [item.enrollment_id for item in data.items]
            ),
        )
    ).all()
    by_enrollment = {r.enrollment_id: r for r in records}
    return [
        _attendance_dict(by_enrollment[item.enrollment_id], session)
        for item in data.items
    ]


@router.delete("/{attendance_id}", response_model=Message)
def delete_attendance(
    attendance_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(teacher_roles),
    institution: Institution = Depends(get_active_institution),
):
    record = db.get(StudentAttendance, attendance_id)
    enrollment = db.get(Enrollment, record.enrollment_id) if record else None
    if (
        record is None
        or enrollment is None
        or enrollment.student.institution_id != institution.id
    ):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Registro de asistencia no encontrado"
        )
    if user.role != "admin":
        teacher = db.scalar(select(Teacher).where(Teacher.user_id == user.id))
        if teacher is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Tu cuenta de usuario no está vinculada a un docente",
            )
        session = db.get(ClassSession, record.session_id)
        if session and session.assignment_id is not None:
            assignment = db.get(TeacherAssignment, session.assignment_id)
            if assignment and assignment.teacher_id != teacher.id:
                raise HTTPException(
                    status.HTTP_403_FORBIDDEN,
                    "Solo puedes eliminar asistencias de tus asignaciones",
                )
        elif session:
            if enrollment and not teacher_covers_group(
                db, teacher.id, enrollment, session.salon_id
            ):
                raise HTTPException(
                    status.HTTP_403_FORBIDDEN,
                    "No tienes una asignación para el grupo de esta sesión",
                )
    db.delete(record)
    db.commit()
    return Message(detail="Registro de asistencia eliminado")

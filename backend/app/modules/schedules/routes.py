"""Rutas HTTP del módulo Horarios.

Fase E: cada clase del horario cuelga de una **asignación docente**
(`teacher_assignments`): quién dicta qué materia a qué grupo y en qué
salón. Al crear/editar una clase se resuelve (o reusa) la asignación.

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.access_scope import scoped_salon_ids
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.academics.models import (
    AcademicProgram,
    GradeLevel,
    Salon,
    Section,
    Subject,
)
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.people.models import Person, Teacher
from app.modules.schedules.models import Schedule, TeacherAssignment
from app.modules.schedules.schemas import Message, ScheduleCreate
from app.modules.schedules.services import find_or_create_assignment

router = APIRouter(prefix="/schedules", tags=["Horarios"])

admin_only = require_roles("admin")


def _get_schedule_or_404(
    db: Session, schedule_id: int, institution_id: int | None = None
) -> Schedule:
    schedule = db.get(Schedule, schedule_id)
    if schedule is None or (
        institution_id is not None and schedule.institution_id != institution_id
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Horario no encontrado")
    return schedule


def _resolve_teacher(
    db: Session, data: ScheduleCreate, institution: Institution
) -> int | None:
    """Devuelve el `teacher_id` canónico (desde la asignación docente).

    Fase I: se eliminó la columna legacy `schedules.teacher_user_id`; el
    docente del horario vive en `teacher_assignments`. Se conserva la
    compatibilidad de aceptar `teacher_user_id` al crear (se resuelve).
    """
    teacher_id = data.teacher_id
    teacher_user_id = data.teacher_user_id
    # Compatibilidad: si solo llega teacher_user_id, resuelve el docente.
    if teacher_id is None and teacher_user_id is not None:
        teacher = db.scalar(
            select(Teacher).where(Teacher.user_id == teacher_user_id)
        )
        if teacher is not None:
            teacher_id = teacher.id
    if teacher_id is not None:
        teacher = db.get(Teacher, teacher_id)
        if teacher is None or teacher.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Docente no encontrado"
            )
    return teacher_id


def _schedule_values(
    db: Session, data: ScheduleCreate, institution: Institution
) -> dict:
    """Valida referencias y devuelve las columnas del horario más asignación."""
    for fk, model in (
        (data.program_id, AcademicProgram),
        (data.grade_id, GradeLevel),
        (data.subject_id, Subject),
    ):
        record = db.get(model, fk)
        if record is None or record.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, f"{model.__name__} no encontrado (id {fk})"
            )
    if data.section_id is not None:
        section = db.get(Section, data.section_id)
        if section is None or section.institution_id != institution.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Sección no encontrada")

    teacher_id = _resolve_teacher(db, data, institution)

    salon_id = None
    if data.salon_id is not None:
        salon = db.get(Salon, data.salon_id)
        if salon is None or salon.institution_id != institution.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Salón no encontrado")
        if salon.grade_id != data.grade_id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El salón no pertenece al grado de la clase",
            )
        if (
            data.section_id is not None
            and salon.section_id is not None
            and salon.section_id != data.section_id
        ):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El salón no pertenece a la sección de la clase",
            )
        salon_id = salon.id

    assignment = find_or_create_assignment(
        db,
        institution_id=institution.id,
        teacher_id=teacher_id,
        subject_id=data.subject_id,
        program_id=data.program_id,
        grade_id=data.grade_id,
        section_id=data.section_id,
        salon_id=salon_id,
    )
    return {
        "institution_id": institution.id,
        "program_id": data.program_id,
        "grade_id": data.grade_id,
        "section_id": data.section_id,
        "subject_id": data.subject_id,
        "assignment_id": assignment.id,
        "day_of_week": data.day_of_week,
        "start_time": data.start_time,
        "end_time": data.end_time,
        "classroom": data.classroom,
    }


def _schedule_dict(db: Session, schedule: Schedule) -> dict:
    assignment = (
        db.get(TeacherAssignment, schedule.assignment_id)
        if schedule.assignment_id
        else None
    )
    teacher_name = None
    teacher_user_id = None
    if assignment and assignment.teacher_id:
        teacher = db.get(Teacher, assignment.teacher_id)
        if teacher:
            persona = db.get(Person, teacher.person_id)
            teacher_name = f"{persona.first_name} {persona.last_name}"
            teacher_user_id = teacher.user_id

    salon_id = None
    salon_name = None
    if assignment and assignment.salon_id:
        salon = db.get(Salon, assignment.salon_id)
        if salon:
            salon_id = salon.id
            period = db.get(AcademicPeriod, salon.period_id)
            grade = db.get(GradeLevel, salon.grade_id)
            section = db.get(Section, salon.section_id) if salon.section_id else None
            label = ""
            if period:
                label += period.name
            if grade:
                label += f" · {grade.name}"
            if section:
                label += f" · {section.name}"
            salon_name = label or f"Salón #{salon.id}"

    return {
        "id": schedule.id,
        "institution_id": schedule.institution_id,
        "program_id": schedule.program_id,
        "grade_id": schedule.grade_id,
        "section_id": schedule.section_id,
        "subject_id": schedule.subject_id,
        "teacher_user_id": teacher_user_id,
        "teacher_id": assignment.teacher_id if assignment else None,
        "teacher_name": teacher_name,
        "assignment_id": schedule.assignment_id,
        "salon_id": salon_id,
        "salon_name": salon_name,
        "day_of_week": schedule.day_of_week,
        "start_time": schedule.start_time,
        "end_time": schedule.end_time,
        "classroom": schedule.classroom,
        "created_at": schedule.created_at,
    }


@router.get("")
def list_schedules(
    program_id: int | None = None,
    grade_id: int | None = None,
    section_id: int | None = None,
    day_of_week: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Schedule).where(Schedule.institution_id == institution.id)
    if user.role_code == "DOCENTE":
        teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
        if teacher_id is None:
            return []
        query = query.join(
            TeacherAssignment,
            Schedule.assignment_id == TeacherAssignment.id,
        ).where(TeacherAssignment.teacher_id == teacher_id)
    elif user.role_code not in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        allowed_salon_ids = scoped_salon_ids(db, user)
        if not allowed_salon_ids:
            return []
        query = query.join(
            TeacherAssignment,
            Schedule.assignment_id == TeacherAssignment.id,
        ).where(TeacherAssignment.salon_id.in_(allowed_salon_ids))
    if program_id:
        query = query.where(Schedule.program_id == program_id)
    if grade_id:
        query = query.where(Schedule.grade_id == grade_id)
    if section_id:
        query = query.where(Schedule.section_id == section_id)
    if day_of_week:
        query = query.where(Schedule.day_of_week == day_of_week)
    schedules = db.scalars(
        query.order_by(Schedule.day_of_week, Schedule.start_time)
    ).all()
    return [_schedule_dict(db, s) for s in schedules]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_schedule(
    data: ScheduleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    values = _schedule_values(db, data, institution)
    schedule = Schedule(**values)
    db.add(schedule)
    db.commit()
    db.refresh(schedule)
    return _schedule_dict(db, schedule)


@router.put("/{schedule_id}")
def update_schedule(
    schedule_id: int,
    data: ScheduleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    schedule = _get_schedule_or_404(db, schedule_id, institution.id)
    values = _schedule_values(db, data, institution)
    for field, value in values.items():
        setattr(schedule, field, value)
    db.commit()
    db.refresh(schedule)
    return _schedule_dict(db, schedule)


@router.delete("/{schedule_id}", response_model=Message)
def delete_schedule(
    schedule_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    schedule = _get_schedule_or_404(db, schedule_id, institution.id)
    db.delete(schedule)
    db.commit()
    return Message(detail="Horario eliminado")

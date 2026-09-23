"""Rutas HTTP del módulo Horarios.

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.academics.models import AcademicProgram, GradeLevel, Section, Subject
from app.modules.auth.models import User
from app.modules.institutions.models import Institution
from app.modules.schedules.models import Schedule
from app.modules.schedules.schemas import Message, ScheduleCreate, ScheduleRead

router = APIRouter(prefix="/schedules", tags=["Horarios"])

admin_only = require_roles("admin")


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución",
        )
    return institution


def _get_schedule_or_404(db: Session, schedule_id: int) -> Schedule:
    schedule = db.get(Schedule, schedule_id)
    if schedule is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Horario no encontrado")
    return schedule


@router.get("", response_model=list[ScheduleRead])
def list_schedules(
    program_id: int | None = None,
    grade_id: int | None = None,
    section_id: int | None = None,
    day_of_week: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Schedule)
    if program_id:
        query = query.where(Schedule.program_id == program_id)
    if grade_id:
        query = query.where(Schedule.grade_id == grade_id)
    if section_id:
        query = query.where(Schedule.section_id == section_id)
    if day_of_week:
        query = query.where(Schedule.day_of_week == day_of_week)
    return db.scalars(
        query.order_by(Schedule.day_of_week, Schedule.start_time)
    ).all()


@router.post(
    "",
    response_model=ScheduleRead,
    status_code=status.HTTP_201_CREATED,
)
def create_schedule(
    data: ScheduleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
    for fk, model in (
        (data.program_id, AcademicProgram),
        (data.grade_id, GradeLevel),
        (data.subject_id, Subject),
    ):
        if db.get(model, fk) is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, f"{model.__name__} no encontrado (id {fk})"
            )
    if data.section_id is not None and db.get(Section, data.section_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sección no encontrada")
    if data.teacher_user_id is not None and db.get(User, data.teacher_user_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Docente no encontrado")

    schedule = Schedule(institution_id=institution.id, **data.model_dump())
    db.add(schedule)
    db.commit()
    db.refresh(schedule)
    return schedule


@router.put("/{schedule_id}", response_model=ScheduleRead)
def update_schedule(
    schedule_id: int,
    data: ScheduleCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    schedule = _get_schedule_or_404(db, schedule_id)
    for field, value in data.model_dump().items():
        setattr(schedule, field, value)
    db.commit()
    db.refresh(schedule)
    return schedule


@router.delete("/{schedule_id}", response_model=Message)
def delete_schedule(
    schedule_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    schedule = _get_schedule_or_404(db, schedule_id)
    db.delete(schedule)
    db.commit()
    return Message(detail="Horario eliminado")
"""Rutas HTTP del módulo Académico.

Lectura: cualquier usuario autenticado. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.academics.models import (
    AcademicProgram,
    Classroom,
    GradeLevel,
    Salon,
    Section,
    StudyPlan,
    StudyPlanCourse,
    Subject,
)
from app.modules.academics.schemas import (
    AcademicProgramCreate,
    AcademicProgramRead,
    ClassroomCreate,
    ClassroomRead,
    GradeLevelCreate,
    GradeLevelRead,
    Message,
    PlanCourseInput,
    SalonCreate,
    SectionCreate,
    SectionRead,
    StudyPlanCreate,
    SubjectCreate,
    SubjectRead,
)
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.students.models import Enrollment

router = APIRouter(prefix="/academic", tags=["Estructura académica"])

admin_only = require_roles("admin")


def _get_program_or_404(db: Session, program_id: int) -> AcademicProgram:
    program = db.get(AcademicProgram, program_id)
    if program is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Programa académico no encontrado")
    return program


def _get_grade_or_404(db: Session, grade_id: int) -> GradeLevel:
    grade = db.get(GradeLevel, grade_id)
    if grade is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Grado no encontrado")
    return grade


def _get_section_or_404(db: Session, section_id: int) -> Section:
    section = db.get(Section, section_id)
    if section is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sección no encontrada")
    return section


def _get_subject_or_404(db: Session, subject_id: int) -> Subject:
    subject = db.get(Subject, subject_id)
    if subject is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Materia no encontrada")
    return subject


def _get_plan_or_404(db: Session, plan_id: int) -> StudyPlan:
    plan = db.get(StudyPlan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan de estudios no encontrado")
    return plan


def _get_classroom_or_404(db: Session, classroom_id: int) -> Classroom:
    classroom = db.get(Classroom, classroom_id)
    if classroom is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Aula no encontrada")
    return classroom


def _get_salon_or_404(db: Session, salon_id: int) -> Salon:
    salon = db.get(Salon, salon_id)
    if salon is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Salón no encontrado")
    return salon


def _plan_dict(db: Session, plan: StudyPlan) -> dict:
    courses = []
    for course in plan.courses:
        subject = db.get(Subject, course.subject_id)
        courses.append(
            {
                "id": course.id,
                "subject_id": course.subject_id,
                "subject_name": subject.name if subject else f"#{course.subject_id}",
                "credits": (
                    course.credits if course.credits is not None
                    else (subject.credits if subject else 0)
                ),
                "is_required": course.is_required,
                "order_index": course.order_index,
            }
        )
    return {
        "id": plan.id,
        "institution_id": plan.institution_id,
        "program_id": plan.program_id,
        "name": plan.name,
        "description": plan.description,
        "total_credits": plan.total_credits,
        "is_active": plan.is_active,
        "created_at": plan.created_at,
        "courses": sorted(courses, key=lambda c: (c["order_index"], c["id"])),
    }


def _salon_dict(db: Session, salon: Salon) -> dict:
    period = db.get(AcademicPeriod, salon.period_id)
    grade = db.get(GradeLevel, salon.grade_id)
    section = db.get(Section, salon.section_id) if salon.section_id else None
    room = db.get(Classroom, salon.classroom_id) if salon.classroom_id else None
    program = db.get(AcademicProgram, grade.program_id) if grade else None
    ocupacion = db.scalar(
        select(func.count(Enrollment.id)).where(
            Enrollment.salon_id == salon.id,
            Enrollment.status == "activo",
        )
    ) or 0
    return {
        "id": salon.id,
        "institution_id": salon.institution_id,
        "period_id": salon.period_id,
        "period_name": period.name if period else f"#{salon.period_id}",
        "program_id": program.id if program else None,
        "program_name": program.name if program else "—",
        "grade_id": salon.grade_id,
        "grade_name": grade.name if grade else f"#{salon.grade_id}",
        "section_id": salon.section_id,
        "section_name": section.name if section else None,
        "classroom_id": salon.classroom_id,
        "classroom_name": room.name if room else None,
        "shift": salon.shift,
        "capacity": salon.capacity,
        "occupancy": ocupacion,
        "is_active": salon.is_active,
        "created_at": salon.created_at,
    }


# ── Programas (Carrera / Nivel) ────────────────────────────────────
@router.get("/programs", response_model=list[AcademicProgramRead])
def list_programs(
    kind: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(AcademicProgram).where(
        AcademicProgram.institution_id == institution.id
    )
    if kind:
        query = query.where(AcademicProgram.kind == kind)
    return db.scalars(query.order_by(AcademicProgram.id)).all()


@router.post(
    "/programs",
    response_model=AcademicProgramRead,
    status_code=status.HTTP_201_CREATED,
)
def create_program(
    data: AcademicProgramCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    program = AcademicProgram(institution_id=institution.id, **data.model_dump())
    db.add(program)
    db.commit()
    db.refresh(program)
    return program


@router.put("/programs/{program_id}", response_model=AcademicProgramRead)
def update_program(
    program_id: int,
    data: AcademicProgramCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    program = _get_program_or_404(db, program_id)
    if program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Programa académico no encontrado"
        )
    for field, value in data.model_dump().items():
        setattr(program, field, value)
    db.commit()
    db.refresh(program)
    return program


@router.delete("/programs/{program_id}", response_model=Message)
def delete_program(
    program_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    program = _get_program_or_404(db, program_id)
    if program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Programa académico no encontrado"
        )
    db.delete(program)
    db.commit()
    return Message(detail="Programa académico eliminado")


# ── Grados (Ciclo/Semestre o Grado escolar) ────────────────────────
@router.get("/grades", response_model=list[GradeLevelRead])
def list_grades(
    program_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = (
        select(GradeLevel)
        .join(AcademicProgram, GradeLevel.program_id == AcademicProgram.id)
        .where(AcademicProgram.institution_id == institution.id)
    )
    if program_id:
        query = query.where(GradeLevel.program_id == program_id)
    return db.scalars(query.order_by(GradeLevel.order_index)).all()


@router.post(
    "/grades",
    response_model=GradeLevelRead,
    status_code=status.HTTP_201_CREATED,
)
def create_grade(
    data: GradeLevelCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    program = _get_program_or_404(db, data.program_id)
    if program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Programa académico no encontrado"
        )
    grade = GradeLevel(**data.model_dump())
    db.add(grade)
    db.commit()
    db.refresh(grade)
    return grade


@router.put("/grades/{grade_id}", response_model=GradeLevelRead)
def update_grade(
    grade_id: int,
    data: GradeLevelCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    grade = _get_grade_or_404(db, grade_id)
    if grade.program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Grado no encontrado"
        )
    for field, value in data.model_dump().items():
        setattr(grade, field, value)
    db.commit()
    db.refresh(grade)
    return grade


@router.delete("/grades/{grade_id}", response_model=Message)
def delete_grade(
    grade_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    grade = _get_grade_or_404(db, grade_id)
    if grade.program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Grado no encontrado"
        )
    db.delete(grade)
    db.commit()
    return Message(detail="Grado eliminado")


# ── Secciones (A, B, C...) ─────────────────────────────────────────
@router.get("/sections", response_model=list[SectionRead])
def list_sections(
    grade_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = (
        select(Section)
        .join(GradeLevel, Section.grade_id == GradeLevel.id)
        .join(AcademicProgram, GradeLevel.program_id == AcademicProgram.id)
        .where(AcademicProgram.institution_id == institution.id)
    )
    if grade_id:
        query = query.where(Section.grade_id == grade_id)
    return db.scalars(query.order_by(Section.id)).all()


@router.post(
    "/sections",
    response_model=SectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_section(
    data: SectionCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    grade = _get_grade_or_404(db, data.grade_id)
    if grade.program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Grado no encontrado"
        )
    section = Section(**data.model_dump())
    db.add(section)
    db.commit()
    db.refresh(section)
    return section


@router.put("/sections/{section_id}", response_model=SectionRead)
def update_section(
    section_id: int,
    data: SectionCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    section = _get_section_or_404(db, section_id)
    if section.grade.program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Sección no encontrada"
        )
    for field, value in data.model_dump().items():
        setattr(section, field, value)
    db.commit()
    db.refresh(section)
    return section


@router.delete("/sections/{section_id}", response_model=Message)
def delete_section(
    section_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    section = _get_section_or_404(db, section_id)
    if section.grade.program.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Sección no encontrada"
        )
    db.delete(section)
    db.commit()
    return Message(detail="Sección eliminada")


# ── Materias ───────────────────────────────────────────────────────
@router.get("/subjects", response_model=list[SubjectRead])
def list_subjects(
    program_id: int | None = None,
    grade_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Subject).where(Subject.institution_id == institution.id)
    if program_id:
        query = query.where(Subject.program_id == program_id)
    if grade_id:
        query = query.where(Subject.grade_id == grade_id)
    return db.scalars(query.order_by(Subject.name)).all()


@router.post(
    "/subjects",
    response_model=SubjectRead,
    status_code=status.HTTP_201_CREATED,
)
def create_subject(
    data: SubjectCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    subject = Subject(institution_id=institution.id, **data.model_dump())
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


@router.put("/subjects/{subject_id}", response_model=SubjectRead)
def update_subject(
    subject_id: int,
    data: SubjectCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    subject = _get_subject_or_404(db, subject_id)
    if subject.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Materia no encontrada"
        )
    for field, value in data.model_dump().items():
        setattr(subject, field, value)
    db.commit()
    db.refresh(subject)
    return subject


@router.delete("/subjects/{subject_id}", response_model=Message)
def delete_subject(
    subject_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    subject = _get_subject_or_404(db, subject_id)
    if subject.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Materia no encontrada"
        )
    db.delete(subject)
    db.commit()
    return Message(detail="Materia eliminada")


# ── Planes de estudio (malla curricular, Fase C) ──────────────────
@router.get("/plans", response_model=list[dict])
def list_plans(
    program_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(StudyPlan).where(StudyPlan.institution_id == institution.id)
    if program_id:
        query = query.where(StudyPlan.program_id == program_id)
    return [_plan_dict(db, p) for p in db.scalars(query.order_by(StudyPlan.name)).all()]


@router.post("/plans", status_code=status.HTTP_201_CREATED)
def create_plan(
    data: StudyPlanCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    _get_program_or_404(db, data.program_id)
    plan = StudyPlan(
        institution_id=institution.id,
        program_id=data.program_id,
        name=data.name,
        description=data.description,
        total_credits=data.total_credits,
        is_active=data.is_active,
    )
    db.add(plan)
    db.flush()
    for course in data.courses:
        _get_subject_or_404(db, course.subject_id)
        db.add(
            StudyPlanCourse(
                plan_id=plan.id,
                subject_id=course.subject_id,
                credits=course.credits,
                is_required=course.is_required,
                order_index=course.order_index,
            )
        )
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.put("/plans/{plan_id}")
def update_plan(
    plan_id: int,
    data: StudyPlanCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    plan = _get_plan_or_404(db, plan_id)
    if plan.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Plan de estudios no encontrado"
        )
    _get_program_or_404(db, data.program_id)
    for field in ("program_id", "name", "description", "total_credits", "is_active"):
        setattr(plan, field, getattr(data, field))
    # Reemplaza la malla completa: se conserva si no se envían cursos
    if data.courses:
        for course in plan.courses:
            db.delete(course)
        db.flush()
        for course in data.courses:
            _get_subject_or_404(db, course.subject_id)
            db.add(
                StudyPlanCourse(
                    plan_id=plan.id,
                    subject_id=course.subject_id,
                    credits=course.credits,
                    is_required=course.is_required,
                    order_index=course.order_index,
                )
            )
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.delete("/plans/{plan_id}", response_model=Message)
def delete_plan(
    plan_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    plan = _get_plan_or_404(db, plan_id)
    if plan.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Plan de estudios no encontrado"
        )
    db.delete(plan)
    db.commit()
    return Message(detail="Plan de estudios eliminado")


@router.post("/plans/{plan_id}/courses", status_code=status.HTTP_201_CREATED)
def add_plan_course(
    plan_id: int,
    data: PlanCourseInput,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    plan = _get_plan_or_404(db, plan_id)
    if plan.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Plan de estudios no encontrado"
        )
    _get_subject_or_404(db, data.subject_id)
    if db.scalar(
        select(StudyPlanCourse).where(
            StudyPlanCourse.plan_id == plan_id,
            StudyPlanCourse.subject_id == data.subject_id,
        )
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "La materia ya está en este plan"
        )
    db.add(
        StudyPlanCourse(
            plan_id=plan_id,
            subject_id=data.subject_id,
            credits=data.credits,
            is_required=data.is_required,
            order_index=data.order_index,
        )
    )
    db.commit()
    db.refresh(plan)
    return _plan_dict(db, plan)


@router.delete("/plans/{plan_id}/courses/{course_id}", response_model=Message)
def remove_plan_course(
    plan_id: int,
    course_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    plan = _get_plan_or_404(db, plan_id)
    if plan.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Plan de estudios no encontrado"
        )
    course = db.get(StudyPlanCourse, course_id)
    if course is None or course.plan_id != plan.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Curso del plan no encontrado")
    db.delete(course)
    db.commit()
    return Message(detail="Curso eliminado del plan")


# ── Aulas (Fase C) ─────────────────────────────────────────────────
@router.get("/classrooms", response_model=list[ClassroomRead])
def list_classrooms(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    return db.scalars(
        select(Classroom)
        .where(Classroom.institution_id == institution.id)
        .order_by(Classroom.name)
    ).all()


@router.post(
    "/classrooms",
    response_model=ClassroomRead,
    status_code=status.HTTP_201_CREATED,
)
def create_classroom(
    data: ClassroomCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    classroom = Classroom(institution_id=institution.id, **data.model_dump())
    db.add(classroom)
    db.commit()
    db.refresh(classroom)
    return classroom


@router.put("/classrooms/{classroom_id}", response_model=ClassroomRead)
def update_classroom(
    classroom_id: int,
    data: ClassroomCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    classroom = _get_classroom_or_404(db, classroom_id)
    if classroom.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Aula no encontrada"
        )
    for field, value in data.model_dump().items():
        setattr(classroom, field, value)
    db.commit()
    db.refresh(classroom)
    return classroom


@router.delete("/classrooms/{classroom_id}", response_model=Message)
def delete_classroom(
    classroom_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    classroom = _get_classroom_or_404(db, classroom_id)
    if classroom.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Aula no encontrada"
        )
    db.delete(classroom)
    db.commit()
    return Message(detail="Aula eliminada")


# ── Salones (Fase C) ───────────────────────────────────────────────
@router.get("/salons", response_model=list[dict])
def list_salons(
    period_id: int | None = None,
    grade_id: int | None = None,
    section_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Salon).where(Salon.institution_id == institution.id)
    if period_id:
        query = query.where(Salon.period_id == period_id)
    if grade_id:
        query = query.where(Salon.grade_id == grade_id)
    if section_id is not None:
        query = query.where(Salon.section_id == section_id)
    return [_salon_dict(db, s) for s in db.scalars(query.order_by(Salon.id)).all()]


@router.post("/salons", status_code=status.HTTP_201_CREATED)
def create_salon(
    data: SalonCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    period = db.get(AcademicPeriod, data.period_id)
    if period is None or period.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Período académico no encontrado")
    grade = _get_grade_or_404(db, data.grade_id)
    if grade.program.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Grado no encontrado")
    if data.section_id is not None and db.get(Section, data.section_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sección no encontrada")
    if data.classroom_id is not None:
        classroom = _get_classroom_or_404(db, data.classroom_id)
        if classroom.institution_id != institution.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Aula no encontrada")
    duplicate = db.scalar(
        select(Salon).where(
            Salon.period_id == data.period_id,
            Salon.grade_id == data.grade_id,
            Salon.section_id == data.section_id,
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Ya existe un salón para ese período, grado y sección",
        )
    salon = Salon(institution_id=institution.id, **data.model_dump())
    db.add(salon)
    db.commit()
    db.refresh(salon)
    return _salon_dict(db, salon)


@router.put("/salons/{salon_id}")
def update_salon(
    salon_id: int,
    data: SalonCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    salon = _get_salon_or_404(db, salon_id)
    if salon.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Salón no encontrado"
        )
    for field, value in data.model_dump().items():
        setattr(salon, field, value)
    db.commit()
    db.refresh(salon)
    return _salon_dict(db, salon)


@router.delete("/salons/{salon_id}", response_model=Message)
def delete_salon(
    salon_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    salon = _get_salon_or_404(db, salon_id)
    if salon.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Salón no encontrado"
        )
    db.delete(salon)
    db.commit()
    return Message(detail="Salón eliminado")
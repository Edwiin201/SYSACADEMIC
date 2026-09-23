"""Rutas HTTP del módulo Académico.

Lectura: cualquier usuario autenticado. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.academics.models import (
    AcademicProgram,
    GradeLevel,
    Section,
    Subject,
)
from app.modules.academics.schemas import (
    AcademicProgramCreate,
    AcademicProgramRead,
    GradeLevelCreate,
    GradeLevelRead,
    Message,
    SectionCreate,
    SectionRead,
    SubjectCreate,
    SubjectRead,
)
from app.modules.auth.models import User
from app.modules.institutions.models import Institution

router = APIRouter(prefix="/academic", tags=["Estructura académica"])

admin_only = require_roles("admin")


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución (módulo Instituciones)",
        )
    return institution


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


# ── Programas (Carrera / Nivel) ────────────────────────────────────
@router.get("/programs", response_model=list[AcademicProgramRead])
def list_programs(
    kind: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(AcademicProgram).order_by(AcademicProgram.id)
    if kind:
        query = query.where(AcademicProgram.kind == kind)
    return db.scalars(query).all()


@router.post(
    "/programs",
    response_model=AcademicProgramRead,
    status_code=status.HTTP_201_CREATED,
)
def create_program(
    data: AcademicProgramCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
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
):
    program = _get_program_or_404(db, program_id)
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
):
    program = _get_program_or_404(db, program_id)
    db.delete(program)
    db.commit()
    return Message(detail="Programa académico eliminado")


# ── Grados (Ciclo/Semestre o Grado escolar) ────────────────────────
@router.get("/grades", response_model=list[GradeLevelRead])
def list_grades(
    program_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(GradeLevel).order_by(GradeLevel.order_index)
    if program_id:
        query = query.where(GradeLevel.program_id == program_id)
    return db.scalars(query).all()


@router.post(
    "/grades",
    response_model=GradeLevelRead,
    status_code=status.HTTP_201_CREATED,
)
def create_grade(
    data: GradeLevelCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    _get_program_or_404(db, data.program_id)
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
):
    grade = _get_grade_or_404(db, grade_id)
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
):
    grade = _get_grade_or_404(db, grade_id)
    db.delete(grade)
    db.commit()
    return Message(detail="Grado eliminado")


# ── Secciones (A, B, C...) ─────────────────────────────────────────
@router.get("/sections", response_model=list[SectionRead])
def list_sections(
    grade_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Section).order_by(Section.id)
    if grade_id:
        query = query.where(Section.grade_id == grade_id)
    return db.scalars(query).all()


@router.post(
    "/sections",
    response_model=SectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_section(
    data: SectionCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    _get_grade_or_404(db, data.grade_id)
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
):
    section = _get_section_or_404(db, section_id)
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
):
    section = _get_section_or_404(db, section_id)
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
):
    query = select(Subject).order_by(Subject.name)
    if program_id:
        query = query.where(Subject.program_id == program_id)
    if grade_id:
        query = query.where(Subject.grade_id == grade_id)
    return db.scalars(query).all()


@router.post(
    "/subjects",
    response_model=SubjectRead,
    status_code=status.HTTP_201_CREATED,
)
def create_subject(
    data: SubjectCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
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
):
    subject = _get_subject_or_404(db, subject_id)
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
):
    subject = _get_subject_or_404(db, subject_id)
    db.delete(subject)
    db.commit()
    return Message(detail="Materia eliminada")
"""Rutas HTTP del módulo Estudiantes y Matrícula.

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.security import hash_password
from app.modules.academics.models import AcademicProgram, GradeLevel, Salon, Section
from app.modules.auth.models import Role, User
from app.modules.auth.seed import codigo_para_usuario
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.people.services import obtener_o_crear_persona
from app.modules.students.models import Enrollment, Student
from app.modules.students.schemas import (
    EnrollmentCreate,
    EnrollmentRead,
    Message,
    StudentCreate,
    StudentRead,
    StudentUpdate,
)

router = APIRouter(prefix="/students", tags=["Estudiantes y matrícula"])

admin_only = require_roles("admin")


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución (módulo Instituciones)",
        )
    return institution


def _get_student_or_404(db: Session, student_id: int) -> Student:
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Estudiante no encontrado")
    return student


def _get_enrollment_or_404(db: Session, enrollment_id: int) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Matrícula no encontrada")
    return enrollment


def _crear_cuenta(
    db: Session,
    username: str,
    password: str,
    full_name: str,
    email: str | None,
    role_legacy: str,
    institution_id: int | None,
) -> int:
    """Crea la cuenta de usuario (rol RBAC derivado) y devuelve su id."""
    existing = db.scalar(select(User).where(User.username == username))
    if existing:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Ya existe un usuario con el identificador '{username}'. "
            "No se creó la cuenta automática.",
        )
    codigo = codigo_para_usuario(role_legacy)
    rol = db.scalar(select(Role).where(Role.code == codigo))
    user = User(
        username=username,
        email=email or f"{username}@sysacademic.edu",
        full_name=full_name,
        hashed_password=hash_password(password),
        role_id=rol.id if rol else None,
        institution_id=institution_id,
    )
    db.add(user)
    db.flush()
    return user.id


# ── Estudiantes ───────────────────────────────────────────────────
@router.get("", response_model=list[StudentRead])
def list_students(
    search: str | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Student).order_by(Student.last_name, Student.first_name)
    if search:
        pattern = f"%{search}%"
        query = query.where(
            or_(
                Student.first_name.ilike(pattern),
                Student.last_name.ilike(pattern),
                Student.document_number.ilike(pattern),
            )
        )
    return db.scalars(query).all()


@router.post(
    "",
    response_model=StudentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_student(
    data: StudentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    institution = _get_institution(db)
    exists = db.scalar(
        select(Student).where(
            Student.document_type == data.document_type,
            Student.document_number == data.document_number,
        )
    )
    if exists:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ya existe un estudiante con ese documento"
        )

    payload = data.model_dump(exclude={"create_account"})
    persona = obtener_o_crear_persona(
        db,
        document_type=data.document_type,
        document_number=data.document_number,
        first_name=data.first_name,
        last_name=data.last_name,
        birth_date=data.birth_date,
        gender=data.gender,
        phone=data.phone,
        email=str(data.email) if data.email else None,
        address=data.address,
    )
    payload["person_id"] = persona.id
    if data.create_account:
        username = f"{data.document_type}.{data.document_number}"
        user_id = _crear_cuenta(
            db=db,
            username=username.lower(),
            password="123456",
            full_name=f"{data.first_name} {data.last_name}".strip(),
            email=str(data.email) if data.email else None,
            role_legacy="estudiante",
            institution_id=institution.id,
        )
        db.get(User, user_id).person_id = persona.id
        payload["user_id"] = user_id

    student = Student(institution_id=institution.id, **payload)
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


# ── Matrículas ────────────────────────────────────────────────────
@router.get("/enrollments/list", response_model=list[EnrollmentRead])
def list_enrollments(
    period_id: int | None = None,
    program_id: int | None = None,
    grade_id: int | None = None,
    student_id: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = select(Enrollment).order_by(Enrollment.enrolled_at.desc())
    if period_id:
        query = query.where(Enrollment.period_id == period_id)
    if program_id:
        query = query.where(Enrollment.program_id == program_id)
    if grade_id:
        query = query.where(Enrollment.grade_id == grade_id)
    if student_id:
        query = query.where(Enrollment.student_id == student_id)
    return db.scalars(query).all()


@router.post(
    "/enrollments",
    response_model=EnrollmentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_enrollment(
    data: EnrollmentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    _get_student_or_404(db, data.student_id)
    checks = (
        (data.period_id, AcademicPeriod),
        (data.program_id, AcademicProgram),
        (data.grade_id, GradeLevel),
        (data.section_id, Section),
        (data.salon_id, Salon),
    )
    for fk, model in checks:
        if fk is not None and db.get(model, fk) is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                f"{model.__name__} no encontrado (id {fk})",
            )

    if data.salon_id is not None:
        salon = db.get(Salon, data.salon_id)
        if salon.period_id != data.period_id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El salón pertenece a otro período académico",
            )
        if salon.grade_id != data.grade_id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El salón pertenece a otro grado",
            )
        if (
            salon.section_id is not None
            and data.section_id is not None
            and salon.section_id != data.section_id
        ):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El salón no corresponde a la sección seleccionada",
            )

    duplicate = db.scalar(
        select(Enrollment).where(
            Enrollment.student_id == data.student_id,
            Enrollment.period_id == data.period_id,
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El estudiante ya está matriculado en este período",
        )

    enrollment = Enrollment(**data.model_dump())
    db.add(enrollment)
    db.commit()
    db.refresh(enrollment)
    return enrollment


@router.put("/enrollments/{enrollment_id}", response_model=EnrollmentRead)
def update_enrollment(
    enrollment_id: int,
    data: EnrollmentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    enrollment = _get_enrollment_or_404(db, enrollment_id)
    for field, value in data.model_dump().items():
        setattr(enrollment, field, value)
    db.commit()
    db.refresh(enrollment)
    return enrollment


@router.delete("/enrollments/{enrollment_id}", response_model=Message)
def delete_enrollment(
    enrollment_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    enrollment = _get_enrollment_or_404(db, enrollment_id)
    db.delete(enrollment)
    db.commit()
    return Message(detail="Matrícula eliminada")


# ── Detalle de estudiante (definidas al final para no chocar con /enrollments) ──
@router.get("/{student_id}", response_model=StudentRead)
def get_student(
    student_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    return _get_student_or_404(db, student_id)


@router.put("/{student_id}", response_model=StudentRead)
def update_student(
    student_id: int,
    data: StudentUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    student = _get_student_or_404(db, student_id)
    for field, value in data.model_dump().items():
        setattr(student, field, value)
    db.commit()
    db.refresh(student)
    return student


@router.delete("/{student_id}", response_model=Message)
def delete_student(
    student_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    student = _get_student_or_404(db, student_id)
    db.delete(student)
    db.commit()
    return Message(detail="Estudiante eliminado")
"""Rutas HTTP del módulo Estudiantes y Matrícula.

Lectura: usuarios autenticados. Escritura: solo administradores.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.access_scope import can_access_student, scoped_student_ids
from app.core.deps import get_current_user, require_roles
from app.core.security import hash_password
from app.core.tenant import get_active_institution
from app.modules.academics.models import (
    AcademicProgram,
    GradeLevel,
    Salon,
    Section,
    StudyPlan,
    StudyPlanCourse,
    Subject,
)
from app.modules.auth.models import Role, User
from app.modules.auth.seed import codigo_para_usuario
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.people.services import obtener_o_crear_persona
from app.modules.students.models import (
    Enrollment,
    EnrollmentCourse,
    SalonWaitlist,
    Student,
)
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
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Student).where(Student.institution_id == institution.id)
    allowed_ids = scoped_student_ids(db, user)
    if allowed_ids is not None:
        if not allowed_ids:
            return []
        query = query.where(Student.id.in_(allowed_ids))
    if search:
        pattern = f"%{search}%"
        query = query.where(
            or_(
                Student.first_name.ilike(pattern),
                Student.last_name.ilike(pattern),
                Student.document_number.ilike(pattern),
            )
        )
    return db.scalars(query.order_by(Student.last_name, Student.first_name)).all()


@router.post(
    "",
    response_model=StudentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_student(
    data: StudentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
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
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = (
        select(Enrollment)
        .join(Student, Enrollment.student_id == Student.id)
        .where(Student.institution_id == institution.id)
    )
    allowed_student_ids = scoped_student_ids(db, user)
    if allowed_student_ids is not None:
        if not allowed_student_ids:
            return []
        query = query.where(Enrollment.student_id.in_(allowed_student_ids))
    if period_id:
        query = query.where(Enrollment.period_id == period_id)
    if program_id:
        query = query.where(Enrollment.program_id == program_id)
    if grade_id:
        query = query.where(Enrollment.grade_id == grade_id)
    if student_id:
        query = query.where(Enrollment.student_id == student_id)
    return db.scalars(query.order_by(Enrollment.enrolled_at.desc())).all()


def _enrollment_dict(db: Session, enrollment: Enrollment) -> dict:
    courses = []
    for ec in db.scalars(
        select(EnrollmentCourse)
        .where(EnrollmentCourse.enrollment_id == enrollment.id)
        .order_by(EnrollmentCourse.id)
    ).all():
        subject = db.get(Subject, ec.subject_id)
        courses.append(
            {
                "id": ec.id,
                "subject_id": ec.subject_id,
                "subject_name": subject.name if subject else f"#{ec.subject_id}",
                "credits": ec.credits,
                "is_required": ec.is_required,
            }
        )
    return {
        "id": enrollment.id,
        "student_id": enrollment.student_id,
        "period_id": enrollment.period_id,
        "program_id": enrollment.program_id,
        "grade_id": enrollment.grade_id,
        "section_id": enrollment.section_id,
        "salon_id": enrollment.salon_id,
        "status": enrollment.status,
        "enrolled_at": enrollment.enrolled_at,
        "courses": courses,
    }


def _salon_ocupacion(db: Session, salon_id: int) -> int:
    """Matrículas activas actuales en el salón (ocupación para el cupo)."""
    return db.scalar(
        select(func.count(Enrollment.id)).where(
            Enrollment.salon_id == salon_id,
            Enrollment.status == "activo",
        )
    ) or 0


def _matricular_con_salon(db: Session, data: EnrollmentCreate) -> dict:
    """Matrícula con salón: la decisión cupo/lista de espera la toma el SP
    `sp_solicitar_matricula` (Fase I), que antes vivía en Python (Fase D).

    Python bloquea el salón (FOR UPDATE) y pre-valida; el procedimiento
    decide atómicamente si hay cupo (creada=TRUE) o encola con posición
    = MAX+1 (creada=FALSE). Con cupo, Python crea la matrícula y puebla
    los cursos obligatorios del plan del programa.
    """
    salon = db.scalar(
        select(Salon).where(Salon.id == data.salon_id).with_for_update()
    )
    if salon is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Salón no encontrado")
    if not salon.is_active:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "El salón no está activo en este período",
        )

    # 409 si el estudiante ya espera en este salón (antes de invocar el SP).
    ya_en_cola = db.scalar(
        select(SalonWaitlist).where(
            SalonWaitlist.salon_id == salon.id,
            SalonWaitlist.student_id == data.student_id,
            SalonWaitlist.status == "esperando",
        )
    )
    if ya_en_cola:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El estudiante ya está en la lista de espera de este salón",
        )

    # Fase I: la decisión cupo / lista de espera la toma `sp_solicitar_matricula`
    # en la BD (cuenta la ocupación y encola con posición = MAX+1, atómicamente).
    row = (
        db.execute(
            text("SELECT * FROM sp_solicitar_matricula(:sid, :student_id)"),
            {"sid": salon.id, "student_id": data.student_id},
        )
        .mappings()
        .one()
    )

    if not row["creada"]:
        # El procedimiento ya insertó la fila en `salon_waitlist`.
        waitlist = db.scalar(
            select(SalonWaitlist)
            .where(
                SalonWaitlist.salon_id == salon.id,
                SalonWaitlist.student_id == data.student_id,
                SalonWaitlist.status == "esperando",
            )
            .order_by(SalonWaitlist.id.desc())
        )
        db.commit()
        db.refresh(waitlist)
        student = db.get(Student, data.student_id)
        nombre = (
            f"{student.last_name}, {student.first_name}"
            if student
            else f"#{data.student_id}"
        )
        ocupacion = _salon_ocupacion(db, salon.id)
        return {
            "created": False,
            "enrollment": None,
            "waitlist": {
                "id": waitlist.id,
                "salon_id": waitlist.salon_id,
                "student_id": waitlist.student_id,
                "position": waitlist.position,
                "status": waitlist.status,
                "requested_at": waitlist.requested_at,
            },
            "message": (
                f"El salón está lleno ({salon.capacity} cupos, {ocupacion} ocupados). "
                f"{nombre} fue agregado a la lista de espera en la posición "
                f"{waitlist.position}."
            ),
        }

    enrollment = Enrollment(**data.model_dump())
    db.add(enrollment)
    db.flush()

    # Puebla los cursos obligatorios del plan activo del programa
    plan = db.scalar(
        select(StudyPlan)
        .where(
            StudyPlan.program_id == data.program_id,
            StudyPlan.is_active.is_(True),
        )
        .order_by(StudyPlan.id)
        .limit(1)
    )
    if plan is None:
        plan = db.scalar(
            select(StudyPlan)
            .where(StudyPlan.program_id == data.program_id)
            .order_by(StudyPlan.id)
            .limit(1)
        )
    if plan is not None:
        for curso in db.scalars(
            select(StudyPlanCourse).where(
                StudyPlanCourse.plan_id == plan.id,
                StudyPlanCourse.is_required.is_(True),
            )
        ).all():
            subject = db.get(Subject, curso.subject_id)
            if subject is None:
                continue
            db.add(
                EnrollmentCourse(
                    enrollment_id=enrollment.id,
                    subject_id=curso.subject_id,
                    is_required=curso.is_required,
                    credits=curso.credits if curso.credits is not None else subject.credits,
                )
            )
    db.commit()
    db.refresh(enrollment)
    return {
        "created": True,
        "enrollment": _enrollment_dict(db, enrollment),
        "waitlist": None,
        "message": "Matrícula creada correctamente con los cursos del plan.",
    }


@router.post("/enrollments", status_code=status.HTTP_201_CREATED)
def create_enrollment(
    data: EnrollmentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    student = _get_student_or_404(db, data.student_id)
    if student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Estudiante no encontrado"
        )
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

    # Multitenant (Fase I): todos los objetos referenciados deben pertenecer
    # a la institución activa.
    if data.period_id is not None:
        period = db.get(AcademicPeriod, data.period_id)
        if period.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Período académico no encontrado"
            )
    if data.program_id is not None:
        program = db.get(AcademicProgram, data.program_id)
        if program.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Programa académico no encontrado"
            )
    if data.grade_id is not None:
        grade = db.get(GradeLevel, data.grade_id)
        if grade.program.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Grado no encontrado"
            )
    if data.section_id is not None:
        section = db.get(Section, data.section_id)
        if section.grade.program.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Sección no encontrada"
            )
    if data.salon_id is not None:
        salon = db.get(Salon, data.salon_id)
        if salon.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Salón no encontrado"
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

    # Fase D: matrícula con salón sigue el flujo con cupo / lista de espera
    if data.salon_id is not None:
        return _matricular_con_salon(db, data)

    # Matrícula sin salón (comportamiento histórico, sin cursos)
    enrollment = Enrollment(**data.model_dump())
    db.add(enrollment)
    db.commit()
    db.refresh(enrollment)
    return {
        "created": True,
        "enrollment": _enrollment_dict(db, enrollment),
        "waitlist": None,
        "message": "Matrícula creada correctamente.",
    }


# ── Lista de espera (Fase D) ──────────────────────────────────────
@router.get("/waitlist", response_model=list[dict])
def list_waitlist(
    salon_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = (
        select(SalonWaitlist)
        .join(Salon, SalonWaitlist.salon_id == Salon.id)
        .where(Salon.institution_id == institution.id)
    )
    if salon_id:
        query = query.where(SalonWaitlist.salon_id == salon_id)
    allowed_student_ids = scoped_student_ids(db, user)
    if allowed_student_ids is not None:
        if not allowed_student_ids:
            return []
        query = query.where(SalonWaitlist.student_id.in_(allowed_student_ids))
    rows = []
    for w in db.scalars(query.order_by(SalonWaitlist.position)).all():
        student = db.get(Student, w.student_id)
        salon = db.get(Salon, w.salon_id)
        grade = db.get(GradeLevel, salon.grade_id) if salon else None
        period = db.get(AcademicPeriod, salon.period_id) if salon else None
        nombre_salon = "—"
        if grade is not None:
            nombre_salon = f"{period.name if period else '?'} · {grade.name}"
        rows.append(
            {
                "id": w.id,
                "salon_id": w.salon_id,
                "salon_name": nombre_salon,
                "student_id": w.student_id,
                "student_name": (
                    f"{student.last_name}, {student.first_name}"
                    if student
                    else f"#{w.student_id}"
                ),
                "position": w.position,
                "status": w.status,
                "requested_at": w.requested_at,
            }
        )
    return rows


@router.delete("/waitlist/{waitlist_id}", response_model=Message)
def withdraw_waitlist(
    waitlist_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    entry = db.get(SalonWaitlist, waitlist_id)
    if entry is None or entry.salon.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Registro de lista de espera no encontrado",
        )
    db.delete(entry)
    db.commit()
    return Message(detail="Solicitud retirada de la lista de espera")


@router.put("/enrollments/{enrollment_id}", response_model=EnrollmentRead)
def update_enrollment(
    enrollment_id: int,
    data: EnrollmentCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    enrollment = _get_enrollment_or_404(db, enrollment_id)
    if enrollment.student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Matrícula no encontrada"
        )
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
    institution: Institution = Depends(get_active_institution),
):
    enrollment = _get_enrollment_or_404(db, enrollment_id)
    if enrollment.student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Matrícula no encontrada"
        )
    db.delete(enrollment)
    db.commit()
    return Message(detail="Matrícula eliminada")


# ── Detalle de estudiante (definidas al final para no chocar con /enrollments) ──
@router.get("/{student_id}", response_model=StudentRead)
def get_student(
    student_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    student = _get_student_or_404(db, student_id)
    if student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Estudiante no encontrado"
        )
    if not can_access_student(db, user, student.id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No puedes consultar este estudiante")
    return student


@router.put("/{student_id}", response_model=StudentRead)
def update_student(
    student_id: int,
    data: StudentUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    student = _get_student_or_404(db, student_id)
    if student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Estudiante no encontrado"
        )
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
    institution: Institution = Depends(get_active_institution),
):
    student = _get_student_or_404(db, student_id)
    if student.institution_id != institution.id:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Estudiante no encontrado"
        )
    db.delete(student)
    db.commit()
    return Message(detail="Estudiante eliminado")

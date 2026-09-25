"""Rutas HTTP del módulo Personas: docentes y apoderados.

Escritura: solo administradores. Lectura: usuarios autenticados.
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.access_scope import can_access_student
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.auth.models import User
from app.modules.institutions.models import Institution
from app.modules.people.models import Guardian, Person, StudentGuardian, Teacher
from app.modules.people.schemas import (
    GuardianCreate,
    GuardianLink,
    GuardianUpdate,
    TeacherCreate,
    TeacherUpdate,
)
from app.modules.people.services import cuenta_para_persona, obtener_o_crear_persona
from app.modules.students.models import Student

router = APIRouter(prefix="/people", tags=["Personas, docentes y apoderados"])

admin_only = require_roles("admin")


@router.get("/my-wards", response_model=list[dict])
def my_wards(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Estudiantes vinculados al apoderado autenticado."""
    guardian = db.scalar(select(Guardian).where(Guardian.user_id == user.id))
    if guardian is None:
        return []
    rows = db.execute(
        select(Student, StudentGuardian)
        .join(StudentGuardian, StudentGuardian.student_id == Student.id)
        .where(StudentGuardian.guardian_id == guardian.id)
        .order_by(Student.last_name, Student.first_name)
    ).all()
    return [
        {
            "id": student.id,
            "first_name": student.first_name,
            "last_name": student.last_name,
            "document_number": student.document_number,
            "relationship": link.relationship,
            "is_primary_contact": link.is_primary_contact,
        }
        for student, link in rows
    ]


def _get_institution(db: Session) -> Institution:
    institution = db.scalar(select(Institution).order_by(Institution.id).limit(1))
    if institution is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Primero debes configurar la institución (módulo Instituciones)",
        )
    return institution


def _user_name(db: Session, user_id: int | None) -> str | None:
    if user_id is None:
        return None
    user = db.get(User, user_id)
    return user.username if user else None


def _teacher_dict(db: Session, teacher: Teacher) -> dict:
    persona = db.get(Person, teacher.person_id)
    return {
        "id": teacher.id,
        "code": teacher.code,
        "specialty": teacher.specialty,
        "hire_date": teacher.hire_date,
        "is_active": teacher.is_active,
        "person_id": teacher.person_id,
        "first_name": persona.first_name,
        "last_name": persona.last_name,
        "document_type": persona.document_type,
        "document_number": persona.document_number,
        "phone": persona.phone,
        "email": persona.email,
        "username": _user_name(db, teacher.user_id),
    }


def _guardian_dict(db: Session, guardian: Guardian) -> dict:
    persona = db.get(Person, guardian.person_id)
    return {
        "id": guardian.id,
        "occupation": guardian.occupation,
        "is_active": guardian.is_active,
        "person_id": guardian.person_id,
        "first_name": persona.first_name,
        "last_name": persona.last_name,
        "document_type": persona.document_type,
        "document_number": persona.document_number,
        "phone": persona.phone,
        "email": persona.email,
        "username": _user_name(db, guardian.user_id),
    }


# ── Docentes ───────────────────────────────────────────────────────
@router.get("/docentes", response_model=list[dict])
def list_docentes(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Teacher).where(Teacher.institution_id == institution.id)
    if user.role_code == "DOCENTE":
        query = query.where(Teacher.user_id == user.id)
    elif user.role_code not in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return []
    teachers = db.scalars(query.order_by(Teacher.id)).all()
    return [_teacher_dict(db, t) for t in teachers]


@router.post("/docentes", status_code=status.HTTP_201_CREATED)
def create_docente(
    data: TeacherCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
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
    code = data.code or f"D{persona.id:03d}"
    if db.scalar(
        select(Teacher).where(
            Teacher.institution_id == institution.id, Teacher.code == code
        )
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Ya existe un docente con el código {code}"
        )
    teacher = Teacher(
        institution_id=institution.id,
        person_id=persona.id,
        code=code,
        specialty=data.specialty,
        hire_date=data.hire_date,
    )
    db.add(teacher)
    db.flush()
    if data.create_account:
        teacher.user_id = cuenta_para_persona(
            db, persona, "docente", institution.id
        )
    db.commit()
    db.refresh(teacher)
    return _teacher_dict(db, teacher)


@router.put("/docentes/{teacher_id}")
def update_docente(
    teacher_id: int,
    data: TeacherUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    teacher = db.get(Teacher, teacher_id)
    if teacher is None or teacher.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Docente no encontrado")
    persona = db.get(Person, teacher.person_id)
    changes = data.model_dump(exclude_unset=True)
    for field in ("code", "specialty", "hire_date", "is_active"):
        if field in changes:
            setattr(teacher, field, changes[field])
    for field in ("phone", "email", "address"):
        if field in changes and persona is not None:
            setattr(persona, field, changes[field])
    db.commit()
    db.refresh(teacher)
    return _teacher_dict(db, teacher)


@router.delete("/docentes/{teacher_id}")
def delete_docente(
    teacher_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    teacher = db.get(Teacher, teacher_id)
    if teacher is None or teacher.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Docente no encontrado")
    db.delete(teacher)
    db.commit()
    return {"detail": "Docente eliminado"}


# ── Apoderados ─────────────────────────────────────────────────────
@router.get("/guardians", response_model=list[dict])
def list_apoderados(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    query = select(Guardian).where(Guardian.institution_id == institution.id)
    if user.role_code == "APODERADO":
        query = query.where(Guardian.user_id == user.id)
    elif user.role_code not in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return []
    guardians = db.scalars(query.order_by(Guardian.id)).all()
    return [_guardian_dict(db, g) for g in guardians]


@router.post("/guardians", status_code=status.HTTP_201_CREATED)
def create_apoderado(
    data: GuardianCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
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
    guardian = Guardian(
        institution_id=institution.id,
        person_id=persona.id,
        occupation=data.occupation,
    )
    db.add(guardian)
    db.flush()
    if data.create_account:
        guardian.user_id = cuenta_para_persona(
            db, persona, "representante", institution.id
        )
    if data.student_id is not None:
        if db.get(Student, data.student_id) is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "El estudiante no existe"
            )
        duplicado = db.scalar(
            select(StudentGuardian).where(
                StudentGuardian.student_id == data.student_id,
                StudentGuardian.guardian_id == guardian.id,
            )
        )
        if duplicado is None:
            db.add(
                StudentGuardian(
                    student_id=data.student_id,
                    guardian_id=guardian.id,
                    relationship=data.relationship,
                    is_primary_contact=data.is_primary_contact,
                    authorized_pickup=data.authorized_pickup,
                )
            )
    db.commit()
    db.refresh(guardian)
    return _guardian_dict(db, guardian)


@router.put("/guardians/{guardian_id}")
def update_apoderado(
    guardian_id: int,
    data: GuardianUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    guardian = db.get(Guardian, guardian_id)
    if guardian is None or guardian.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Apoderado no encontrado")
    persona = db.get(Person, guardian.person_id)
    changes = data.model_dump(exclude_unset=True)
    for field in ("occupation", "is_active"):
        if field in changes:
            setattr(guardian, field, changes[field])
    for field in ("phone", "email", "address"):
        if field in changes and persona is not None:
            setattr(persona, field, changes[field])
    db.commit()
    db.refresh(guardian)
    return _guardian_dict(db, guardian)


@router.delete("/guardians/{guardian_id}")
def delete_apoderado(
    guardian_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
    institution: Institution = Depends(get_active_institution),
):
    guardian = db.get(Guardian, guardian_id)
    if guardian is None or guardian.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Apoderado no encontrado")
    db.delete(guardian)
    db.commit()
    return {"detail": "Apoderado eliminado"}


# ── Vínculos estudiante <-> apoderado ──────────────────────────────
@router.get("/students/{student_id}/guardians", response_model=list[dict])
def list_guardians_of_student(
    student_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if db.get(Student, student_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Estudiante no encontrado")
    if not can_access_student(db, user, student_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No puedes consultar este estudiante")
    rows = db.scalars(
        select(StudentGuardian)
        .where(StudentGuardian.student_id == student_id)
        .order_by(StudentGuardian.guardian_id)
    ).all()
    result = []
    for row in rows:
        guardian = db.get(Guardian, row.guardian_id)
        if guardian is None:
            continue
        info = _guardian_dict(db, guardian)
        info.update(
            {
                "relationship": row.relationship,
                "is_primary_contact": row.is_primary_contact,
                "authorized_pickup": row.authorized_pickup,
            }
        )
        result.append(info)
    return result


@router.get("/my-wards", response_model=list[dict])
def list_my_wards(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Representados (estudiantes vinculados) del apoderado autenticado.

    Devuelve los hijos/representados con su parentesco para las vistas
    personales (Dashboard, Notas y Asistencia en modo apoderado).
    """
    if user.role != "representante":
        return []
    guardian = db.scalar(select(Guardian).where(Guardian.user_id == user.id))
    if guardian is None:
        return []
    rows = db.execute(
        select(Student, StudentGuardian.relationship)
        .join(StudentGuardian, StudentGuardian.student_id == Student.id)
        .where(StudentGuardian.guardian_id == guardian.id)
        .order_by(Student.first_name, Student.last_name)
    ).all()
    return [
        {
            "id": student.id,
            "first_name": student.first_name,
            "last_name": student.last_name,
            "relationship": relationship,
        }
        for student, relationship in rows
    ]


@router.post("/students/{student_id}/guardians", status_code=status.HTTP_201_CREATED)
def link_guardian(
    student_id: int,
    data: GuardianLink,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    if db.get(Student, student_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Estudiante no encontrado")
    if db.get(Guardian, data.guardian_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Apoderado no encontrado")
    existente = db.scalar(
        select(StudentGuardian).where(
            StudentGuardian.student_id == student_id,
            StudentGuardian.guardian_id == data.guardian_id,
        )
    )
    if existente is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "El apoderado ya está vinculado a este estudiante",
        )
    db.add(
        StudentGuardian(
            student_id=student_id,
            guardian_id=data.guardian_id,
            relationship=data.relationship,
            is_primary_contact=data.is_primary_contact,
            authorized_pickup=data.authorized_pickup,
        )
    )
    db.commit()
    return {"detail": "Apoderado vinculado al estudiante"}


@router.delete("/students/{student_id}/guardians/{guardian_id}")
def unlink_guardian(
    student_id: int,
    guardian_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(admin_only),
):
    row = db.scalar(
        select(StudentGuardian).where(
            StudentGuardian.student_id == student_id,
            StudentGuardian.guardian_id == guardian_id,
        )
    )
    if row is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "El vínculo no existe"
        )
    db.delete(row)
    db.commit()
    return {"detail": "Vínculo eliminado"}

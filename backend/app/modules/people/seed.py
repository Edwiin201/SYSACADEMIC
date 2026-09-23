"""Backfill de la Fase B: crear personas, docentes y apoderados desde los
datos actuales (estudiantes, usuarios docentes y representantes legacy).

Idempotente: se puede ejecutar varias veces sin duplicar datos.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.auth.models import User
from app.modules.people.models import Guardian, Person, StudentGuardian, Teacher
from app.modules.students.models import Student


def _nombre_desde_full_name(full_name: str) -> tuple[str, str]:
    partes = (full_name or "").strip().split()
    if len(partes) >= 2:
        return partes[0], " ".join(partes[1:])
    return (partes[0] if partes else "—"), ""


def backfill_personas() -> None:
    db = SessionLocal()
    try:
        # 1) Estudiantes -> personas (y usuarios vinculados)
        for student in db.scalars(select(Student)).all():
            persona = db.scalar(
                select(Person).where(
                    Person.document_type == student.document_type,
                    Person.document_number == student.document_number,
                )
            )
            if persona is None:
                persona = Person(
                    document_type=student.document_type,
                    document_number=student.document_number,
                    first_name=student.first_name,
                    last_name=student.last_name,
                    birth_date=student.birth_date,
                    gender=student.gender,
                    phone=student.phone,
                    email=student.email,
                    address=student.address,
                )
                db.add(persona)
                db.flush()
            if student.person_id is None:
                student.person_id = persona.id
            if student.user_id:
                user = db.get(User, student.user_id)
                if user is not None and user.person_id is None:
                    user.person_id = persona.id

        # 2) Usuarios con rol DOCENTE -> fila en docentes
        for user in db.scalars(select(User)).all():
            if user.role_obj is None or user.role_obj.code != "DOCENTE":
                continue
            if db.scalar(select(Teacher).where(Teacher.user_id == user.id)) is not None:
                continue
            first, last = _nombre_desde_full_name(user.full_name)
            persona = Person(
                document_type="otros",
                document_number=f"AUTO-USER-{user.id}",
                first_name=first,
                last_name=last,
                email=user.email,
            )
            db.add(persona)
            db.flush()
            user.person_id = persona.id
            db.add(
                Teacher(
                    institution_id=user.institution_id,
                    person_id=persona.id,
                    user_id=user.id,
                    code=f"D{user.id:03d}",
                    hire_date=user.created_at.date() if user.created_at else None,
                )
            )

        # 3) Representantes legacy (campos de estudiantes) -> apoderados
        for student in db.scalars(select(Student)).all():
            if not student.representative_name:
                continue
            existe = db.scalar(
                select(StudentGuardian).where(
                    StudentGuardian.student_id == student.id
                )
            )
            if existe is not None:
                continue
            persona = Person(
                document_type="dni",
                document_number=f"REP{student.id:06d}",
                first_name=student.representative_name,
                last_name="",
                phone=student.representative_phone,
                email=student.representative_email,
            )
            db.add(persona)
            db.flush()
            guard = Guardian(
                institution_id=student.institution_id, person_id=persona.id
            )
            db.add(guard)
            db.flush()
            db.add(
                StudentGuardian(
                    student_id=student.id,
                    guardian_id=guard.id,
                    relationship="representante",
                    is_primary_contact=True,
                )
            )

        db.commit()
        print("[OK] Personas, docentes y apoderados vinculados")
    finally:
        db.close()
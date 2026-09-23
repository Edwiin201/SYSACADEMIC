"""Servicios del módulo Personas: creación/reutilización de personas y cuentas."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.modules.auth.models import Role, User
from app.modules.auth.seed import codigo_para_usuario
from app.modules.people.models import Person


def obtener_o_crear_persona(
    db: Session,
    document_type: str,
    document_number: str,
    first_name: str,
    last_name: str,
    birth_date=None,
    gender=None,
    phone=None,
    email=None,
    address=None,
) -> Person:
    """Devuelve la persona existente con ese documento o crea una nueva."""
    persona = db.scalar(
        select(Person).where(
            Person.document_type == document_type,
            Person.document_number == document_number,
        )
    )
    if persona is None:
        persona = Person(
            document_type=document_type,
            document_number=document_number,
            first_name=first_name,
            last_name=last_name,
            birth_date=birth_date,
            gender=gender,
            phone=phone,
            email=email,
            address=address,
        )
        db.add(persona)
        db.flush()
    return persona


def cuenta_para_persona(
    db: Session,
    persona: Person,
    role_legacy: str,
    institution_id: int | None,
    password: str = "123456",
) -> int | None:
    """Crea (o reutiliza) la cuenta de usuario de una persona.

    El nombre de usuario es documento.tipo.numero (igual que estudiantes).
    Si la cuenta ya existe (p. ej. la persona también es estudiante), se
    reutiliza y no se genera otra.
    """
    username = f"{persona.document_type}.{persona.document_number}".lower()
    existing = db.scalar(select(User).where(User.username == username))
    if existing is not None:
        return existing.id
    codigo = codigo_para_usuario(role_legacy)
    rol = db.scalar(select(Role).where(Role.code == codigo))
    user = User(
        username=username,
        email=persona.email or f"{username}@sysacademic.edu",
        full_name=f"{persona.first_name} {persona.last_name}".strip(),
        hashed_password=hash_password(password),
        role_id=rol.id if rol else None,
        institution_id=institution_id,
        person_id=persona.id,
    )
    db.add(user)
    db.flush()
    return user.id
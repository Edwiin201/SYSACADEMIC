"""Rutas del módulo Solicitudes de trámite.

- Catálogo `tipos_solicitud`: solo administradores administran; los estudiantes
  solo ven los tipos activos de su institución.
- Solicitudes: los estudiantes crean y siguen las suyas (y pueden cancelar
  mientras estén pendientes); el administrador aprueba, rechaza, entrega y
  puede registrar solicitudes en nombre de un estudiante.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.tenant import get_active_institution
from app.modules.auth.models import User
from app.modules.institutions.models import AcademicPeriod, Institution
from app.modules.students.models import Enrollment, Student
from app.modules.tramites.models import Solicitud, TipoSolicitud
from app.modules.tramites.schemas import (
    Message,
    SolicitudCreate,
    SolicitudUpdate,
    TipoSolicitudCreate,
    TipoSolicitudRead,
)

router = APIRouter(prefix="/solicitudes", tags=["Solicitudes de trámite"])

_ROLES_ADMIN = ("SUPERADMIN", "ADMIN_INSTITUCION")


def _es_admin(user: User) -> bool:
    return user.role_code in _ROLES_ADMIN


def _estudiante_de_usuario(db: Session, user: User) -> Student | None:
    """Perfil de estudiante vinculado a la cuenta del usuario."""
    return db.scalar(select(Student).where(Student.user_id == user.id))


def _periodo(db: Session, enrollment: Enrollment | None) -> str | None:
    if enrollment is None:
        return None
    periodo = db.get(AcademicPeriod, enrollment.period_id)
    return periodo.name if periodo else None


def _solicitud_dict(db: Session, s: Solicitud) -> dict:
    estudiante = db.get(Student, s.student_id)
    tipo = db.get(TipoSolicitud, s.tipo_id)
    enrollment = db.get(Enrollment, s.enrollment_id) if s.enrollment_id else None
    return {
        "id": s.id,
        "institution_id": s.institution_id,
        "student_id": s.student_id,
        "student_name": (
            f"{estudiante.last_name}, {estudiante.first_name}"
            if estudiante else "—"
        ),
        "student_document": estudiante.document_number if estudiante else None,
        "tipo_id": s.tipo_id,
        "tipo_code": tipo.code if tipo else None,
        "tipo_name": tipo.name if tipo else "—",
        "requires_enrollment": tipo.requires_enrollment if tipo else False,
        "enrollment_id": s.enrollment_id,
        "period_name": _periodo(db, enrollment),
        "estado": s.estado,
        "detalle": s.detalle,
        "respuesta": s.respuesta,
        "solicitado_por_user_id": s.solicitado_por_user_id,
        "resuelto_por_user_id": s.resuelto_por_user_id,
        "fecha_solicitud": s.fecha_solicitud,
        "fecha_resolucion": s.fecha_resolucion,
    }


# ── Catálogo de tipos de trámite ───────────────────────────────────
@router.get("/tipos", response_model=list[TipoSolicitudRead])
def list_tipos(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Tipos de trámite de la institución activa (los roles no admin solo ven activos)."""
    q = select(TipoSolicitud).where(
        TipoSolicitud.institution_id == institution.id
    )
    if not _es_admin(user):
        q = q.where(TipoSolicitud.is_active.is_(True))
    return db.scalars(q.order_by(TipoSolicitud.code)).all()


@router.post(
    "/tipos",
    response_model=TipoSolicitudRead,
    status_code=status.HTTP_201_CREATED,
)
def create_tipo(
    data: TipoSolicitudCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Crea un tipo de trámite en el catálogo de la institución activa."""
    existente = db.scalar(
        select(TipoSolicitud).where(
            TipoSolicitud.institution_id == institution.id,
            TipoSolicitud.code == data.code,
        )
    )
    if existente is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ya existe un tipo de trámite con ese código"
        )
    tipo = TipoSolicitud(institution_id=institution.id, **data.model_dump())
    db.add(tipo)
    db.commit()
    db.refresh(tipo)
    return tipo


@router.put("/tipos/{tipo_id}", response_model=TipoSolicitudRead)
def update_tipo(
    tipo_id: int,
    data: TipoSolicitudCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Actualiza un tipo de trámite del catálogo institucional."""
    tipo = db.get(TipoSolicitud, tipo_id)
    if tipo is None or tipo.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de trámite no encontrado")
    if data.code != tipo.code:
        existente = db.scalar(
            select(TipoSolicitud).where(
                TipoSolicitud.institution_id == institution.id,
                TipoSolicitud.code == data.code,
            )
        )
        if existente is not None:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Ya existe un tipo de trámite con ese código",
            )
    for campo, valor in data.model_dump().items():
        setattr(tipo, campo, valor)
    db.commit()
    db.refresh(tipo)
    return tipo


@router.delete("/tipos/{tipo_id}", response_model=Message)
def delete_tipo(
    tipo_id: int,
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """Elimina un tipo de trámite sin solicitudes asociadas (sino 409)."""
    tipo = db.get(TipoSolicitud, tipo_id)
    if tipo is None or tipo.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tipo de trámite no encontrado")
    db.delete(tipo)
    db.commit()
    return Message(detail="Tipo de trámite eliminado")


# ── Solicitudes ────────────────────────────────────────────────────
@router.get("", response_model=list[dict])
def list_solicitudes(
    estado: str | None = None,
    tipo_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Lista solicitudes. Admin: todas las de la institución. Estudiante: solo las suyas."""
    q = select(Solicitud).where(Solicitud.institution_id == institution.id)
    if not _es_admin(user):
        estudiante = _estudiante_de_usuario(db, user)
        if estudiante is None:
            return []
        q = q.where(Solicitud.student_id == estudiante.id)
    if estado:
        q = q.where(Solicitud.estado == estado)
    if tipo_id:
        q = q.where(Solicitud.tipo_id == tipo_id)
    filas = db.scalars(q.order_by(desc(Solicitud.id))).all()
    return [_solicitud_dict(db, s) for s in filas]


@router.post("", response_model=dict, status_code=status.HTTP_201_CREATED)
def create_solicitud(
    data: SolicitudCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Crea una solicitud. El estudiante la crea para sí mismo; el admin la registra
    por el estudiante indicado en `student_id`."""
    if _es_admin(user):
        if data.student_id is None:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Indica el estudiante para registrar la solicitud",
            )
        estudiante = db.get(Student, data.student_id)
        if estudiante is None or estudiante.institution_id != institution.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, "Estudiante no encontrado"
            )
    else:
        estudiante = _estudiante_de_usuario(db, user)
        if estudiante is None:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Solo los estudiantes pueden solicitar trámites",
            )

    tipo = db.get(TipoSolicitud, data.tipo_id)
    if (
        tipo is None
        or tipo.institution_id != institution.id
        or not tipo.is_active
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Tipo de trámite no válido"
        )

    # Matrícula de la solicitud (opcional). Si el tipo la exige, se toma la
    # matrícula más reciente del estudiante.
    enrollment: Enrollment | None = None
    if data.enrollment_id:
        enrollment = db.get(Enrollment, data.enrollment_id)
        if enrollment is None or enrollment.student_id != estudiante.id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "La matrícula indicada no pertenece al estudiante",
            )
    elif tipo.requires_enrollment:
        enrollment = db.scalars(
            select(Enrollment)
            .where(Enrollment.student_id == estudiante.id)
            .order_by(Enrollment.id.desc())
        ).first()
        if enrollment is None:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "El estudiante no tiene una matrícula para solicitar este trámite",
            )

    solicitud = Solicitud(
        institution_id=institution.id,
        student_id=estudiante.id,
        tipo_id=tipo.id,
        enrollment_id=enrollment.id if enrollment else None,
        estado="PENDIENTE",
        detalle=data.detalle,
        solicitado_por_user_id=user.id,
    )
    db.add(solicitud)
    db.commit()
    db.refresh(solicitud)
    return _solicitud_dict(db, solicitud)


@router.get("/{solicitud_id}", response_model=dict)
def get_solicitud(
    solicitud_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """Detalle de una solicitud (para generar la constancia imprimible)."""
    solicitud = db.get(Solicitud, solicitud_id)
    if solicitud is None or solicitud.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")
    if not _es_admin(user):
        estudiante = _estudiante_de_usuario(db, user)
        if estudiante is None or solicitud.student_id != estudiante.id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No puedes ver esta solicitud"
            )
    return _solicitud_dict(db, solicitud)


@router.post("/{solicitud_id}/cancelar", response_model=dict)
def cancelar_solicitud(
    solicitud_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    institution: Institution = Depends(get_active_institution),
):
    """El estudiante cancela su solicitud pendiente (el admin puede cancelar cualquiera)."""
    solicitud = db.get(Solicitud, solicitud_id)
    if solicitud is None or solicitud.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")
    if not _es_admin(user):
        estudiante = _estudiante_de_usuario(db, user)
        if estudiante is None or solicitud.student_id != estudiante.id:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "No puedes cancelar esta solicitud"
            )
    if solicitud.estado != "PENDIENTE":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Solo se puede cancelar una solicitud pendiente",
        )
    solicitud.estado = "CANCELADA"
    db.commit()
    db.refresh(solicitud)
    return _solicitud_dict(db, solicitud)


@router.put("/{solicitud_id}", response_model=dict)
def update_solicitud(
    solicitud_id: int,
    data: SolicitudUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
    institution: Institution = Depends(get_active_institution),
):
    """El administrador aprueba, rechaza o entrega una solicitud, con respuesta opcional."""
    solicitud = db.get(Solicitud, solicitud_id)
    if solicitud is None or solicitud.institution_id != institution.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Solicitud no encontrada")
    if solicitud.estado in ("ENTREGADA", "CANCELADA") and data.estado == "PENDIENTE":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Una solicitud entregada o cancelada no puede volver a pendiente",
        )
    solicitud.estado = data.estado
    if data.respuesta is not None:
        solicitud.respuesta = data.respuesta
    if data.estado in ("APROBADA", "RECHAZADA", "ENTREGADA"):
        solicitud.fecha_resolucion = datetime.now(timezone.utc)
        solicitud.resuelto_por_user_id = admin.id
    db.commit()
    db.refresh(solicitud)
    return _solicitud_dict(db, solicitud)
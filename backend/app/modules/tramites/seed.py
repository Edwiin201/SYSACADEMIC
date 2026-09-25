"""Semillas del módulo Solicitudes: tipos de trámite por institución.

Idempotente: crea los tipos solo si no existen para esa institución, y no
toca tipos creados o editados manualmente por los administradores.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.institutions.models import Institution
from app.modules.tramites.models import TipoSolicitud

# code, name, requires_enrollment, is_active
TIPOS_UNIVERSIDAD = [
    ("constancia-estudios", "Constancia de estudios", True, True),
    ("constancia-matricula", "Constancia de matrícula", True, True),
    ("certificado-estudios", "Certificado de estudios", True, True),
    ("carnet-universitario", "Carné universitario", True, True),
    ("duplicado-carnet", "Duplicado de carné universitario", True, True),
    ("constancia-egresado", "Constancia de egresado", True, True),
    ("solicitud-bachiller", "Solicitud de grado de bachiller", True, True),
    ("solicitud-titulo", "Solicitud de título profesional", True, True),
    ("transferencia", "Documento de transferencia", True, True),
    ("egreso", "Trámite de egreso", True, True),
    ("retiro-programa", "Retiro del programa", True, True),
    ("convalidacion", "Convalidación de cursos", True, True),
]

TIPOS_COLEGIO = [
    ("constancia-estudios", "Constancia de estudios", True, True),
    ("constancia-matricula", "Constancia de matrícula", True, True),
    ("certificado-estudios", "Certificado de estudios", True, True),
    ("constancia-no-adeudo", "Constancia de no adeudo", True, True),
    ("traslado", "Documento de traslado", True, True),
    ("retiro-colegio", "Retiro del colegio", True, True),
    ("duplicado-boletas", "Duplicado de boletas y certificados", True, True),
]

TIPOS_GENERICO = [
    ("constancia-estudios", "Constancia de estudios", True, True),
    ("constancia-matricula", "Constancia de matrícula", True, True),
    ("certificado-estudios", "Certificado de estudios", True, True),
    ("traslado", "Documento de traslado", True, True),
    ("retiro", "Retiro de la institución", True, True),
]


def _catalogo_para(tipo_institucion: str) -> list[tuple]:
    if tipo_institucion == "universidad":
        return TIPOS_UNIVERSIDAD
    if tipo_institucion == "colegio":
        return TIPOS_COLEGIO
    return TIPOS_GENERICO


def seed_tipos_solicitud() -> None:
    """Crea los catálogos de tipos de trámite por institución si no existen."""
    db = SessionLocal()
    try:
        creados = 0
        for inst in db.scalars(select(Institution)).all():
            for code, name, req_enc, activo in _catalogo_para(inst.type or ""):
                existe = db.scalar(
                    select(TipoSolicitud).where(
                        TipoSolicitud.institution_id == inst.id,
                        TipoSolicitud.code == code,
                    )
                )
                if existe is None:
                    db.add(
                        TipoSolicitud(
                            institution_id=inst.id,
                            code=code,
                            name=name,
                            requires_enrollment=req_enc,
                            is_active=activo,
                        )
                    )
                    creados += 1
        if creados:
            db.commit()
            print(f"[OK] {creados} tipos de solicitud sembrados por institución")
        else:
            print("[OK] Tipos de solicitud ya sembrados (sin cambios)")
    finally:
        db.close()
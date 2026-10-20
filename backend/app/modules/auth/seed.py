"""Semillas del módulo Auth: roles, permisos y matriz RBAC (Fase A).

Los roles, permisos y asignaciones replican la propuesta de base de datos de
la tesis (script SQL). Ademas se mantiene el rol legacy de la app
(admin/docente/estudiante/representante) como espejo hacia el frontend.
"""
from sqlalchemy import select

from app.core.database import SessionLocal
from app.modules.auth.models import Permission, Role, RolePermission, User
from app.modules.institutions.models import Institution

ROLES = [
    ("SUPERADMIN", "Superadministrador",
     "Acceso total al sistema y a todas las instituciones"),
    ("ADMIN_INSTITUCION", "Administrador institucional",
     "Administra la informacion de su institucion"),
    ("DOCENTE", "Docente",
     "Registra notas, asistencia, evaluaciones y horarios"),
    ("ESTUDIANTE", "Estudiante",
     "Consulta sus notas y asistencia"),
    ("APODERADO", "Padre o apoderado",
     "Consulta notas y asistencia de su representado"),
]

PERMISOS = [
    ("instituciones:crear", "INSTITUCIONES", "Crear instituciones"),
    ("instituciones:editar", "INSTITUCIONES", "Editar instituciones"),
    ("instituciones:supervisar", "INSTITUCIONES", "Supervisar instituciones"),
    ("usuarios:gestionar", "USUARIOS", "Gestionar usuarios"),
    ("estudiantes:gestionar", "ACADEMICO", "Gestionar estudiantes"),
    ("apoderados:gestionar", "ACADEMICO", "Gestionar apoderados"),
    ("docentes:gestionar", "ACADEMICO", "Gestionar docentes"),
    ("periodos:gestionar", "ACADEMICO", "Gestionar periodos"),
    ("cursos:gestionar", "ACADEMICO", "Gestionar cursos"),
    ("salones:gestionar", "ACADEMICO", "Gestionar salones"),
    ("matriculas:gestionar", "ACADEMICO", "Gestionar matriculas"),
    ("horarios:gestionar", "ACADEMICO", "Gestionar horarios"),
    ("asistencia:registrar", "ACADEMICO", "Registrar asistencia"),
    ("asistencia:consultar", "ACADEMICO", "Consultar asistencia"),
    ("evaluaciones:gestionar", "ACADEMICO", "Gestionar evaluaciones"),
    ("notas:registrar", "ACADEMICO", "Registrar notas"),
    ("notas:consultar", "ACADEMICO", "Consultar notas"),
    ("finanzas:gestionar", "FINANZAS", "Gestionar cobros y pagos"),
    ("solicitudes:gestionar", "TRAMITES", "Gestionar solicitudes de trámite"),
    ("solicitudes:crear", "TRAMITES", "Solicitar trámites académicos"),
    ("reportes:consultar", "REPORTES", "Consultar reportes"),
]

# Matriz de permisos por rol (codigo de rol -> lista de codigos de permiso)
PERMISOS_POR_ROL = {
    "SUPERADMIN": [p for p, _m, _d in PERMISOS],
    "ADMIN_INSTITUCION": [
        p for p, _m, _d in PERMISOS
        if p not in ("instituciones:crear", "instituciones:supervisar")
    ],
    "DOCENTE": [
        "asistencia:registrar",
        "asistencia:consultar",
        "evaluaciones:gestionar",
        "notas:registrar",
        "notas:consultar",
        "horarios:gestionar",
        "reportes:consultar",
    ],
    "ESTUDIANTE": [
        "asistencia:consultar",
        "notas:consultar",
        "solicitudes:crear",
    ],
    "APODERADO": ["asistencia:consultar", "notas:consultar"],
}

# Rol legacy de la app (users.role) <-> codigo RBAC
ROLE_LEGACY_A_CODIGO = {
    "super_admin": "SUPERADMIN",
    "admin_institucional": "ADMIN_INSTITUCION",
    "admin": "ADMIN_INSTITUCION",
    "docente": "DOCENTE",
    "estudiante": "ESTUDIANTE",
    "apoderado": "APODERADO",
    "representante": "APODERADO",
}
CODIGO_A_ROLE_LEGACY = {v: k for k, v in ROLE_LEGACY_A_CODIGO.items()}


def codigo_para_usuario(legacy_role: str | None) -> str:
    """Traduce el rol legacy de la app a un codigo RBAC."""
    return ROLE_LEGACY_A_CODIGO.get(legacy_role or "", "ESTUDIANTE")


def seed_roles_permisos() -> None:
    """Crea roles, permisos y la matriz RBAC si no existen (idempotente)."""
    db = SessionLocal()
    try:
        for code, name, desc in ROLES:
            if db.scalar(select(Role).where(Role.code == code)) is None:
                db.add(Role(code=code, name=name, description=desc))
        for code, module, desc in PERMISOS:
            if db.scalar(select(Permission).where(Permission.code == code)) is None:
                db.add(Permission(code=code, module=module, description=desc))
        db.flush()

        for rol_code, perm_codes in PERMISOS_POR_ROL.items():
            rol = db.scalar(select(Role).where(Role.code == rol_code))
            if rol is None:
                continue
            for p_code in perm_codes:
                permiso = db.scalar(select(Permission).where(Permission.code == p_code))
                if permiso is None:
                    continue
                existe = db.scalar(
                    select(RolePermission).where(
                        RolePermission.role_id == rol.id,
                        RolePermission.permission_id == permiso.id,
                    )
                )
                if existe is None:
                    db.add(RolePermission(role_id=rol.id, permission_id=permiso.id))
        db.commit()
        print("[OK] Roles, permisos y matriz RBAC sembrados")
    finally:
        db.close()


def backfill_user_rbac() -> None:
    """Asigna rol_id (e institucion_id) a usuarios sin asignar.

    - Los usuarios ya vinculados (Fase A) no se tocan.
    - Los nuevos sin rol se asumen ESTUDIANTE.
    - El SUPERADMIN (admin) queda global: institution_id NULL.
    - Los demas roles se vinculan a la primera institucion del sistema.
    """
    db = SessionLocal()
    try:
        institucion = db.scalar(select(Institution).limit(1))
        estudiante = db.scalar(select(Role).where(Role.code == "ESTUDIANTE"))
        cambios = False
        for user in db.scalars(select(User)).all():
            if user.role_id is None and estudiante is not None:
                user.role_id = estudiante.id
                cambios = True
            if user.institution_id is None and (
                user.role_obj is None or user.role_obj.code != "SUPERADMIN"
            ):
                if institucion is not None:
                    user.institution_id = institucion.id
                    cambios = True
        if cambios:
            db.commit()
        print("[OK] Usuarios vinculados a roles RBAC")
    finally:
        db.close()

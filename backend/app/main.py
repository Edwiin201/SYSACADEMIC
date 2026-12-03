"""Punto de entrada de la API SYSACADEMIC."""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.migrations import run_migrations
from app.core.procedures import install_procedures
from app.core.security import hash_password
from app.modules.auth.models import Role, User
from app.modules.auth.routes import router as auth_router
from app.modules.auth.seed import backfill_user_rbac, seed_roles_permisos
from app.modules.academics.routes import router as academics_router
from app.modules.attendance.routes import router as attendance_router
from app.modules.attendance.seed import backfill_sesiones
from app.modules.grades.routes import router as grades_router
from app.modules.grades.seed import backfill_evaluaciones
from app.modules.payments.routes import router as payments_router
from app.modules.payments.seed import backfill_cuentas
from app.modules.people.routes import router as people_router
from app.modules.people.seed import backfill_personas
from app.modules.schedules.routes import router as schedules_router
from app.modules.schedules.seed import backfill_asignaciones
from app.modules.students.routes import router as students_router
from app.modules.institutions.models import Institution
from app.modules.institutions.routes import router as institutions_router
from app.modules.audit.routes import router as audit_router
from app.modules.graduation.routes import router as graduation_router
from app.modules.tramites.routes import router as tramites_router
from app.modules.tramites.seed import seed_tipos_solicitud
from app.modules.reports.routes import router as reports_router
from app.modules.institutions.seed import ensure_institution_config


def seed_admin() -> None:
    """Crea el administrador inicial si no existe (username: admin).

    El admin se mapea al rol RBAC SUPERADMIN (global, institution_id NULL).
    """
    db = SessionLocal()
    try:
        existing = db.scalar(select(User).where(User.username == "admin"))
        if existing:
            return
        superadmin = db.scalar(select(Role).where(Role.code == "SUPERADMIN"))
        db.add(
            User(
                username="admin",
                email="admin@sysacademic.edu",
                full_name="Administrador del Sistema",
                hashed_password=hash_password("admin123"),
                role_id=superadmin.id if superadmin else None,
                institution_id=None,  # SUPERADMIN global
            )
        )
        db.commit()
        print("[OK] Administrador inicial creado (admin / admin123)")
    finally:
        db.close()


def seed_institution() -> None:
    """Crea una institución de ejemplo si el sistema no tiene ninguna."""
    db = SessionLocal()
    try:
        existing = db.scalar(select(Institution).limit(1))
        if existing:
            return
        db.add(
            Institution(
                name="Mi Institución Educativa",
                type="universidad",
                acronym="MIE",
            )
        )
        db.commit()
        print(
            "[OK] Institución de ejemplo creada. "
            "Configúrala en el módulo Instituciones."
        )
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1) Crea tablas nuevas que falten; 2) migraciones idempotentes (ALTERs)
    Base.metadata.create_all(bind=engine)
    run_migrations()
    # Fase I: procedimientos y triggers (sp_* y fn_* de la propuesta de tesis)
    install_procedures()
    # 3) Semillas RBAC: roles/permisos, vinculacion de usuarios y admin inicial
    seed_roles_permisos()
    backfill_user_rbac()
    # 4) Fase B: personas, docentes y apoderados vinculados desde datos actuales
    backfill_personas()
    # 5) Fase E: asignaciones docentes y asistencia legacy migrada a sesiones
    backfill_asignaciones()
    backfill_sesiones()
    # 6) Fase F: tipos de evaluación, subperíodos y notas legacy migradas
    backfill_evaluaciones()
    # 7) Fase G: cobros legacy migrados a cuentas por cobrar y pagos
    backfill_cuentas()
    # 8) Fase H: configuración institucional (notas/moneda) desde la escala activa
    seed_admin()
    seed_institution()
    ensure_institution_config()
    # 9) Fase H+: tipos de trámite (solicitudes) por institución
    seed_tipos_solicitud()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Sistema de Información Académico adaptable a universidades y colegios.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    """Traduce violaciones de integridad (FK/duplicados) a un 409 legible.

    Borrar un registro con datos relacionados (p. ej. un programa con grados)
    o insertar un valor duplicado llegaría como IntegrityError de SQLAlchemy;
    sin este handler el cliente vería un 500 genérico.
    """
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={
            "detail": (
                "No se puede completar la operación: el registro tiene datos "
                "relacionados o ya existe un valor duplicado."
            )
        },
    )

# ── Registro de módulos (cada uno es independiente) ────────────────
app.include_router(auth_router, prefix="/api")
app.include_router(institutions_router, prefix="/api")
app.include_router(academics_router, prefix="/api")
app.include_router(students_router, prefix="/api")
app.include_router(people_router, prefix="/api")
app.include_router(grades_router, prefix="/api")
app.include_router(attendance_router, prefix="/api")
app.include_router(schedules_router, prefix="/api")
app.include_router(payments_router, prefix="/api")
app.include_router(graduation_router, prefix="/api")
app.include_router(tramites_router, prefix="/api")
app.include_router(reports_router, prefix="/api")
app.include_router(audit_router, prefix="/api")


@app.get("/", include_in_schema=False)
def root():
    return {
        "message": "SYSACADEMIC API",
        "docs": "/docs",
        "version": settings.APP_VERSION,
    }
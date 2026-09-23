"""Punto de entrada de la API SYSACADEMIC."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.modules.auth.models import User
from app.modules.auth.routes import router as auth_router
from app.modules.academics.routes import router as academics_router
from app.modules.attendance.routes import router as attendance_router
from app.modules.grades.routes import router as grades_router
from app.modules.payments.routes import router as payments_router
from app.modules.schedules.routes import router as schedules_router
from app.modules.students.routes import router as students_router
from app.modules.institutions.models import Institution
from app.modules.institutions.routes import router as institutions_router


def seed_admin() -> None:
    """Crea el administrador inicial si no existe (username: admin)."""
    db = SessionLocal()
    try:
        existing = db.scalar(select(User).where(User.username == "admin"))
        if existing:
            return
        db.add(
            User(
                username="admin",
                email="admin@sysacademic.edu",
                full_name="Administrador del Sistema",
                hashed_password=hash_password("admin123"),
                role="admin",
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
    # Crea las tablas que faltan y siembra los datos iniciales
    Base.metadata.create_all(bind=engine)
    seed_admin()
    seed_institution()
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

# ── Registro de módulos (cada uno es independiente) ────────────────
app.include_router(auth_router, prefix="/api")
app.include_router(institutions_router, prefix="/api")
app.include_router(academics_router, prefix="/api")
app.include_router(students_router, prefix="/api")
app.include_router(grades_router, prefix="/api")
app.include_router(attendance_router, prefix="/api")
app.include_router(schedules_router, prefix="/api")
app.include_router(payments_router, prefix="/api")


@app.get("/", include_in_schema=False)
def root():
    return {
        "message": "SYSACADEMIC API",
        "docs": "/docs",
        "version": settings.APP_VERSION,
    }
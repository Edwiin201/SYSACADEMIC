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


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Crea las tablas que faltan y siembra los datos iniciales
    Base.metadata.create_all(bind=engine)
    seed_admin()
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


@app.get("/", include_in_schema=False)
def root():
    return {
        "message": "SYSACADEMIC API",
        "docs": "/docs",
        "version": settings.APP_VERSION,
    }
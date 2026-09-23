"""Configuración central de la aplicación.

Los valores sensibles se leen desde el archivo .env (raíz de /backend).
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
    )

    APP_NAME: str = "SYSACADEMIC API"
    APP_VERSION: str = "0.1.0"

    # Ejemplo: postgresql+psycopg2://usuario:clave@127.0.0.1:5432/sysacademic_db
    DATABASE_URL: str

    # Clave secreta para firmar los tokens JWT (cámbiala en producción)
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 día

    # Orígenes permitidos para el frontend (React en Vite)
    CORS_ORIGINS: list[str] = ["http://localhost:5173"]


settings = Settings()
"""Migraciones idempotentes ejecutadas en cada arranque.

`Base.metadata.create_all` crea tablas que faltan pero NUNCA altera tablas
existentes. Este módulo cubre esos cambios con sentencias seguras:

- `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`
- Constraints FK creados con verificación previa en `pg_constraint`
  (PostgreSQL no soporta `IF NOT EXISTS` en constraints).

Cada sentencia puede ejecutarse N veces sin efecto.
"""
from sqlalchemy import text

from app.core.database import engine

# Columnas nuevas previstas por fase (ADD COLUMN IF NOT EXISTS)
ALTER_COLUMNS = [
    # Fase A - RBAC: el usuario pasa a pertenecer a una institución y un rol
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS institution_id BIGINT",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS role_id BIGINT",
    # Fase B - Personas: vínculo usuario/estudiante con la tabla persons
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS person_id BIGINT",
    "ALTER TABLE students ADD COLUMN IF NOT EXISTS person_id BIGINT",
    # Fase C - Malla curricular: la matrícula puede apuntar a un salón
    "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS salon_id BIGINT",
    # Fase E - Horarios: la clase cuelga de una asignación docente
    "ALTER TABLE schedules ADD COLUMN IF NOT EXISTS assignment_id BIGINT",
    # Fase B - el rol legacy se elimina (ahora deriva del rol RBAC)
    "ALTER TABLE users DROP COLUMN IF EXISTS role",
    # Fase I - limpieza: la columna legacy `teacher_user_id` del horario se
    # elimina; el docente canónico vive en la asignación (teacher_assignments)
    "ALTER TABLE schedules DROP COLUMN IF EXISTS teacher_user_id",
]

# Tablas legacy eliminadas en la Fase I (drop idempotente)
DROP_TABLES = [
    # Tabla `grades` (histórico de Fase E): desde la Fase F las notas viven
    # en `notas` por (evaluación, matrícula). El backfill ya migró sus datos.
    "DROP TABLE IF EXISTS grades",
]

# Constraints FK a verificar antes de crear (conname -> sentencia)
ALTER_FKS = [
    (
        "fk_users_institution_id",
        "ALTER TABLE users ADD CONSTRAINT fk_users_institution_id "
        "FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT",
    ),
    (
        "fk_users_role_id",
        "ALTER TABLE users ADD CONSTRAINT fk_users_role_id "
        "FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT",
    ),
    (
        "fk_users_person_id",
        "ALTER TABLE users ADD CONSTRAINT fk_users_person_id "
        "FOREIGN KEY (person_id) REFERENCES persons(id) ON DELETE RESTRICT",
    ),
    (
        "fk_students_person_id",
        "ALTER TABLE students ADD CONSTRAINT fk_students_person_id "
        "FOREIGN KEY (person_id) REFERENCES persons(id) ON DELETE RESTRICT",
    ),
    (
        "fk_enrollments_salon_id",
        "ALTER TABLE enrollments ADD CONSTRAINT fk_enrollments_salon_id "
        "FOREIGN KEY (salon_id) REFERENCES salons(id) ON DELETE RESTRICT",
    ),
    (
        "fk_schedules_assignment_id",
        "ALTER TABLE schedules ADD CONSTRAINT fk_schedules_assignment_id "
        "FOREIGN KEY (assignment_id) REFERENCES teacher_assignments(id) "
        "ON DELETE SET NULL",
    ),
]


def _fk_exists(conn, table: str, column: str) -> bool:
    """True si la columna ya tiene una constraint FK en la tabla."""
    row = conn.execute(
        text(
            """
            SELECT 1
            FROM pg_constraint c
            WHERE c.conrelid = to_regclass(:table)
              AND c.contype = 'f'
              AND EXISTS (
                  SELECT 1 FROM unnest(c.conkey) AS k
                  WHERE k = (SELECT attnum FROM pg_attribute
                             WHERE attrelid = to_regclass(:table)
                               AND attname = :column)
              )
            """
        ),
        {"table": table, "column": column},
    ).scalar()
    return row is not None


def run_migrations() -> None:
    with engine.begin() as conn:
        for statement in ALTER_COLUMNS:
            conn.execute(text(statement))
        for statement in DROP_TABLES:
            conn.execute(text(statement))
        for conname, statement in ALTER_FKS:
            table, column = conname.removeprefix("fk_").split("_", 1)
            if not _fk_exists(conn, table, column):
                conn.execute(text(statement))
    print("[OK] Migraciones idempotentes aplicadas")
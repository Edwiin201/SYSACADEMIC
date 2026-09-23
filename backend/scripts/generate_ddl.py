"""Generador de entregables de la Fase I (desde los modelos).

Ejecutar desde `backend/`:
    python -m scripts.generate_ddl

Genera:
- `docs/ddl_final.sql`      : script DDL completo (CREATE TABLE de todos los
                              modelos + procedimientos/triggers de la Fase I),
                              equivalente al SQL de la tesis.
- `docs/diagrama_er.md`     : diagrama ER en sintaxis Mermaid (`erDiagram`)
                              de la versión final del esquema.
"""
import importlib
import pkgutil
from pathlib import Path

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

import app.modules as _modulos

_DOCS = Path(__file__).resolve().parents[2] / "docs"
_DIALECT = postgresql.dialect()


def _importar_modelos() -> None:
    """Importa todos los submódulos `models` bajo app.modules para poblar el metadata."""
    for info in pkgutil.iter_modules(_modulos.__path__, prefix="app.modules."):
        try:
            importlib.import_module(f"{info.name}.models")
        except ModuleNotFoundError:
            continue


def generar_ddl() -> str:
    from app.core.database import Base
    from app.core.procedures import PROCEDURES

    lineas = [
        "-- ============================================================================",
        "-- SYSACADEMIC - SCRIPT DDL FINAL (generado desde los modelos, Fase I)",
        "-- Equivalente al SQL de la propuesta de tesis (docs/modelo_bd_propuesto.sql).",
        "-- Los nombres de tabla/columna son los reales de la aplicacion; la propuesta",
        "-- usa la traduccion al espanol (matricula/enrollments, etc.).",
        "-- ============================================================================",
        "BEGIN;",
        "",
    ]
    for tabla in Base.metadata.sorted_tables:
        ddl = str(CreateTable(tabla).compile(dialect=_DIALECT)).strip()
        lineas.append(ddl.rstrip(";") + ";")
        lineas.append("")

    lineas.append("COMMIT;")
    lineas.append("")
    lineas.append("-- ============================================================================")
    lineas.append("-- PROCEDIMIENTOS Y TRIGGERS (Fase I) - equivalencias del SQL de la tesis")
    lineas.append("-- sp_solicitar_matricula, sp_registrar_asistencia,")
    lineas.append("-- fn_validar_asistencia_estudiante + trigger, fn_aplicar_pago_cuenta,")
    lineas.append("-- sp_registrar_pago y sp_cerrar_subperiodo.")
    lineas.append("-- ============================================================================")
    lineas.append("")
    for sp in PROCEDURES:
        lineas.append(sp.strip())
        lineas.append("")
    return "\n".join(lineas)


def _tipo(col) -> str:
    raw = str(col.type).upper()
    # normaliza los tipos a algo legible en el diagrama
    return raw


def generar_mermaid() -> str:
    from app.core.database import Base

    lineas = [
        "# SYSACADEMIC - Diagrama ER de la version final (generado, Fase I)",
        "",
        "```mermaid",
        "erDiagram",
    ]
    # Orden estable por nombre para un diagrama reproducible
    for tabla in sorted(Base.metadata.sorted_tables, key=lambda t: t.name):
        lineas.append(f"    {tabla.name} {{")
        for col in tabla.columns:
            etiqueta = ""
            if col.primary_key:
                etiqueta += " PK"
            if col.foreign_keys:
                etiqueta += " FK"
            lineas.append(f"        {col.type.__visit_name__.upper()} {col.name}{etiqueta}")
        lineas.append("    }")

    # Relaciones por FK
    for tabla in Base.metadata.sorted_tables:
        for fk in tabla.foreign_key_constraints:
            for elem in fk.elements:
                # cardinalidad aproximada: muchos a uno (tabla -> padre)
                padre = elem.column.table.name
                fila = f"    {tabla.name} ||--o{{ {padre} : \"fk\""
                if fila not in lineas:
                    lineas.append(fila)
    lineas.append("```")
    lineas.append("")
    return "\n".join(lineas)


if __name__ == "__main__":
    _importar_modelos()
    ddl = _DOCS / "ddl_final.sql"
    ddl.write_text(generar_ddl(), encoding="utf-8")
    er = _DOCS / "diagrama_er.md"
    er.write_text(generar_mermaid(), encoding="utf-8")
    print(f"[OK] DDL generado  : {ddl}")
    print(f"[OK] Diagrama ER   : {er}")
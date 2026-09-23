"""Parchado idempotente de aislamiento tenant en modules restantes (Fase I, cierre).

Aplica get_active_institution + filtro institution_id solo donde el bloque exacto
existe; no toca nada más. Se ejecuta una vez desde _finalize_phase1.ps1 (no queda
en import del arranque).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # backend/app/modules


def patch(path_rel: str, repls: list[tuple[str, str]]) -> None:
    p = ROOT / path_rel
    src = p.read_text(encoding="utf-8")
    n = 0
    for old, new in repls:
        if old in src:
            src = src.replace(old, new, 1)
            n += 1
        else:
            print(f"  [skip] {path_rel}: no encontrado bloque -> {old[:48]!r}")
    p.write_text(src, encoding="utf-8")
    print(f"  [patch] {path_rel}: {n}/{len(repls)} reemplazos")


def main() -> None:
    print("== Cierre Fase I: aislamiento tenant en modules restantes ==")

    # ── attendance ────────────────────────────────────────────────────
    patch(
        "attendance/routes.py",
        [
            (
                "from app.modules.institutions.models import Institution\n"
                "from app.modules.attendance.models import (\n",
                "from app.modules.institutions.models import Institution\n"
                "from app.core.tenant import get_active_institution\n"
                "from app.modules.attendance.models import (\n",
            ),
            # list_attendance: filtrar por institución activa
            (
                "def list_attendance(\n"
                "    date_filter: date | None = None,\n"
                "    period_id: int | None = None,\n"
                "    grade_id: int | None = None,\n"
                "    enrollment_id: int | None = None,\n"
                "    db: Session = Depends(get_db),\n"
                "    _user: User = Depends(get_current_user),\n"
                "):\n"
                '    """Consulta de asistencias. Por fecha y/o filtros académicos."""\n'
                "    query = select(StudentAttendance, ClassSession).join(\n",
                "def list_attendance(\n"
                "    date_filter: date | None = None,\n"
                "    period_id: int | None = None,\n"
                "    grade_id: int | None = None,\n"
                "    enrollment_id: int | None = None,\n"
                "    db: Session = Depends(get_db),\n"
                "    _user: User = Depends(get_current_user),\n"
                "    institution: Institution = Depends(get_active_institution),\n"
                "):\n"
                '    """Consulta de asistencias. Por fecha y/o filtros académicos."""\n'
                "    query = select(StudentAttendance, ClassSession).join(\n",
            ),
        ],
    )

    # ── graduation ────────────────────────────────────────────────────
    patch(
        "graduation/routes.py",
        [
            (
                "from app.modules.institutions.models import Institution\n",
                "from app.modules.institutions.models import Institution\n"
                "from app.core.tenant import get_active_institution\n",
            ),
        ],
    )

    print("== fin patch restantes ==")


if __name__ == "__main__":
    main()

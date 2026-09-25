"""Generador de `DATOS_DEMO.md`: vuelca TODOS los datos demo de la BD.

Uso (desde backend/):
    .\\.venv\\Scripts\\python.exe generar_datos_demo_md.py

Salida:  DATOS_DEMO.md en la raíz del proyecto (sobreescribe si existe).
Incluye instituciones, usuarios con contraseñas demo, períodos, programas,
grados, materias, salones, personas, docentes, apoderados, estudiantes,
matrículas, horarios, sesiones, asistencia, evaluaciones, notas con
promedio, pagos, cuentas por cobrar y la matriz RBAC.
"""
from __future__ import annotations

import os
import sys
from datetime import date
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
os.chdir(BACKEND_DIR)
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import text  # noqa: E402

from app.core.database import engine  # noqa: E402

OUT = BACKEND_DIR.parent / "DATOS_DEMO.md"
HOY = date.today().isoformat()

# Contraseñas demo conocidas (data de prueba). Para usuarios manuales sin
# registro previo se muestra "—" y debe consultarse/restablecerse en la BD.
PWD_EXPLICITAS = {
    "admin": "admin123",
    "admin.uni": "admin123",
    "admin.colegio": "admin123",
    "prof.juan": "123456",
    "prof.carla": "123456",
    "prof.rosa": "123456",
}


def pwd_de(username: str) -> str:
    if username in PWD_EXPLICITAS:
        return PWD_EXPLICITAS[username]
    if username.startswith("dni."):
        return "123456"
    return "—"


def q(sql: str) -> list:
    with engine.connect() as c:
        return c.execute(text(sql)).all()


def esc(v) -> str:
    if v is None:
        return "—"
    s = str(v)
    return s.replace("|", "\\|").replace("\n", " ")


def section_sql(md, titulo, sql, headers, fila_fn) -> None:
    md.append(f"\n### {titulo}\n")
    rows = q(sql)
    md.append("| " + " | ".join(headers) + " |")
    md.append("|" + "---|" * len(headers))
    nulas = 0
    for r in rows:
        md.append("| " + " | ".join(esc(x) for x in fila_fn(r)) + " |")
    md.append(f"\n*Total: {len(rows)} registros.*\n")


def main() -> None:
    md: list[str] = []
    md.append("# SYSACADEMIC — Datos demo (respaldo en Markdown)\n")
    md.append(f"_Generado el {HOY} desde la base de datos local `sysacademic_db`. "
              "Documento de respaldo de **datos de prueba**; no contiene contraseñas "
              "hasheadas, solo las credenciales demo en texto plano._\n")

    # ───────────────────────── 1. CREDENCIALES ─────────────────────────
    md.append("\n## 1. Credenciales de acceso (perfiles demo)\n")
    users = q("SELECT u.id, u.username, u.full_name, u.role_id, r.code, u.institution_id, i.name, i.type "
              "FROM users u LEFT JOIN roles r ON r.id = u.role_id "
              "LEFT JOIN institutions i ON i.id = u.institution_id ORDER BY u.id")
    md.append("| Usuario | Contraseña | Nombre | Rol (RBAC) | Institución |")
    md.append("|---|---|---|---|---|")
    for uid, username, full, rid, rcode, iid, iname, itype in users:
        inst = f"{iname} ({itype})" if iname else "Global — todas"
        md.append(f"| `{username}` | `{pwd_de(username)}` | {esc(full)} | {esc(rcode)} | {esc(inst)} |")
    md.append("\n*Los demás usuarios (`dni.DEMOxxx`) creados por `seed_demo.py` no tienen cuenta ingresable "
              "(solo ficha). La convención de contraseña para cuentas demo es `123456` (personas) y "
              "`admin123` (admin).*\n")

    # ───────────────────────── 2. INSTITUCIONES ─────────────────────────
    md.append("\n## 2. Instituciones y configuración\n")
    md.append("| ID | Nombre | Tipo | Acrónimo | Dirección | Teléfono | Correo |")
    md.append("|---|---|---|---|---|---|---|")
    for r in q("SELECT id, name, type, acronym, address, phone, email FROM institutions ORDER BY id"):
        md.append("| " + " | ".join(esc(x) for x in r) + " |")
    md.append("\n")
    md.append("| Institución | nota_min | nota_max | nota_aprobatoria | tipo_periodo | moneda |")
    md.append("|---|---|---|---|---|---|")
    for r in q("SELECT i.name, c.nota_min, c.nota_max, c.nota_aprobatoria, c.tipo_periodo, c.moneda "
               "FROM configuracion_institucion c JOIN institutions i ON i.id=c.institution_id "
               "ORDER BY i.id"):
        md.append("| " + " | ".join(esc(x) for x in r) + " |")
    md.append("\n| Institución | Escala | max | aprobatorio |")
    md.append("|---|---|---|---|")
    for r in q("SELECT i.name, g.name, g.max_value, g.min_pass_value "
               "FROM grading_scales g JOIN institutions i ON i.id=g.institution_id ORDER BY i.id"):
        md.append("| " + " | ".join(esc(x) for x in r) + " |")

    # ───────────────────────── 3. ACADÉMICO ─────────────────────────
    section_sql(md, "Períodos académicos",
        "SELECT p.id, i.name, p.name, p.period_type, p.start_date, p.end_date, p.is_active "
        "FROM academic_periods p JOIN institutions i ON i.id=p.institution_id ORDER BY p.id",
        ["ID", "Institución", "Período", "Tipo", "Inicio", "Fin", "Activo"],
        lambda r: r)
    section_sql(md, "Programas académicos",
        "SELECT p.id, i.name, p.name, p.kind, p.code, p.is_active "
        "FROM academic_programs p JOIN institutions i ON i.id=p.institution_id ORDER BY p.id",
        ["ID", "Institución", "Programa", "Tipo", "Código", "Activo"],
        lambda r: r)
    section_sql(md, "Grados",
        "SELECT g.id, p.name AS programa, g.name, g.order_index "
        "FROM grade_levels g JOIN academic_programs p ON p.id=g.program_id ORDER BY g.id",
        ["ID", "Programa", "Grado", "Orden"],
        lambda r: r)
    section_sql(md, "Materias",
        "SELECT s.id, i.name, s.code, s.name, s.credits, s.weekly_hours "
        "FROM subjects s JOIN institutions i ON i.id=s.institution_id ORDER BY s.id",
        ["ID", "Institución", "Código", "Materia", "Créditos", "Horas"],
        lambda r: r)
    section_sql(md, "Aulas",
        "SELECT c.id, i.name, c.name, c.capacity "
        "FROM classrooms c JOIN institutions i ON i.id=c.institution_id ORDER BY c.id",
        ["ID", "Institución", "Aula", "Capacidad"],
        lambda r: r)
    section_sql(md, "Salones (período / grado)",
        "SELECT s.id, i.name, p.name AS periodo, gr.name AS grado, s.shift, s.capacity, c.name AS aula "
        "FROM salons s JOIN institutions i ON i.id=s.institution_id "
        "LEFT JOIN academic_periods p ON p.id=s.period_id "
        "LEFT JOIN grade_levels gr ON gr.id=s.grade_id "
        "LEFT JOIN classrooms c ON c.id=s.classroom_id ORDER BY s.id",
        ["ID", "Institución", "Período", "Grado", "Turno", "Cupo", "Aula"],
        lambda r: r)
    section_sql(md, "Planes de estudio",
        "SELECT sp.id, i.name, p.name AS programa, sp.name, sp.description "
        "FROM study_plans sp JOIN institutions i ON i.id=sp.institution_id "
        "JOIN academic_programs p ON p.id=sp.program_id ORDER BY sp.id",
        ["ID", "Institución", "Programa", "Plan", "Descripción"],
        lambda r: r)
    section_sql(md, "Cursos del plan",
        "SELECT spc.id, sp.name AS plan, sub.name AS materia, spc.order_index, spc.is_required "
        "FROM study_plan_courses spc JOIN study_plans sp ON sp.id=spc.plan_id "
        "JOIN subjects sub ON sub.id=spc.subject_id ORDER BY spc.id",
        ["ID", "Plan", "Materia", "Orden", "Obligatorio"],
        lambda r: r)

    # ───────────────────────── 4. PERSONAS Y ROLES ─────────────────────────
    section_sql(md, "Personas",
        "SELECT p.id, p.document_type, p.document_number, p.first_name, p.last_name, "
        "p.gender, p.phone, p.email FROM persons p ORDER BY p.id",
        ["ID", "Doc.", "N° doc.", "Nombre", "Apellidos", "Género", "Teléfono", "Correo"],
        lambda r: r)
    section_sql(md, "Docentes",
        "SELECT t.id, i.name, p.first_name, p.last_name, t.code, t.specialty, u.username "
        "FROM teachers t JOIN institutions i ON i.id=t.institution_id "
        "LEFT JOIN persons p ON p.id=t.person_id LEFT JOIN users u ON u.id=t.user_id ORDER BY t.id",
        ["ID", "Institución", "Nombre", "Apellidos", "Código", "Especialidad", "Usuario"],
        lambda r: r)
    section_sql(md, "Apoderados",
        "SELECT g.id, i.name, p.first_name, p.last_name, g.occupation, u.username "
        "FROM guardians g JOIN institutions i ON i.id=g.institution_id "
        "LEFT JOIN persons p ON p.id=g.person_id LEFT JOIN users u ON u.id=g.user_id ORDER BY g.id",
        ["ID", "Institución", "Nombre", "Apellidos", "Ocupación", "Usuario"],
        lambda r: r)
    section_sql(md, "Vínculos estudiante-apoderado",
        "SELECT sg.student_id, st.first_name, st.last_name, sg.guardian_id, "
        "p.first_name AS ap_nombre, p.last_name AS ap_apellido, sg.relationship, sg.is_primary_contact "
        "FROM student_guardians sg "
        "JOIN students st ON st.id=sg.student_id "
        "JOIN guardians g ON g.id=sg.guardian_id JOIN persons p ON p.id=g.person_id "
        "ORDER BY sg.student_id",
        ["Est. ID", "Estudiante", "Ap. ID", "Apoderado", "Parentesco", "Contacto ppal"],
        lambda r: r)

    # ───────────────────────── 5. ESTUDIANTES Y MATRÍCULAS ─────────────────────────
    section_sql(md, "Estudiantes",
        "SELECT s.id, i.name, s.document_number, s.first_name, s.last_name, s.birth_date, "
        "s.email, u.username, s.is_active "
        "FROM students s JOIN institutions i ON i.id=s.institution_id "
        "LEFT JOIN users u ON u.id=s.user_id ORDER BY s.id",
        ["ID", "Institución", "DNI", "Nombre", "Apellidos", "Nacimiento", "Correo", "Usuario", "Activo"],
        lambda r: r)
    section_sql(md, "Matrículas",
        "SELECT e.id, st.first_name, st.last_name, p.name AS periodo, pr.name AS programa, "
        "gr.name AS grado, c.name AS salon, e.status "
        "FROM enrollments e JOIN students st ON st.id=e.student_id "
        "JOIN academic_periods p ON p.id=e.period_id "
        "JOIN academic_programs pr ON pr.id=e.program_id "
        "LEFT JOIN grade_levels gr ON gr.id=e.grade_id "
        "LEFT JOIN salons sa ON sa.id=e.salon_id "
        "LEFT JOIN classrooms c ON c.id=sa.classroom_id ORDER BY e.id",
        ["ID", "Estudiante", "Período", "Programa", "Grado", "Salón", "Estado"],
        lambda r: r)
    section_sql(md, "Cursos de matrícula",
        "SELECT ec.id, st.first_name, st.last_name, sub.name AS materia, ec.is_required "
        "FROM enrollment_courses ec JOIN enrollments e ON e.id=ec.enrollment_id "
        "JOIN students st ON st.id=e.student_id JOIN subjects sub ON sub.id=ec.subject_id "
        "ORDER BY ec.id",
        ["ID", "Estudiante", "Materia", "Obligatorio"],
        lambda r: r)

    # ───────────────────────── 6. HORARIOS, SESIONES, ASISTENCIA ─────────────────────────
    section_sql(md, "Asignaciones docentes",
        "SELECT ta.id, i.name, t2.first_name, t2.last_name, sub.name AS materia, gr.name AS grado, "
        "c.name AS salon "
        "FROM teacher_assignments ta JOIN institutions i ON i.id=ta.institution_id "
        "JOIN teachers t ON t.id=ta.teacher_id "
        "LEFT JOIN persons t2 ON t2.id=t.person_id "
        "JOIN subjects sub ON sub.id=ta.subject_id "
        "LEFT JOIN grade_levels gr ON gr.id=ta.grade_id "
        "LEFT JOIN salons sa ON sa.id=ta.salon_id "
        "LEFT JOIN classrooms c ON c.id=sa.classroom_id ORDER BY ta.id",
        ["ID", "Institución", "Docente", "Materia", "Grado", "Salón"],
        lambda r: r)
    section_sql(md, "Horarios",
        "SELECT h.id, i.name, sub.name AS materia, gr.name AS grado, c.name AS salon, "
        "h.day_of_week, h.start_time, h.end_time, h.classroom "
        "FROM schedules h JOIN institutions i ON i.id=h.institution_id "
        "JOIN subjects sub ON sub.id=h.subject_id "
        "LEFT JOIN grade_levels gr ON gr.id=h.grade_id "
        "LEFT JOIN teacher_assignments ta ON ta.id=h.assignment_id "
        "LEFT JOIN salons sv ON sv.id=ta.salon_id "
        "LEFT JOIN classrooms c ON c.id=sv.classroom_id ORDER BY h.id",
        ["ID", "Institución", "Materia", "Grado", "Salón", "Día", "Inicio", "Fin", "Aula"],
        lambda r: r)
    md.append("\n### Sesiones de clase\n")
    ses = q("SELECT cs.id, sub.name AS materia, c.name AS salon, cs.session_date, cs.start_time, cs.status "
            "FROM class_sessions cs "
            "JOIN subjects sub ON sub.id=(SELECT subject_id FROM teacher_assignments ta WHERE ta.id=cs.assignment_id) "
            "LEFT JOIN salons sv ON sv.id=cs.salon_id "
            "LEFT JOIN classrooms c ON c.id=sv.classroom_id ORDER BY cs.session_date, cs.id")
    md.append("| ID | Materia | Salón | Fecha | Hora | Estado |")
    md.append("|---|---|---|---|---|---|")
    for r in ses:
        md.append("| " + " | ".join(esc(x) for x in r) + " |")
    md.append(f"\n*Total: {len(ses)} sesiones.*\n")
    md.append("\n### Asistencia por estudiante\n")
    asis = q("SELECT st.first_name, st.last_name, "
             "COUNT(*) AS total, "
             "COUNT(*) FILTER (WHERE sa.status='presente') AS presentes, "
             "COUNT(*) FILTER (WHERE sa.status='tardanza') AS tardanzas, "
             "COUNT(*) FILTER (WHERE sa.status='ausente') AS ausentes, "
             "COUNT(*) FILTER (WHERE sa.status='justificado') AS justificados "
             "FROM student_attendance sa JOIN enrollments e ON e.id=sa.enrollment_id "
             "JOIN students st ON st.id=e.student_id GROUP BY st.id ORDER BY st.id")
    md.append("| Estudiante | Total | Presentes | Tardanzas | Ausentes | Justificados |")
    md.append("|---|---|---|---|---|---|")
    for r in asis:
        md.append("| " + " | ".join(esc(x) for x in r) + " |")

    # ───────────────────────── 7. EVALUACIONES Y NOTAS ─────────────────────────
    section_sql(md, "Subperíodos",
        "SELECT sp.id, p.name AS periodo, sp.name, sp.position, sp.is_active, sp.is_closed "
        "FROM subperiods sp JOIN academic_periods p ON p.id=sp.period_id ORDER BY sp.id",
        ["ID", "Período", "Subperíodo", "Pos", "Activo", "Cerrado"],
        lambda r: r)
    section_sql(md, "Tipos de evaluación",
        "SELECT t.id, i.name, t.code, t.name, t.weight "
        "FROM evaluation_types t JOIN institutions i ON i.id=t.institution_id ORDER BY t.id",
        ["ID", "Institución", "Código", "Tipo", "Peso"],
        lambda r: r)
    section_sql(md, "Evaluaciones",
        "SELECT ev.id, sp.name AS periodo, sub.name AS materia, c.name AS salon, "
        "t.code AS tipo, ev.name "
        "FROM evaluations ev JOIN academic_periods sp ON sp.id=ev.period_id "
        "JOIN subjects sub ON sub.id=ev.subject_id "
        "LEFT JOIN salons sv ON sv.id=ev.salon_id "
        "LEFT JOIN classrooms c ON c.id=sv.classroom_id "
        "JOIN evaluation_types t ON t.id=ev.evaluation_type_id ORDER BY ev.id",
        ["ID", "Período", "Materia", "Salón", "Tipo", "Nombre"],
        lambda r: r)
    md.append("\n### Notas y promedios\n")
    notas = q("SELECT n.enrollment_id, e.subject_id, sub.name AS materia, et.code, et.weight, n.score "
              "FROM notas n JOIN evaluations e ON e.id=n.evaluation_id "
              "JOIN evaluation_types et ON et.id=e.evaluation_type_id "
              "JOIN subjects sub ON sub.id=e.subject_id ORDER BY n.enrollment_id, e.subject_id, et.code")
    # Agrupar por (matrícula, materia)
    from collections import defaultdict
    grupos: dict[tuple[int, int], list] = defaultdict(list)
    for enr, subj, materia, code, weight, score in notas:
        grupos[(enr, subj)].append((materia, code, weight, score))
    mdp = "| Matrícula | Estudiante | Materia | P1 | P2 | P3 | Final | Promedio | Resultado |"
    md.append(mdp)
    md.append("|" + "---|" * 9)
    filas = []
    for (enr, subj), items in grupos.items():
        est = q(f"SELECT s.first_name, s.last_name FROM enrollments e JOIN students s ON s.id=e.student_id WHERE e.id={enr}")
        materia = items[0][0]
        d = {code: score for _m, code, _w, score in items}
        p1, p2, p3, fn = d.get("parcial1"), d.get("parcial2"), d.get("parcial3"), d.get("final")
        if fn is not None:
            prom = round(fn, 2)
        else:
            pond = [(score, w) for _m, code, w, score in items
                    if code in ("parcial1", "parcial2", "parcial3") and score is not None and (w or 0) > 0]
            prom = round(sum(s * w for s, w in pond) / sum(w for _s, w in pond), 2) if pond else None
        filas.append((enr, est[0] if est else ("", ""), materia, p1, p2, p3, fn, prom))
    f_esc = lambda v: "—" if v is None else esc(v)
    for enr, (n1, n2), materia, p1, p2, p3, fn, prom in filas:
        resultado = "Aprobado" if prom is not None and prom >= 10.5 else ("Desaprobado" if prom is not None else "—")
        md.append(f"| {enr} | {esc(n1)} {esc(n2)} | {esc(materia)} | {f_esc(p1)} | {f_esc(p2)} | "
                  f"{f_esc(p3)} | {f_esc(fn)} | {f_esc(prom)} | {resultado} |")
    md.append(f"\n*Total: {len(filas)} pares matrícula-materia con notas.*\n")

    # ───────────────────────── 8. PAGOS ─────────────────────────
    section_sql(md, "Conceptos de pago",
        "SELECT c.id, i.name, c.code, c.name, c.default_amount, c.is_active "
        "FROM payment_concepts c JOIN institutions i ON i.id=c.institution_id ORDER BY c.id",
        ["ID", "Institución", "Código", "Concepto", "Monto", "Activo"],
        lambda r: r)
    section_sql(md, "Cuentas por cobrar",
        "SELECT cu.id, st.first_name, st.last_name, ct.name AS concepto, cu.monto_original, "
        "cu.saldo, cu.due_date, cu.estado "
        "FROM cuentas_por_cobrar cu JOIN enrollments e ON e.id=cu.enrollment_id "
        "JOIN students st ON st.id=e.student_id JOIN payment_concepts ct ON ct.id=cu.concept_id "
        "ORDER BY cu.id",
        ["ID", "Estudiante", "Concepto", "Monto", "Saldo", "Vence", "Estado"],
        lambda r: r)
    section_sql(md, "Pagos - cabeceras (`pagos`)",
        "SELECT pa.id, st.first_name, st.last_name, pa.numero_operacion, pa.medio, "
        "pa.monto_total, pa.estado, pa.fecha "
        "FROM pagos pa JOIN enrollments e ON e.id=pa.enrollment_id "
        "JOIN students st ON st.id=e.student_id ORDER BY pa.id",
        ["ID", "Estudiante", "N° operación", "Medio", "Monto", "Estado", "Fecha"],
        lambda r: r)
    section_sql(md, "Pagos legacy (`payments`)",
        "SELECT pa.id, st.first_name, st.last_name, ct.name AS concepto, pa.amount, "
        "pa.paid_amount, pa.status, pa.payment_method, pa.paid_at "
        "FROM payments pa JOIN enrollments e ON e.id=pa.enrollment_id "
        "JOIN students st ON st.id=e.student_id "
        "LEFT JOIN payment_concepts ct ON ct.id=pa.concept_id ORDER BY pa.id",
        ["ID", "Estudiante", "Concepto", "Monto", "Abonado", "Estado", "Método", "Pagado en"],
        lambda r: r)
    section_sql(md, "Detalle de pagos (abonos por cuenta)",
        "SELECT d.id, pa.numero_operacion, cu.id AS cuenta, d.monto_abono "
        "FROM pago_detalles d JOIN pagos pa ON pa.id=d.pago_id "
        "JOIN cuentas_por_cobrar cu ON cu.id=d.cuenta_id ORDER BY d.id",
        ["ID", "Pago", "Cuenta", "Abono"],
        lambda r: r)
    section_sql(md, "Beneficios / becas de estudiantes",
        "SELECT eb.student_id, st.first_name, st.last_name, b.name AS beneficio, "
        "b.tipo, b.valor, eb.descuento, eb.aplicado "
        "FROM estudiante_beneficios eb JOIN students st ON st.id=eb.student_id "
        "JOIN becas_convenios b ON b.id=eb.beca_id ORDER BY eb.student_id",
        ["Est. ID", "Estudiante", "Beneficio", "Tipo", "Valor", "% extra", "Aplicado"],
        lambda r: r)

    # ───────────────────────── 9. RBAC ─────────────────────────
    md.append("\n## 9. Roles y permisos (RBAC)\n")
    section_sql(md, "Roles",
        "SELECT id, code, name, description FROM roles ORDER BY id",
        ["ID", "Código", "Nombre", "Descripción"],
        lambda r: r)
    md.append("\n### Matriz rol → permisos\n")
    matriz = q("SELECT r.code, p.code FROM role_permissions rp "
               "JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id "
               "ORDER BY r.code, p.code")
    from collections import defaultdict as dd
    por_rol: dict[str, list[str]] = dd(list)
    for rcode, pcode in matriz:
        por_rol[rcode].append(pcode)
    md.append("| Rol | Permisos |")
    md.append("|---|---|")
    for rcode in sorted(por_rol):
        md.append(f"| {rcode} | `{'`, `'.join(por_rol[rcode])}` |")

    # ───────────────────────── guardar ─────────────────────────
    OUT.write_text("\n".join(md), encoding="utf-8")
    tam = OUT.stat().st_size
    print(f"[OK] {OUT} generado ({tam:,} bytes, {len(md)} líneas)")


if __name__ == "__main__":
    main()
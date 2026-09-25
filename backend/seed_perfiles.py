"""Generador de perfiles demo (colegio y universidad).

Completa los perfiles faltantes del sistema sin tocar lo existente:

- Crea la institución de tipo COLEGIO con un escenario académico mínimo
  (período anual, nivel Secundaria, grados, materias, salones, docentes,
  estudiantes, apoderado, asignaciones, horarios, sesiones, asistencia,
  evaluaciones, notas, conceptos y cuentas por cobrar).
- Crea el ADMIN_INSTITUCION de la universidad (`admin.uni`).
- Normaliza las contraseñas de los usuarios demo a valores conocidos.

Es 100% idempotente (ancla: institución con acrónimo CLA y usernames).
Puede ejecutarse N veces. Uso (desde backend/):

    .\\.venv\\Scripts\\python.exe seed_perfiles.py

Al terminar imprime la tabla de credenciales de todos los perfiles demo.
"""
from __future__ import annotations

import os
import sys
from datetime import date, datetime, time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
os.chdir(BACKEND_DIR)
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select, text  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
# Importar módulos para registrar tablas/FK en el metadata de SQLAlchemy.
from app.modules.auth import models as _auth_models  # noqa: E402,F401
from app.modules.people import models as _people_models  # noqa: E402,F401
from app.modules.auth.models import Role, User  # noqa: E402
from app.modules.people.models import (  # noqa: E402
    Guardian,
    Person,
    StudentGuardian,
    Teacher,
)
from app.modules.academics.models import (  # noqa: E402
    AcademicProgram,
    Classroom,
    GradeLevel,
    Salon,
    StudyPlan,
    StudyPlanCourse,
    Subject,
)
from app.modules.attendance.models import ClassSession, StudentAttendance  # noqa: E402
from app.modules.grades.models import Evaluation, EvaluationType, GradeNote, Subperiod  # noqa: E402
from app.modules.institutions.models import (  # noqa: E402
    AcademicPeriod,
    GradingScale,
    Institution,
    InstitutionConfig,
)
from app.modules.payments.models import (  # noqa: E402
    PaymentConcept,
    PaymentRecord,
    PaymentRecordDetail,
    Receivable,
)
from app.modules.schedules.models import Schedule, TeacherAssignment  # noqa: E402
from app.modules.students.models import Enrollment, EnrollmentCourse, Student  # noqa: E402

# ── Anclas ────────────────────────────────────────────────────────────
COLEGIO_ACRONYM = "CLA"
UNIVERSIDAD_ID = 1
EMAIL_SUFIJO = "demo.edu.pe"

# Contraseña estándar por tipo de perfil demo.
PWD_ADMIN = "admin123"
PWD_PERSONA = "123456"

# Normalización de contraseñas de perfiles demo existentes.
NORMALIZAR_CONTRASENAS = {
    "prof.juan": PWD_PERSONA,          # Docente universidad
    "dni.87654321": PWD_PERSONA,       # Docente universidad (Ana Torres)
    "dni.12345678": PWD_PERSONA,       # Estudiante universidad (María Gómez)
    "dni.11122233": PWD_PERSONA,       # Apoderado universidad (Carlos Gómez)
}

# Perfiles nuevos (usuario, password, full_name, rol RBAC, institución_id)
ADMIN_UNI = ("admin.uni", PWD_ADMIN, "Administrador de la Universidad", "ADMIN_INSTITUCION", UNIVERSIDAD_ID)
ADMIN_COLEGIO = ("admin.colegio", PWD_ADMIN, "Administrador del Colegio", "ADMIN_INSTITUCION", None)
PROFESOR_COLEGIO = ("prof.carla", PWD_PERSONA, "Carla Mendoza", "DOCENTE", None)
PROFESORA_COLEGIO = ("prof.rosa", PWD_PERSONA, "Rosa Quispe", "DOCENTE", None)

# ── Escenario COLEGIO ────────────────────────────────────────────────
COLEGIO_NOMBRE = "Colegio Los Andes"
COLEGIO_TIPO = "colegio"
PERIODO_COLEGIO = ("Año Escolar 2026", "anio", date(2026, 3, 2), date(2026, 12, 18))
PROGRAMA_COLEGIO = ("Secundaria", "SEC")
GRADOS_COLEGIO = ["1° Secundaria", "2° Secundaria", "3° Secundaria"]
MATERIAS_COLEGIO = [
    ("Matemática", "MAT", 5),
    ("Comunicación", "COM", 5),
    ("Ciencias y Tecnología", "CYT", 4),
    ("Inglés", "ING", 3),
]
AULAS_COLEGIO = ["Aula A", "Aula B"]

DOCENTES_COLEGIO = [
    # (dni, first, last, username, especialidad)
    ("20455678", "Carla", "Mendoza", "prof.carla", "Matemática"),
    ("30112233", "Rosa", "Quispe", "prof.rosa", "Comunicación"),
]
ESTUDIANTES_COLEGIO = [
    # (dni, first, last, grado_idx 1..3 -> salon)
    ("20251234", "Valentina", "Mendoza", 1),
    ("20251235", "Mateo", "Rojas", 1),
    ("20251236", "Lucía", "Torres", 1),
    ("20251237", "Diego", "Ramos", 2),
]
APODERADO_COLEGIO = ("10105050", "Doris", "Mendoza", "dni.10105050", "madre", "20251234")

# (materia, grado_idx, docente_username) -> dicta en el salón del grado
ASIGNACIONES_COLEGIO = [
    ("Matemática", 1, "prof.carla"),
    ("Comunicación", 1, "prof.rosa"),
    ("Ciencias y Tecnología", 2, "prof.carla"),
]
HORARIOS_COLEGIO = [
    ("lunes", time(8, 0), time(9, 30), "Aula A"),
    ("martes", time(8, 0), time(9, 30), "Aula B"),
    ("martes", time(10, 0), time(11, 30), "Aula B"),
]
FECHAS_SESION_COLEGIO = [
    date(2026, 9, 1), date(2026, 9, 8),
    date(2026, 9, 15), date(2026, 9, 22),
]
ESTADOS_ASIS = ["presente", "presente", "presente", "tardanza", "ausente"]

# Tipos de evaluación estándar (códigos que pondera `fn_promedio_estudiante`
# y `calcular_promedio`: parcial1/parcial2/parcial3 + final).
TIPOS_EVAL_CODIGOS = {
    "parcial1": ("Parcial 1", 25.0),
    "parcial2": ("Parcial 2", 25.0),
    "parcial3": ("Parcial 3", 25.0),
}
# Códigos usados por una versión anterior de esta semilla -> normalizar.
MAPEO_TIPOS_ANTIGUOS = {"P1": "parcial1", "P2": "parcial2", "P3": "parcial3"}


def _rol(db, code: str) -> Role | None:
    return db.scalar(select(Role).where(Role.code == code))


def _crear_usuario(db, username: str, password: str, full_name: str,
                   rol_code: str, institution_id: int | None) -> User:
    """Crea un usuario con su rol RBAC (idempotente por username)."""
    user = db.scalar(select(User).where(User.username == username))
    if user is not None:
        return user
    rol = _rol(db, rol_code)
    user = User(
        username=username,
        email=f"{username}@{EMAIL_SUFIJO}",
        full_name=full_name,
        hashed_password=hash_password(password),
        role_id=rol.id if rol else None,
        institution_id=institution_id,
    )
    db.add(user)
    db.flush()
    return user


def _persona(db, doc_number: str, first: str, last: str,
             birth_date=None, gender=None, email=None, phone=None) -> Person:
    persona = db.scalar(
        select(Person).where(
            Person.document_type == "dni", Person.document_number == doc_number
        )
    )
    if persona is None:
        persona = Person(
            document_type="dni",
            document_number=doc_number,
            first_name=first,
            last_name=last,
            birth_date=birth_date,
            gender=gender,
            email=email,
            phone=phone,
        )
        db.add(persona)
        db.flush()
    return persona


def _marcador_colegio(db) -> Institution | None:
    return db.scalar(
        select(Institution).where(Institution.acronym == COLEGIO_ACRONYM)
    )


def _reconciliar_tipos_evaluacion(db, inst_id: int) -> None:
    """Renombra códigos antiguos (P1/P2/P3) al estándar parcial1/2/3.

    Idempotente: solo toca filas cuyo código esté en el mapeo; preserva las
    evaluaciones/notas existentes (apuntan al id del tipo, no al código).
    """
    for viejo, nuevo in MAPEO_TIPOS_ANTIGUOS.items():
        tipo = db.scalar(
            select(EvaluationType).where(
                EvaluationType.institution_id == inst_id,
                EvaluationType.code == viejo,
            )
        )
        if tipo is None:
            continue
        nombre, peso = TIPOS_EVAL_CODIGOS[nuevo]
        tipo.code = nuevo
        tipo.name = nombre
        tipo.weight = peso
        print(f"[OK] Tipo evaluación '{viejo}' normalizado a '{nuevo}'")
    db.flush()


def escenario_colegio(db) -> None:
    """Crea institución colegio + estructura + perfiles + datos académicos."""
    colegio = _marcador_colegio(db)
    if colegio is None:
        colegio = Institution(
            name=COLEGIO_NOMBRE,
            type=COLEGIO_TIPO,
            acronym=COLEGIO_ACRONYM,
            address="Av. Los Andes 458",
            phone="01-555-1234",
            email="contacto@losandes.edu.pe",
        )
        db.add(colegio)
        db.flush()
        print(f"[OK] Institución colegio creada: {colegio.name} (id={colegio.id})")
    else:
        print(f"[OK] Institución colegio existente: {colegio.name} (id={colegio.id})")
    inst_id = colegio.id

    # ── Perfil: admin institucional del colegio ─────────────────────────
    _crear_usuario(
        db, ADMIN_COLEGIO[0], ADMIN_COLEGIO[1], ADMIN_COLEGIO[2], ADMIN_COLEGIO[3], inst_id
    )
    print(f"[OK] Admin institucional colegio: {ADMIN_COLEGIO[0]} / {ADMIN_COLEGIO[1]}")

    # ── Escala y configuración institucional del colegio ──────────────
    scale = db.scalar(
        select(GradingScale).where(GradingScale.institution_id == inst_id)
    )
    if scale is None:
        scale = GradingScale(
            institution_id=inst_id,
            name="Escala 0-20",
            max_value=20.0,
            min_pass_value=10.5,
        )
        db.add(scale)
        db.flush()
    config = db.scalar(
        select(InstitutionConfig).where(InstitutionConfig.institution_id == inst_id)
    )
    if config is None:
        config = InstitutionConfig(
            institution_id=inst_id,
            nota_min=0,
            nota_max=20,
            nota_aprobatoria=10.5,
            tipo_periodo="anio",
            moneda="PEN",
        )
        db.add(config)
        db.flush()
    print("[OK] Escala + configuración institucional del colegio")

    # ── Período académico anual activo ────────────────────────────────
    nombre_periodo, tipo_periodo, inicio, fin = PERIODO_COLEGIO
    periodo = db.scalar(
        select(AcademicPeriod).where(
            AcademicPeriod.institution_id == inst_id,
            AcademicPeriod.name == nombre_periodo,
        )
    )
    if periodo is None:
        periodo = AcademicPeriod(
            institution_id=inst_id,
            name=nombre_periodo,
            period_type=tipo_periodo,
            start_date=inicio,
            end_date=fin,
            is_active=True,
        )
        db.add(periodo)
        db.flush()
    print(f"[OK] Período {periodo.name} (id={periodo.id})")

    # ── Programa: nivel Secundaria ────────────────────────────────────
    nombre_prog, code_prog = PROGRAMA_COLEGIO
    programa = db.scalar(
        select(AcademicProgram).where(
            AcademicProgram.institution_id == inst_id,
            AcademicProgram.name == nombre_prog,
        )
    )
    if programa is None:
        programa = AcademicProgram(
            institution_id=inst_id, name=nombre_prog, kind="nivel", code=code_prog
        )
        db.add(programa)
        db.flush()
    print(f"[OK] Programa {programa.name} (id={programa.id})")

    # ── Grados ────────────────────────────────────────────────────────
    grados = {}
    for idx, nombre in enumerate(GRADOS_COLEGIO, start=1):
        grado = db.scalar(
            select(GradeLevel).where(
                GradeLevel.program_id == programa.id, GradeLevel.name == nombre
            )
        )
        if grado is None:
            grado = GradeLevel(program_id=programa.id, name=nombre, order_index=idx)
            db.add(grado)
            db.flush()
        grados[idx] = grado
    print("[OK] Grados de Secundaria")

    # ── Materias ──────────────────────────────────────────────────────
    materias = {}
    for nombre, code, horas in MATERIAS_COLEGIO:
        materia = db.scalar(
            select(Subject).where(
                Subject.institution_id == inst_id,
                Subject.program_id == programa.id,
                Subject.name == nombre,
            )
        )
        if materia is None:
            materia = Subject(
                institution_id=inst_id,
                program_id=programa.id,
                grade_id=None,
                name=nombre,
                code=code,
                credits=0,
                weekly_hours=horas,
            )
            db.add(materia)
            db.flush()
        materias[nombre] = materia
    print(f"[OK] {len(materias)} materias")

    # ── Plan de estudios ──────────────────────────────────────────────
    plan = db.scalar(
        select(StudyPlan).where(
            StudyPlan.institution_id == inst_id,
            StudyPlan.program_id == programa.id,
        ).order_by(StudyPlan.id).limit(1)
    )
    if plan is None:
        plan = StudyPlan(
            institution_id=inst_id,
            program_id=programa.id,
            name="Plan Secundaria 2026",
            description="Malla anual de Secundaria (demo)",
            total_credits=0,
        )
        db.add(plan)
        db.flush()
    for order, (nombre, materia) in enumerate(materias.items(), start=1):
        existe = db.scalar(
            select(StudyPlanCourse.id).where(
                StudyPlanCourse.plan_id == plan.id,
                StudyPlanCourse.subject_id == materia.id,
            )
        )
        if existe is None:
            db.add(StudyPlanCourse(
                plan_id=plan.id,
                subject_id=materia.id,
                credits=0,
                is_required=True,
                order_index=order,
            ))
    print("[OK] Plan de estudios")

    # ── Aulas y salones ───────────────────────────────────────────────
    aulas = {}
    for nombre in AULAS_COLEGIO:
        aula = db.scalar(
            select(Classroom).where(
                Classroom.institution_id == inst_id, Classroom.name == nombre
            )
        )
        if aula is None:
            aula = Classroom(institution_id=inst_id, name=nombre, capacity=35)
            db.add(aula)
            db.flush()
        aulas[nombre] = aula
    salones = {}
    for idx, grado in grados.items():
        salon = db.scalar(
            select(Salon).where(
                Salon.institution_id == inst_id,
                Salon.period_id == periodo.id,
                Salon.grade_id == grado.id,
                Salon.section_id.is_(None),
            )
        )
        if salon is None:
            salon = Salon(
                institution_id=inst_id,
                period_id=periodo.id,
                grade_id=grado.id,
                section_id=None,
                classroom_id=aulas["Aula A" if idx <= 2 else "Aula B"].id,
                shift="manana" if idx <= 2 else "tarde",
                capacity=35,
            )
            db.add(salon)
            db.flush()
        salones[idx] = salon
    print("[OK] 3 salones (1°-3° Secundaria)")

    # ── Docentes (+ cuentas) ──────────────────────────────────────────
    docentes = {}
    for dni, first, last, username, especialidad in DOCENTES_COLEGIO:
        persona = _persona(db, dni, first, last, email=f"{username}@{EMAIL_SUFIJO}")
        user = _crear_usuario(db, username, PWD_PERSONA, f"{first} {last}", "DOCENTE", inst_id)
        teacher = db.scalar(
            select(Teacher).where(
                Teacher.institution_id == inst_id,
                Teacher.person_id == persona.id,
            )
        )
        if teacher is None:
            teacher = Teacher(
                institution_id=inst_id,
                person_id=persona.id,
                user_id=user.id,
                code=f"D{persona.id:03d}",
                specialty=especialidad,
                hire_date=date(2023, 3, 1),
            )
            db.add(teacher)
            db.flush()
        docentes[username] = teacher
    print("[OK] 2 docentes + cuentas")

    # ── Asignaciones y horarios ───────────────────────────────────────
    asignaciones = []
    for materia_nombre, grado_idx, username in ASIGNACIONES_COLEGIO:
        salon = salones[grado_idx]
        asg = db.scalar(
            select(TeacherAssignment).where(
                TeacherAssignment.period_id.is_(None),
                TeacherAssignment.teacher_id == docentes[username].id,
                TeacherAssignment.subject_id == materias[materia_nombre].id,
                TeacherAssignment.program_id == programa.id,
                TeacherAssignment.grade_id == grados[grado_idx].id,
                TeacherAssignment.section_id.is_(None),
                TeacherAssignment.salon_id == salon.id,
            )
        )
        if asg is None:
            asg = TeacherAssignment(
                institution_id=inst_id,
                period_id=None,
                teacher_id=docentes[username].id,
                subject_id=materias[materia_nombre].id,
                program_id=programa.id,
                grade_id=grados[grado_idx].id,
                section_id=None,
                salon_id=salon.id,
            )
            db.add(asg)
            db.flush()
        asignaciones.append(asg)
    for a_idx, asg in enumerate(asignaciones, start=1):
        dia, ini, fin, aula = HORARIOS_COLEGIO[a_idx - 1]
        hor = db.scalar(select(Schedule).where(Schedule.assignment_id == asg.id))
        if hor is None:
            hor = Schedule(
                institution_id=inst_id,
                program_id=programa.id,
                grade_id=asg.grade_id,
                section_id=None,
                subject_id=asg.subject_id,
                assignment_id=asg.id,
                day_of_week=dia,
                start_time=ini,
                end_time=fin,
                classroom=aula,
            )
            db.add(hor)
            db.flush()
    print(f"[OK] {len(asignaciones)} asignaciones + horarios")

    # ── Estudiantes + matrículas (salón del grado) ────────────────────
    matriculas = {}
    for dni, first, last, grado_idx in ESTUDIANTES_COLEGIO:
        email = f"{first.lower()}.{last.lower()}@{EMAIL_SUFIJO}".replace("í", "i").replace("é", "e")
        persona = _persona(db, dni, first, last, email=email)
        user = _crear_usuario(db, f"dni.{dni}", PWD_PERSONA, f"{first} {last}", "ESTUDIANTE", inst_id)
        student = db.scalar(
            select(Student).where(
                Student.institution_id == inst_id,
                Student.document_type == "dni",
                Student.document_number == dni,
            )
        )
        if student is None:
            student = Student(
                institution_id=inst_id,
                person_id=persona.id,
                user_id=user.id,
                first_name=first,
                last_name=last,
                document_type="dni",
                document_number=dni,
                birth_date=date(2011, 5, 10),
                gender="femenino" if first in ("Valentina", "Lucía") else "masculino",
                email=email,
                representative_email="doris.mendoza@demo.edu.pe",
                is_active=True,
            )
            db.add(student)
            db.flush()
        salon = salones[grado_idx]
        matricula = db.scalar(
            select(Enrollment).where(
                Enrollment.student_id == student.id,
                Enrollment.period_id == periodo.id,
            )
        )
        if matricula is None:
            matricula = Enrollment(
                student_id=student.id,
                period_id=periodo.id,
                program_id=programa.id,
                grade_id=salon.grade_id,
                section_id=None,
                salon_id=salon.id,
                status="activo",
            )
            db.add(matricula)
            db.flush()
        for materia in materias.values():
            existe = db.scalar(
                select(EnrollmentCourse.id).where(
                    EnrollmentCourse.enrollment_id == matricula.id,
                    EnrollmentCourse.subject_id == materia.id,
                )
            )
            if existe is None:
                db.add(EnrollmentCourse(
                    enrollment_id=matricula.id,
                    subject_id=materia.id,
                    is_required=True,
                    credits=0,
                ))
        matriculas[dni] = matricula
    print(f"[OK] {len(ESTUDIANTES_COLEGIO)} estudiantes + matrículas")

    # ── Apoderado vinculado a Valentina (20251234) ────────────────────
    dni_ap, first_ap, last_ap, username_ap, parentesco, dni_hijo = APODERADO_COLEGIO
    persona_ap = _persona(db, dni_ap, first_ap, last_ap, email=f"{username_ap}@{EMAIL_SUFIJO}")
    user_ap = _crear_usuario(db, username_ap, PWD_PERSONA, f"{first_ap} {last_ap}", "APODERADO", inst_id)
    guardian = db.scalar(
        select(Guardian).where(
            Guardian.institution_id == inst_id, Guardian.person_id == persona_ap.id
        )
    )
    if guardian is None:
        guardian = Guardian(
            institution_id=inst_id,
            person_id=persona_ap.id,
            user_id=user_ap.id,
            occupation="Contadora",
        )
        db.add(guardian)
        db.flush()
    hijo = db.scalar(
        select(Student).where(
            Student.institution_id == inst_id,
            Student.document_number == dni_hijo,
        )
    )
    if hijo is not None:
        vinculo = db.scalar(
            select(StudentGuardian).where(
                StudentGuardian.student_id == hijo.id,
                StudentGuardian.guardian_id == guardian.id,
            )
        )
        if vinculo is None:
            db.add(StudentGuardian(
                student_id=hijo.id,
                guardian_id=guardian.id,
                relationship=parentesco,
                is_primary_contact=True,
                authorized_pickup=True,
            ))
    print("[OK] Apoderado Doris Mendoza vinculado a Valentina")

    # ── Sesiones y asistencia (salón 1° Secundaria) ───────────────────
    salon1 = salones[1]
    matricula_activas_1 = [
        m for m in matriculas.values() if m.salon_id == salon1.id
    ]
    sesiones = 0
    asistencias = 0
    for a_idx, asg in enumerate(asignaciones[:2], start=1):
        for fecha in FECHAS_SESION_COLEGIO:
            sesion = db.scalar(
                select(ClassSession).where(
                    ClassSession.assignment_id == asg.id,
                    ClassSession.session_date == fecha,
                )
            )
            if sesion is None:
                sesion = ClassSession(
                    assignment_id=asg.id,
                    salon_id=salon1.id,
                    session_date=fecha,
                    start_time=HORARIOS_COLEGIO[a_idx - 1][1],
                    status="dictada",
                )
                db.add(sesion)
                db.flush()
            sesiones += 1
            for off, matricula in enumerate(matricula_activas_1):
                existe = db.scalar(
                    select(StudentAttendance.id).where(
                        StudentAttendance.session_id == sesion.id,
                        StudentAttendance.enrollment_id == matricula.id,
                    )
                )
                if existe is None:
                    db.add(StudentAttendance(
                        session_id=sesion.id,
                        enrollment_id=matricula.id,
                        status=ESTADOS_ASIS[(off + a_idx + sesiones) % len(ESTADOS_ASIS)],
                    ))
                    asistencias += 1
    print(f"[OK] {sesiones} sesiones + {asistencias} asistencias")

    # ── Subperíodo, tipos de evaluación, evaluaciones y notas ─────────
    _reconciliar_tipos_evaluacion(db, inst_id)
    subperiodo = db.scalar(
        select(Subperiod).where(
            Subperiod.institution_id == inst_id,
            Subperiod.period_id == periodo.id,
            Subperiod.position == 1,
        )
    )
    if subperiodo is None:
        subperiodo = Subperiod(
            institution_id=inst_id,
            period_id=periodo.id,
            name="Bimestre I",
            position=1,
            is_active=True,
        )
        db.add(subperiodo)
        db.flush()
    tipos = {}
    for code, (nombre, peso) in TIPOS_EVAL_CODIGOS.items():
        tipo = db.scalar(
            select(EvaluationType).where(
                EvaluationType.institution_id == inst_id,
                EvaluationType.code == code,
            )
        )
        if tipo is None:
            tipo = EvaluationType(
                institution_id=inst_id, code=code, name=nombre, weight=peso
            )
            db.add(tipo)
            db.flush()
        tipos[code] = tipo
    evaluaciones_creadas = 0
    notas_creadas = 0
    for asg in asignaciones[:2]:
        materia = db.get(Subject, asg.subject_id)
        for code, tipo in tipos.items():
            ev = db.scalar(
                select(Evaluation).where(
                    Evaluation.period_id == periodo.id,
                    Evaluation.subject_id == asg.subject_id,
                    Evaluation.salon_id == salon1.id,
                    Evaluation.evaluation_type_id == tipo.id,
                )
            )
            if ev is None:
                ev = Evaluation(
                    institution_id=inst_id,
                    period_id=periodo.id,
                    subperiod_id=subperiodo.id,
                    subject_id=asg.subject_id,
                    salon_id=salon1.id,
                    evaluation_type_id=tipo.id,
                    name=f"{tipo.name} - {materia.name if materia else 'Curso'}",
                )
                db.add(ev)
                db.flush()
                evaluaciones_creadas += 1
            for off, matricula in enumerate(matricula_activas_1):
                existe = db.scalar(
                    select(GradeNote.id).where(
                        GradeNote.evaluation_id == ev.id,
                        GradeNote.enrollment_id == matricula.id,
                    )
                )
                if existe is None:
                    base = 11 + (off * 3 + len(tipos) + asg.id) % 8
                    db.add(GradeNote(
                        evaluation_id=ev.id,
                        enrollment_id=matricula.id,
                        score=float(min(base, 19)),
                        comment="Participación activa" if base > 14 else None,
                    ))
                    notas_creadas += 1
    print(f"[OK] {evaluaciones_creadas} evaluaciones + {notas_creadas} notas")

    # ── Conceptos, cuentas por cobrar y pagos (colegio) ───────────────
    conceptos = {}
    for code, nombre, monto in (("PENSION", "Pensión", 450.0), ("MATRICULA", "Matrícula", 200.0)):
        concepto = db.scalar(
            select(PaymentConcept).where(
                PaymentConcept.institution_id == inst_id,
                PaymentConcept.code == code,
            )
        )
        if concepto is None:
            concepto = PaymentConcept(
                institution_id=inst_id, code=code, name=nombre, default_amount=monto
            )
            db.add(concepto)
            db.flush()
        conceptos[code] = concepto
    cuentas_creadas = 0
    pagos_creados = 0
    casos = [
        ("20251234", "PENSION", "parcial", 225.0),
        ("20251234", "MATRICULA", "pendiente", 200.0),
        ("20251237", "PENSION", "pagado", 0.0),
        ("20251237", "MATRICULA", "parcial", 100.0),
    ]
    for dni, code, estado, saldo in casos:
        matricula = matriculas[dni]
        concepto = conceptos[code]
        cuenta = db.scalar(
            select(Receivable).where(
                Receivable.enrollment_id == matricula.id,
                Receivable.period_id == periodo.id,
                Receivable.concept_id == concepto.id,
            )
        )
        if cuenta is not None:
            continue
        monto = concepto.default_amount
        cuenta = Receivable(
            institution_id=inst_id,
            enrollment_id=matricula.id,
            period_id=periodo.id,
            concept_id=concepto.id,
            monto_original=monto,
            saldo=saldo,
            due_date=date(2026, 10, 15),
            estado=estado,
        )
        db.add(cuenta)
        db.flush()
        cuentas_creadas += 1
        if estado != "pendiente":
            abono = monto - saldo
            pago = PaymentRecord(
                institution_id=inst_id,
                enrollment_id=matricula.id,
                numero_operacion=f"CL-{dni}-{code}",
                medio="transferencia" if dni.endswith("7") else "efectivo",
                monto_total=abono,
                estado="realizado",
                fecha=datetime(2026, 9, 5, 9, 30),
            )
            db.add(pago)
            db.flush()
            db.add(PaymentRecordDetail(pago_id=pago.id, cuenta_id=cuenta.id, monto_abono=abono))
            pagos_creados += 1
    print(f"[OK] {cuentas_creadas} cuentas + {pagos_creados} pagos")


def normalizar_contrasenas(db) -> None:
    for username, password in NORMALIZAR_CONTRASENAS.items():
        user = db.scalar(select(User).where(User.username == username))
        if user is not None:
            user.hashed_password = hash_password(password)
            print(f"[OK] Contraseña de '{username}' normalizada a '{password}'")


def semilla_solicitudes(db) -> None:
    """Crea solicitudes de trámite demo (universidad y colegio) si no existen.

    Idempotente: ancla por (estudiante, tipo). Requiere que el catálogo
    `tipos_solicitud` ya esté sembrado (seed_tipos_solicitud en el arranque).
    """
    from app.modules.tramites.models import Solicitud, TipoSolicitud  # noqa: E402

    def _tipo(inst_id: int, code: str):
        return db.scalar(
            select(TipoSolicitud).where(
                TipoSolicitud.institution_id == inst_id,
                TipoSolicitud.code == code,
            )
        )

    def _estudiante(doc: str):
        return db.scalar(select(Student).where(Student.document_number == doc))

    def _existe(stud_id: int, tipo_id: int) -> bool:
        return (
            db.scalar(
                select(Solicitud.id).where(
                    Solicitud.student_id == stud_id,
                    Solicitud.tipo_id == tipo_id,
                )
            )
            is not None
        )

    # (institution_id, doc_estudiante, code_tipo, detalle, estado, respuesta)
    escenarios = [
        (1, "12345678", "constancia-estudios",
         "Para trámite laboral ante el empleador.", "APROBADA",
         "Aprobada. Acercarse a Secretaría Académica para el recojo."),
        (1, "12345678", "solicitud-bachiller",
         "Egresada del programa; solicito el grado de bachiller.", "PENDIENTE", None),
        (1, "12345678", "carnet-universitario",
         "Duplicado del carné por pérdida.", "PENDIENTE", None),
        (2, "20251234", "traslado",
         "Cambio de colegio por motivos familiares.", "PENDIENTE", None),
        (2, "20251235", "constancia-estudios",
         "Para trámite de beca municipal.", "APROBADA",
         "Aprobada. Entregada en Dirección."),
    ]
    creadas = 0
    for inst_id, doc, code, detalle, estado, respuesta in escenarios:
        estudiante = _estudiante(doc)
        tipo = _tipo(inst_id, code)
        if estudiante is None or tipo is None:
            continue
        if _existe(estudiante.id, tipo.id):
            continue
        db.add(
            Solicitud(
                institution_id=inst_id,
                student_id=estudiante.id,
                tipo_id=tipo.id,
                estado=estado,
                detalle=detalle,
                respuesta=respuesta,
                fecha_resolucion=datetime.now() if estado == "APROBADA" else None,
            )
        )
        creadas += 1
    if creadas:
        print(f"[OK] {creadas} solicitudes de trámite demo sembradas")


def main() -> None:
    db = SessionLocal()
    try:
        print("== SYSACADEMIC · Semilla de perfiles demo ==")

        # Perfil: admin institucional de la universidad (nuevo)
        usuario = _crear_usuario(
            db, ADMIN_UNI[0], ADMIN_UNI[1], ADMIN_UNI[2], ADMIN_UNI[3], ADMIN_UNI[4]
        )
        print(f"[OK] Admin institucional universidad: {usuario.username} / {ADMIN_UNI[1]}")

        escenario_colegio(db)

        normalizar_contrasenas(db)

        semilla_solicitudes(db)

        db.commit()
        print()

        # Reparar secuencias de todas las tablas tocadas
        tablas_seq = [
            "institutions", "grading_scales", "configuracion_institucion",
            "academic_periods", "academic_programs", "grade_levels", "subjects",
            "study_plans", "study_plan_courses", "classrooms", "salons",
            "persons", "users", "teachers", "guardians",
            "teacher_assignments", "schedules", "students", "enrollments",
            "enrollment_courses", "class_sessions", "student_attendance",
            "subperiods", "evaluation_types", "evaluations", "notas",
            "payment_concepts", "cuentas_por_cobrar", "pagos", "pago_detalles",
            "tipos_solicitud", "solicitudes",
        ]
        for tabla in tablas_seq:
            db.execute(text(
                f"SELECT setval(pg_get_serial_sequence('public.\"{tabla}\"', 'id'), "
                f"(SELECT COALESCE(MAX(id), 1) FROM public.\"{tabla}\"), true);"
            ))
        db.commit()
        print("[OK] Secuencias reparadas")
        print()

        print("== CREDENCIALES DE PERFILES DEMO ==")
        print(f"  {'Perfil':<34} {'Usuario':<16} {'Contraseña':<12} Institución")
        print("  " + "-" * 88)
        filas = [
            ("Superadministrador", "admin", PWD_ADMIN, "Global (todas)"),
            ("Admin institucional", "admin.uni", PWD_ADMIN, "Universidad"),
            ("Docente", "prof.juan", PWD_PERSONA, "Universidad"),
            ("Docente", "dni.87654321", PWD_PERSONA, "Universidad (Ana Torres)"),
            ("Estudiante", "dni.12345678", PWD_PERSONA, "Universidad (María Gómez)"),
            ("Apoderado (vista omitida)", "dni.11122233", PWD_PERSONA, "Universidad (Carlos Gómez)"),
            ("Admin institucional", "admin.colegio", PWD_ADMIN, "Colegio"),
            ("Docente", "prof.carla", PWD_PERSONA, "Colegio (Carla Mendoza)"),
            ("Docente", "prof.rosa", PWD_PERSONA, "Colegio (Rosa Quispe)"),
            ("Estudiante", "dni.20251234", PWD_PERSONA, "Colegio (Valentina Mendoza)"),
            ("Apoderado", "dni.10105050", PWD_PERSONA, "Colegio (Doris Mendoza)"),
        ]
        for perfil, usuario, pwd, inst in filas:
            print(f"  {perfil:<34} {usuario:<16} {pwd:<12} {inst}")

        print()
        print("Los estudiantes adicionales del colegio también acceden con 123456:")
        print("  dni.20251235 (Mateo Rojas) · dni.20251236 (Lucía Torres) · dni.20251237 (Diego Ramos)")
    finally:
        db.close()


if __name__ == "__main__":
    main()
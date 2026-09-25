"""Generador de datos demo (similar al dump `datos_demo_postgresql.sql`).

En lugar de importar el dump (que exige una BD con solo el seed base y usa
IDs fijos), este script GENERA un escenario demo equivalente ANCLADO a la
estructura actual de la BD (institución 1, programa Ingeniería de Sistemas,
período académico activo), fusionándose con lo que ya exista:

- 12 estudiantes + 12 matrículas (período activo, 5 salones por semestre)
- 6 materias (2 existentes + 4 nuevas) y 6 asignaciones docentes
- 6 horarios, 48 sesiones de clase y 120 asistencias (trigger-compatible:
  la matrícula N va al salón ((N-1)%5)+1, igual que en el dump)
- 18 evaluaciones (6 materias x 3 parciales) y 45 notas
- 2 conceptos de pago, 24 cuentas por cobrar, pagos con sus abonos
- 1 beca aplicada a una matrícula

Es 100% idempotente: si detecta que el escenario ya fue cargado (marca:
estudiante con documento DEMO001), no duplica nada. Puede ejecutarse N veces.

Uso (desde backend/):
    .\\.venv\\Scripts\\python.exe seed_demo.py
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

from app.core.database import SessionLocal, engine  # noqa: E402
# Importar los modelos de auth/people registra en el metadata las tablas
# users, roles, teachers y persons a las que apuntan FKs de students y
# teacher_assignments (sin esto SQLAlchemy no puede ordenar los flushes).
from app.modules.auth import models as _auth_models  # noqa: E402,F401
from app.modules.people import models as _people_models  # noqa: E402,F401
from app.modules.academics.models import (  # noqa: E402
    AcademicProgram,
    GradeLevel,
    Salon,
    StudyPlan,
    StudyPlanCourse,
    Subject,
)
from app.modules.attendance.models import ClassSession, StudentAttendance  # noqa: E402
from app.modules.grades.models import Evaluation, GradeNote  # noqa: E402
from app.modules.institutions.models import AcademicPeriod  # noqa: E402
from app.modules.payments.models import (  # noqa: E402
    PaymentConcept,
    PaymentRecord,
    PaymentRecordDetail,
    Receivable,
    Scholarship,
    StudentBenefit,
)
from app.modules.schedules.models import Schedule, TeacherAssignment  # noqa: E402
from app.modules.students.models import Enrollment, EnrollmentCourse, Student  # noqa: E402

# ── Anclas ───────────────────────────────────────────────────────────────
INSTITUCION_ID = 1
PROGRAMA_ID = 1  # Ingeniería de Sistemas
MARCA_DEMO = "DEMO001"  # documento que identifica el escenario ya cargado

# ── Datos del escenario (espejo del dump, adaptado a universidad) ────────
ESTUDIANTES = [
    ("Ana", "García"), ("Luis", "Pérez"), ("María", "Fernández"),
    ("Carlos", "Rodríguez"), ("Lucía", "López"), ("Diego", "Martínez"),
    ("Sofía", "Sánchez"), ("Martín", "Ramírez"), ("Valeria", "Torres"),
    ("Andrés", "Flores"), ("Camila", "Rivera"), ("Jorge", "Castillo"),
]
MATERIAS_NUEVAS = [
    ("Base de Datos", "BD", 4, 4),
    ("Ingeniería de Software", "ISW", 3, 3),
    ("Redes y Comunicaciones", "RED", 3, 3),
    ("Matemática Aplicada", "MAT", 2, 3),
]
SEMESTRES_EXTRA = ["Semestre II", "Semestre III", "Semestre IV", "Semestre V"]

# (materia, semestre) por asignación docente: asg N -> salon ((N-1)%5)+1
ASIGNACIONES = [
    ("Base de Datos", 1),        # asg 1 -> salon 1
    ("Ingeniería de Software", 2),  # asg 2 -> salon 2
    ("Programacion II", 3),      # asg 3 -> salon 3
    ("Matemática Aplicada", 4),  # asg 4 -> salon 4
    ("Redes y Comunicaciones", 5),  # asg 5 -> salon 5
    ("Programación I", 1),       # asg 6 -> salon 1 (refuerzo del semestre I)
]
HORARIOS = [
    ("martes", time(8, 0), time(9, 30), "Aula 101"),
    ("miercoles", time(10, 0), time(11, 30), "Aula 102"),
    ("jueves", time(8, 0), time(9, 30), "Lab STEM"),
    ("viernes", time(10, 0), time(11, 30), "Aula 101"),
    ("lunes", time(8, 0), time(9, 30), "Aula 102"),
    ("martes", time(10, 0), time(11, 30), "Aula 101"),
]
FECHAS_SESION = [
    date(2026, 8, 28), date(2026, 9, 4), date(2026, 9, 11),
    date(2026, 9, 18), date(2026, 9, 25), date(2026, 9, 21),
    date(2026, 9, 14), date(2026, 9, 7),
]
ESTADOS_ASIS = ["presente", "presente", "presente", "presente", "ausente", "tardanza"]


def _salon_para_matricula(n: int) -> int:
    """Matrícula N -> salón ((N-1) % 5) + 1 (misma regla que el dump)."""
    return (n - 1) % 5 + 1


def _ya_cargado(db) -> bool:
    return db.scalar(
        select(Student.id).where(
            Student.institution_id == INSTITUCION_ID,
            Student.document_type == "dni",
            Student.document_number == MARCA_DEMO,
        )
    ) is not None


def main() -> None:
    db = SessionLocal()
    try:
        if _ya_cargado(db):
            print("[OK] Escenario demo ya cargado (marca DEMO001). Nada que hacer.")
            return

        period = db.scalar(
            select(AcademicPeriod).where(
                AcademicPeriod.institution_id == INSTITUCION_ID,
                AcademicPeriod.is_active.is_(True),
            ).order_by(AcademicPeriod.id).limit(1)
        ) or db.scalar(
            select(AcademicPeriod).where(
                AcademicPeriod.institution_id == INSTITUCION_ID
            ).order_by(AcademicPeriod.id).limit(1)
        )
        programa = db.get(AcademicProgram, PROGRAMA_ID)
        if programa is None:
            print("[!] No existe el programa Ingeniería de Sistemas (id=1). Aborto.")
            sys.exit(1)

        print(f"[Base] Período activo: {period.name} | Programa: {programa.name}")

        # 1) Semestres I..V del programa
        grados = {}
        for idx, nombre in enumerate(["Semestre I"] + SEMESTRES_EXTRA, start=1):
            grado = db.scalar(
                select(GradeLevel).where(
                    GradeLevel.program_id == PROGRAMA_ID,
                    GradeLevel.name == nombre,
                )
            )
            if grado is None:
                grado = GradeLevel(program_id=PROGRAMA_ID, name=nombre, order_index=idx)
                db.add(grado)
                db.flush()
            grados[idx] = grado
        print(f"[OK] Semestres I-V listos")

        # 2) Materias: 2 existentes + 4 nuevas
        def _get_subject(nombre: str, code: str, credits: int, hours: float) -> Subject:
            subj = db.scalar(
                select(Subject).where(
                    Subject.institution_id == INSTITUCION_ID,
                    Subject.program_id == PROGRAMA_ID,
                    Subject.name == nombre,
                )
            )
            if subj is None:
                subj = Subject(
                    institution_id=INSTITUCION_ID,
                    program_id=PROGRAMA_ID,
                    name=nombre,
                    code=code,
                    credits=credits,
                    weekly_hours=hours,
                )
                db.add(subj)
                db.flush()
            return subj

        materias = {}
        materias["Programación I"] = _get_subject("Programación I", "PRO-101", 4, 4)
        materias["Programacion II"] = _get_subject("Programacion II", "PRO2", 4, 4)
        for nombre, code, credits, hours in MATERIAS_NUEVAS:
            materias[nombre] = _get_subject(nombre, code, credits, hours)
        print(f"[OK] {len(materias)} materias listas")

        # 3) Plan de estudios: asegurar cursos de las 6 materias
        plan = db.scalar(
            select(StudyPlan).where(
                StudyPlan.institution_id == INSTITUCION_ID,
                StudyPlan.program_id == PROGRAMA_ID,
            ).order_by(StudyPlan.id).limit(1)
        )
        if plan is None:
            plan = StudyPlan(
                institution_id=INSTITUCION_ID,
                program_id=PROGRAMA_ID,
                name="Malla Ing. Sistemas 2026",
                description="Plan oficial (generado por seed_demo)",
                total_credits=20,
            )
            db.add(plan)
            db.flush()
        for order, (nombre, subj) in enumerate(materias.items(), start=1):
            existe = db.scalar(
                select(StudyPlanCourse.id).where(
                    StudyPlanCourse.plan_id == plan.id,
                    StudyPlanCourse.subject_id == subj.id,
                )
            )
            if existe is None:
                db.add(StudyPlanCourse(
                    plan_id=plan.id,
                    subject_id=subj.id,
                    credits=subj.credits,
                    is_required=True,
                    order_index=order,
                ))
        print("[OK] Plan de estudios actualizado")

        # 4) Salones: uno por semestre (período activo)
        salones = {}
        for idx in range(1, 6):
            salon = db.scalar(
                select(Salon).where(
                    Salon.institution_id == INSTITUCION_ID,
                    Salon.period_id == period.id,
                    Salon.grade_id == grados[idx].id,
                    Salon.section_id.is_(None),
                )
            )
            if salon is None:
                salon = Salon(
                    institution_id=INSTITUCION_ID,
                    period_id=period.id,
                    grade_id=grados[idx].id,
                    section_id=None,
                    classroom_id=1,
                    shift="manana",
                    capacity=30,
                )
                db.add(salon)
                db.flush()
            salones[idx] = salon
        print("[OK] 5 salones listos")

        # 5) 12 estudiantes y 12 matrículas (matrícula N -> salón ((N-1)%5)+1)
        estudiantes = []
        matriculas = {}
        for k, (nombre, apellido) in enumerate(ESTUDIANTES, start=1):
            doc = f"DEMO{k:03d}"
            estudiante = Student(
                institution_id=INSTITUCION_ID,
                first_name=nombre,
                last_name=apellido,
                document_type="dni",
                document_number=doc,
                birth_date=date(2004 + (k % 4), (k % 12) + 1, 5),
                gender="femenino" if k % 2 == 0 else "masculino",
                email=f"demo{k}@tec.edu.pe",
            )
            db.add(estudiante)
            db.flush()
            estudiantes.append(estudiante)

            salon = salones[_salon_para_matricula(k)]
            matricula = Enrollment(
                student_id=estudiante.id,
                period_id=period.id,
                program_id=PROGRAMA_ID,
                grade_id=salon.grade_id,
                section_id=None,
                salon_id=salon.id,
                status="activo",
            )
            db.add(matricula)
            db.flush()
            matriculas[k] = matricula
            # cursos inscritos: las 6 materias
            for subj in materias.values():
                db.add(EnrollmentCourse(
                    enrollment_id=matricula.id,
                    subject_id=subj.id,
                    is_required=True,
                    credits=subj.credits,
                ))
        print(f"[OK] {len(estudiantes)} estudiantes + 12 matrículas (+72 cursos)")

        # 6) Asignaciones docentes (materia -> semestre -> salón)
        asignaciones = []
        for a_idx, (materia_nombre, grado_idx) in enumerate(ASIGNACIONES, start=1):
            salon = salones[grado_idx]
            asg = db.scalar(
                select(TeacherAssignment).where(
                    TeacherAssignment.period_id.is_(None),
                    TeacherAssignment.teacher_id.is_(None),
                    TeacherAssignment.subject_id == materias[materia_nombre].id,
                    TeacherAssignment.program_id == PROGRAMA_ID,
                    TeacherAssignment.grade_id == grados[grado_idx].id,
                    TeacherAssignment.section_id.is_(None),
                    TeacherAssignment.salon_id == salon.id,
                )
            )
            if asg is None:
                asg = TeacherAssignment(
                    institution_id=INSTITUCION_ID,
                    period_id=None,
                    teacher_id=None,
                    subject_id=materias[materia_nombre].id,
                    program_id=PROGRAMA_ID,
                    grade_id=grados[grado_idx].id,
                    section_id=None,
                    salon_id=salon.id,
                )
                db.add(asg)
                db.flush()
            asignaciones.append(asg)
        print("[OK] 6 asignaciones docentes")

        # 7) Horarios (una plantilla por asignación)
        horarios = {}
        for a_idx, (dia, ini, fin, aula) in enumerate(HORARIOS, start=1):
            asg = asignaciones[a_idx - 1]
            hor = db.scalar(
                select(Schedule).where(Schedule.assignment_id == asg.id)
            )
            if hor is None:
                hor = Schedule(
                    institution_id=INSTITUCION_ID,
                    program_id=PROGRAMA_ID,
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
            horarios[a_idx] = hor
        print("[OK] 6 horarios")

        # 8) 48 sesiones de clase (8 por asignación) + 120 asistencias
        sesiones = []
        asistencias = 0
        for a_idx, asg in enumerate(asignaciones, start=1):
            salon = asg.salon_id
            for fecha in FECHAS_SESION:
                sesion = db.scalar(
                    select(ClassSession).where(
                        ClassSession.assignment_id == asg.id,
                        ClassSession.session_date == fecha,
                    )
                )
                if sesion is None:
                    sesion = ClassSession(
                        assignment_id=asg.id,
                        salon_id=salon,
                        session_date=fecha,
                        start_time=horarios[a_idx].start_time,
                        status="dictada",
                    )
                    db.add(sesion)
                    db.flush()
                sesiones.append(sesion)
                # Asistencia de los estudiantes de ese salón
                salon_necesario = ((a_idx - 1) % 5) + 1
                for k in range(1, 13):
                    if _salon_para_matricula(k) != salon_necesario:
                        continue
                    existe = db.scalar(
                        select(StudentAttendance.id).where(
                            StudentAttendance.session_id == sesion.id,
                            StudentAttendance.enrollment_id == matriculas[k].id,
                        )
                    )
                    if existe is None:
                        db.add(StudentAttendance(
                            session_id=sesion.id,
                            enrollment_id=matriculas[k].id,
                            status=ESTADOS_ASIS[(k + a_idx) % len(ESTADOS_ASIS)],
                        ))
                        asistencias += 1
        print(f"[OK] {len(sesiones)} sesiones + {asistencias} asistencias")

        # 9) 18 evaluaciones (6 materias x P1/P2/P3) y 45 notas
        tipos = [1, 2, 3]  # parcial1, parcial2, parcial3 (siembra del arranque)
        nombre_materia = {m.id: nombre for nombre, m in materias.items()}
        evaluaciones = 0
        notas = 0
        for a_idx, asg in enumerate(asignaciones, start=1):
            salon_idx = ((a_idx - 1) % 5) + 1
            salon = salones[salon_idx]
            for tipo in tipos:
                ev = db.scalar(
                    select(Evaluation).where(
                        Evaluation.period_id == period.id,
                        Evaluation.subject_id == asg.subject_id,
                        Evaluation.salon_id == salon.id,
                        Evaluation.evaluation_type_id == tipo,
                    )
                )
                nombre_tipo = {1: "Parcial 1", 2: "Parcial 2", 3: "Parcial 3"}[tipo]
                if ev is None:
                    ev = Evaluation(
                        institution_id=INSTITUCION_ID,
                        period_id=period.id,
                        subperiod_id=1,
                        subject_id=asg.subject_id,
                        salon_id=salon.id,
                        evaluation_type_id=tipo,
                        name=f"{nombre_tipo} - {nombre_materia[asg.subject_id]}",
                    )
                    db.add(ev)
                    db.flush()
                    evaluaciones += 1
                # Notas para los matriculados de ese salón
                for k in range(1, 13):
                    if _salon_para_matricula(k) != salon_idx:
                        continue
                    existe = db.scalar(
                        select(GradeNote.id).where(
                            GradeNote.evaluation_id == ev.id,
                            GradeNote.enrollment_id == matriculas[k].id,
                        )
                    )
                    if existe is None:
                        base = 10 + (k * 3 + tipo) % 8
                        db.add(GradeNote(
                            evaluation_id=ev.id,
                            enrollment_id=matriculas[k].id,
                            score=float(min(base, 19)),
                            comment="Participación en clase" if base > 13 else None,
                        ))
                        notas += 1
        print(f"[OK] {evaluaciones} evaluaciones + {notas} notas")

        # 10) Concepto de pago MATRICULA (además de PENSION existente)
        concepto_mat = db.scalar(
            select(PaymentConcept).where(
                PaymentConcept.institution_id == INSTITUCION_ID,
                PaymentConcept.code == "MATRICULA",
            )
        )
        if concepto_mat is None:
            concepto_mat = PaymentConcept(
                institution_id=INSTITUCION_ID,
                code="MATRICULA",
                name="Matrícula",
                default_amount=180.0,
            )
            db.add(concepto_mat)
            db.flush()
        concepto_pension = db.scalar(
            select(PaymentConcept).where(
                PaymentConcept.institution_id == INSTITUCION_ID,
                PaymentConcept.code == "PENSION",
            )
        )
        print("[OK] Conceptos de pago listos")

        # 11) 24 cuentas por cobrar (12 matrículas x 2 conceptos) + pagos
        cuentas = 0
        pagos_creados = 0
        for k in range(1, 13):
            matricula = matriculas[k]
            for concepto, monto in ((concepto_pension, 350.0), (concepto_mat, 180.0)):
                existe = db.scalar(
                    select(Receivable.id).where(
                        Receivable.enrollment_id == matricula.id,
                        Receivable.period_id == period.id,
                        Receivable.concept_id == concepto.id,
                    )
                )
                if existe is not None:
                    continue
                if k % 4 == 0:
                    estado, saldo = "pendiente", monto
                elif k % 4 == 1:
                    estado, saldo = "pagado", 0.0
                elif k % 4 == 2:
                    estado, saldo = "pagado" if concepto is concepto_pension else "parcial", 0.0 if concepto is concepto_pension else monto / 2
                else:
                    estado, saldo = "parcial", monto / 2
                cuenta = Receivable(
                    institution_id=INSTITUCION_ID,
                    enrollment_id=matricula.id,
                    period_id=period.id,
                    concept_id=concepto.id,
                    monto_original=monto,
                    saldo=saldo,
                    due_date=date(2026, 10, 15),
                    estado=estado,
                )
                db.add(cuenta)
                db.flush()
                cuentas += 1
                if estado == "pagado" or estado == "parcial":
                    abono = monto - saldo
                    pago = PaymentRecord(
                        institution_id=INSTITUCION_ID,
                        enrollment_id=matricula.id,
                        numero_operacion=f"OP-{k:03d}-{concepto.id}",
                        medio="transferencia" if k % 2 else "efectivo",
                        monto_total=abono,
                        estado="realizado",
                        fecha=datetime(2026, 9, 20, 10, 0),
                    )
                    db.add(pago)
                    db.flush()
                    db.add(PaymentRecordDetail(
                        pago_id=pago.id,
                        cuenta_id=cuenta.id,
                        monto_abono=abono,
                    ))
                    pagos_creados += 1
        print(f"[OK] {cuentas} cuentas + {pagos_creados} pagos con abonos")

        # 12) Beca aplicada a la matrícula 1
        beca = db.scalar(
            select(Scholarship).where(
                Scholarship.institution_id == INSTITUCION_ID,
            ).order_by(Scholarship.id).limit(1)
        )
        if beca is not None:
            beneficio = db.scalar(
                select(StudentBenefit.id).where(
                    StudentBenefit.institution_id == INSTITUCION_ID,
                    StudentBenefit.enrollment_id == matriculas[1].id,
                )
            )
            if beneficio is None:
                db.add(StudentBenefit(
                    institution_id=INSTITUCION_ID,
                    student_id=matriculas[1].student_id,
                    enrollment_id=matriculas[1].id,
                    beca_id=beca.id,
                ))
        print("[OK] Beca aplicada")

        db.commit()
        print()
        print("== Resumen de tablas tocadas ==")
        for tabla in [
            "grade_levels", "subjects", "study_plan_courses", "salons",
            "students", "enrollments", "enrollment_courses",
            "teacher_assignments", "schedules", "class_sessions",
            "student_attendance", "evaluations", "notas",
            "payment_concepts", "cuentas_por_cobrar", "pagos", "pago_detalles",
            "estudiante_beneficios",
        ]:
            n = db.execute(text(f'SELECT count(*) FROM public."{tabla}"')).scalar()
            print(f"    {tabla:<28} {n}")

        # 14) Reparar secuencias para evitar colisiones futuras
        tablas_seq = [
            "grade_levels", "subjects", "study_plans", "study_plan_courses",
            "salons", "students", "enrollments", "enrollment_courses",
            "teacher_assignments", "schedules", "class_sessions",
            "student_attendance", "evaluations", "notas", "payment_concepts",
            "becas_convenios", "estudiante_beneficios", "cuentas_por_cobrar",
            "pagos", "pago_detalles",
        ]
        for tabla in tablas_seq:
            db.execute(text(
                f"SELECT setval(pg_get_serial_sequence('public.\"{tabla}\"', 'id'), "
                f"(SELECT COALESCE(MAX(id), 1) FROM public.\"{tabla}\"), true);"
            ))
        db.commit()
        print("\n[OK] Secuencias reparadas. Revisa http://localhost:5173 con admin/admin123")
    finally:
        db.close()


if __name__ == "__main__":
    main()
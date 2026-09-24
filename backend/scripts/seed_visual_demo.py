"""Datos ilustrativos, aditivos e idempotentes para la instalación local.

Ejecutar desde backend: .venv\\Scripts\\python.exe -m scripts.seed_visual_demo --apply
Sin --apply solo muestra el destino y los conteos; no escribe nada.
"""

import argparse
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.modules.academics.models import AcademicProgram, Salon, StudyPlan, StudyPlanCourse, Subject
from app.modules.attendance.models import ClassSession, StudentAttendance
from app.modules.grades.models import Evaluation, EvaluationType, GradeNote, Subperiod
from app.modules.grades.services import find_or_create_evaluation
from app.modules.institutions.models import AcademicPeriod, GradingScale, Institution, InstitutionConfig
from app.modules.payments.models import (
    PaymentConcept, PaymentRecord, PaymentRecordDetail, Receivable,
    Scholarship, StudentBenefit,
)
from app.modules.schedules.models import Schedule, TeacherAssignment
from app.modules.students.models import Enrollment, EnrollmentCourse, Student


def ensure(db, model, filters: dict, values: dict, counts: dict[str, int]):
    query = select(model)
    for key, value in filters.items():
        query = query.where(getattr(model, key) == value)
    item = db.scalar(query)
    if item is None:
        item = model(**filters, **values)
        db.add(item)
        db.flush()
        counts[model.__tablename__] = counts.get(model.__tablename__, 0) + 1
    return item


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Insertar los registros de demostración')
    parser.add_argument('--institution-id', type=int, help='Institución objetivo si hay más de una')
    args = parser.parse_args()
    with SessionLocal() as db:
        institutions = db.scalars(select(Institution).order_by(Institution.id)).all()
        if not institutions:
            raise SystemExit('No hay instituciones. Inicializa primero la API.')
        if args.institution_id:
            institution = next((item for item in institutions if item.id == args.institution_id), None)
            if institution is None:
                raise SystemExit('La institución indicada no existe.')
        elif len(institutions) == 1:
            institution = institutions[0]
        else:
            raise SystemExit('Hay varias instituciones: indica --institution-id.')
        period = db.scalar(select(AcademicPeriod).where(
            AcademicPeriod.institution_id == institution.id, AcademicPeriod.is_active.is_(True)
        ))
        if period is None:
            raise SystemExit('La institución no tiene un período activo.')
        table_names = [
            'study_plans', 'study_plan_courses', 'enrollment_courses', 'grading_scales',
            'schedules', 'class_sessions', 'student_attendance', 'evaluations', 'notas',
            'payment_concepts', 'cuentas_por_cobrar', 'pagos', 'pago_detalles',
            'becas_convenios', 'estudiante_beneficios',
        ]
        print(f'Institución {institution.id}: {institution.name}; período {period.id}: {period.name}')
        print('Registros actuales:', {name: db.scalar(select(func.count()).select_from(
            next(model for model in [StudyPlan, StudyPlanCourse, EnrollmentCourse, GradingScale,
            Schedule, ClassSession, StudentAttendance, Evaluation, GradeNote, PaymentConcept,
            Receivable, PaymentRecord, PaymentRecordDetail, Scholarship, StudentBenefit]
            if model.__tablename__ == name)
        )) for name in table_names})
        if not args.apply:
            print('Vista previa: ninguna fila modificada. Usa --apply para insertar.')
            return

        counts: dict[str, int] = {}
        try:
            config = db.scalar(select(InstitutionConfig).where(InstitutionConfig.institution_id == institution.id))
            if not db.scalar(select(GradingScale.id).where(GradingScale.institution_id == institution.id)):
                db.add(GradingScale(
                    institution_id=institution.id, name='Escala institucional de demostración',
                    max_value=config.nota_max if config else 20,
                    min_pass_value=config.nota_aprobatoria if config else 11,
                ))
                counts['grading_scales'] = 1

            programs = db.scalars(select(AcademicProgram).where(AcademicProgram.institution_id == institution.id)).all()
            subjects = db.scalars(select(Subject).where(Subject.institution_id == institution.id)).all()
            enrollments = db.scalars(select(Enrollment).join(Student).where(
                Student.institution_id == institution.id, Enrollment.period_id == period.id,
                Enrollment.status == 'activo',
            )).all()
            salons = db.scalars(select(Salon).where(Salon.institution_id == institution.id, Salon.period_id == period.id)).all()
            salon_ids = {item.id for item in salons}
            assignments = db.scalars(select(TeacherAssignment).where(
                TeacherAssignment.institution_id == institution.id,
                TeacherAssignment.is_active.is_(True),
                TeacherAssignment.salon_id.in_(salon_ids),
            )).all() if salon_ids else []

            for program in programs:
                plan = ensure(db, StudyPlan,
                    {'institution_id': institution.id, 'program_id': program.id, 'name': f'Plan demostrativo {period.name}'},
                    {'description': 'Materias del período activo', 'total_credits': 0, 'is_active': True}, counts)
                for position, subject in enumerate((item for item in subjects if item.program_id in (None, program.id)), 1):
                    ensure(db, StudyPlanCourse, {'plan_id': plan.id, 'subject_id': subject.id},
                        {'credits': subject.credits, 'is_required': True, 'order_index': position}, counts)
            for enrollment in enrollments:
                for subject in subjects:
                    if subject.program_id in (None, enrollment.program_id) and subject.grade_id in (None, enrollment.grade_id):
                        ensure(db, EnrollmentCourse,
                            {'enrollment_id': enrollment.id, 'subject_id': subject.id},
                            {'is_required': True, 'credits': subject.credits}, counts)

            weekdays = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes']
            for assignment in assignments:
                existing = db.scalar(select(Schedule).where(Schedule.assignment_id == assignment.id).limit(1))
                if existing is None:
                    continue
                next_day = weekdays[(weekdays.index(existing.day_of_week) + 1) % len(weekdays)] if existing.day_of_week in weekdays else 'lunes'
                ensure(db, Schedule, {'assignment_id': assignment.id, 'day_of_week': next_day}, {
                    'institution_id': institution.id, 'program_id': assignment.program_id,
                    'grade_id': assignment.grade_id, 'section_id': assignment.section_id,
                    'subject_id': assignment.subject_id, 'start_time': existing.start_time,
                    'end_time': existing.end_time, 'classroom': existing.classroom,
                }, counts)

            # El calendario usa sesiones reales, siempre en días que figuran en el horario.
            schedules = db.scalars(select(Schedule).where(Schedule.institution_id == institution.id)).all()
            for schedule in schedules:
                assignment = next((item for item in assignments if item.id == schedule.assignment_id), None)
                if assignment is None or assignment.salon_id is None or schedule.day_of_week not in weekdays:
                    continue
                group = [item for item in enrollments if item.salon_id == assignment.salon_id]
                if not group:
                    continue
                weekday = weekdays.index(schedule.day_of_week)
                days_ago = (date.today().weekday() - weekday) % 7
                latest = date.today() - timedelta(days=days_ago)
                for week in range(4):
                    session_day = latest - timedelta(weeks=week)
                    if not period.start_date <= session_day <= min(period.end_date, date.today()):
                        continue
                    session = ensure(db, ClassSession,
                        {'assignment_id': assignment.id, 'session_date': session_day},
                        {'salon_id': assignment.salon_id, 'start_time': schedule.start_time, 'status': 'dictada'}, counts)
                    for enrollment in group:
                        marker = (enrollment.id * 3 + assignment.id + session_day.day) % 13
                        status = 'ausente' if marker == 0 else 'tardanza' if marker == 1 else 'justificado' if marker == 2 else 'presente'
                        ensure(db, StudentAttendance,
                            {'session_id': session.id, 'enrollment_id': enrollment.id},
                            {'status': status}, counts)

            types = db.scalars(select(EvaluationType).where(EvaluationType.institution_id == institution.id)).all()
            subperiod = db.scalar(select(Subperiod).where(Subperiod.period_id == period.id).order_by(Subperiod.position))
            for assignment in assignments:
                group = [item for item in enrollments if item.salon_id == assignment.salon_id]
                for index, evaluation_type in enumerate((item for item in types if item.code in ('parcial1', 'parcial2', 'parcial3')), 1):
                    evaluation = find_or_create_evaluation(db,
                        institution_id=institution.id, period_id=period.id,
                        subperiod_id=subperiod.id if subperiod else None,
                        subject_id=assignment.subject_id, salon_id=assignment.salon_id,
                        evaluation_type_id=evaluation_type.id)
                    for enrollment in group:
                        score = float(9 + ((enrollment.id * 3 + assignment.id * 2 + index * 5) % 11))
                        ensure(db, GradeNote,
                            {'evaluation_id': evaluation.id, 'enrollment_id': enrollment.id},
                            {'score': score, 'comment': 'Registro ilustrativo'}, counts)

            concepts = [
                ensure(db, PaymentConcept,
                    {'institution_id': institution.id, 'code': 'DEMO-INSCRIPCION'},
                    {'name': 'Inscripción académica', 'default_amount': 180.0, 'is_active': True}, counts),
                ensure(db, PaymentConcept,
                    {'institution_id': institution.id, 'code': 'DEMO-MENSUALIDAD'},
                    {'name': 'Mensualidad académica', 'default_amount': 120.0, 'is_active': True}, counts),
            ]
            benefit = ensure(db, Scholarship,
                {'institution_id': institution.id, 'name': 'Beca de mérito · demostración'},
                {'tipo': 'PORCENTAJE', 'valor': 20.0, 'vigencia_fin': period.end_date, 'is_active': True}, counts)
            if enrollments:
                first = enrollments[0]
                ensure(db, StudentBenefit,
                    {'enrollment_id': first.id, 'beca_id': benefit.id},
                    {'institution_id': institution.id, 'student_id': first.student_id, 'descuento': 0, 'aplicado': True}, counts)
            for enrollment in enrollments:
                for concept_index, concept in enumerate(concepts):
                    existing = db.scalar(select(Receivable.id).where(
                        Receivable.enrollment_id == enrollment.id,
                        Receivable.period_id == period.id,
                        Receivable.concept_id == concept.id))
                    if existing is not None:
                        continue
                    amount = round(concept.default_amount * (0.8 if enrollments and enrollment.id == enrollments[0].id else 1), 2)
                    mode = (enrollment.id + concept_index) % 3
                    paid = amount if mode == 0 else round(amount / 2, 2) if mode == 1 else 0
                    due_date = date.today() + timedelta(days=12 if concept_index == 0 else 25)
                    account = Receivable(
                        institution_id=institution.id, enrollment_id=enrollment.id,
                        period_id=period.id, concept_id=concept.id, monto_original=amount,
                        saldo=round(amount - paid, 2), due_date=due_date,
                        estado='pagado' if paid == amount else 'parcial' if paid else 'pendiente')
                    db.add(account)
                    db.flush()
                    counts['cuentas_por_cobrar'] = counts.get('cuentas_por_cobrar', 0) + 1
                    if paid:
                        receipt = PaymentRecord(
                            institution_id=institution.id, enrollment_id=enrollment.id,
                            numero_operacion=f'DEMO-{account.id:05d}', medio='transferencia',
                            monto_total=paid, estado='realizado', fecha=datetime.now(timezone.utc))
                        db.add(receipt)
                        db.flush()
                        db.add(PaymentRecordDetail(pago_id=receipt.id, cuenta_id=account.id, monto_abono=paid))
                        counts['pagos'] = counts.get('pagos', 0) + 1
                        counts['pago_detalles'] = counts.get('pago_detalles', 0) + 1

            db.commit()
            print('Nuevos registros:', counts)
        except Exception:
            db.rollback()
            raise


if __name__ == '__main__':
    main()

"""Alcance de datos por usuario para evitar exposición entre roles."""

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.modules.auth.models import User
from app.modules.people.models import Guardian, StudentGuardian, Teacher
from app.modules.schedules.models import TeacherAssignment
from app.modules.students.models import Enrollment, Student


def scoped_student_ids(db: Session, user: User) -> list[int] | None:
    """IDs visibles. None significa acceso administrativo sin recorte adicional."""
    if user.role_code in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return None
    if user.role_code == "ESTUDIANTE":
        return list(db.scalars(select(Student.id).where(Student.user_id == user.id)).all())
    if user.role_code == "APODERADO":
        guardian_id = db.scalar(select(Guardian.id).where(Guardian.user_id == user.id))
        if guardian_id is None:
            return []
        return list(db.scalars(
            select(StudentGuardian.student_id).where(StudentGuardian.guardian_id == guardian_id)
        ).all())
    if user.role_code == "DOCENTE":
        teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
        if teacher_id is None:
            return []
        assignments = db.scalars(
            select(TeacherAssignment).where(
                TeacherAssignment.teacher_id == teacher_id,
                TeacherAssignment.is_active.is_(True),
            )
        ).all()
        conditions = []
        for assignment in assignments:
            if assignment.salon_id is not None:
                conditions.append(Enrollment.salon_id == assignment.salon_id)
            else:
                condition = Enrollment.grade_id == assignment.grade_id
                if assignment.section_id is not None:
                    condition = condition & (Enrollment.section_id == assignment.section_id)
                conditions.append(condition)
        if not conditions:
            return []
        return list(db.scalars(select(Enrollment.student_id).where(or_(*conditions)).distinct()).all())
    return []


def scoped_enrollment_ids(db: Session, user: User) -> list[int] | None:
    student_ids = scoped_student_ids(db, user)
    if student_ids is None:
        return None
    if not student_ids:
        return []
    return list(db.scalars(
        select(Enrollment.id).where(Enrollment.student_id.in_(student_ids))
    ).all())


def scoped_salon_ids(db: Session, user: User) -> list[int] | None:
    if user.role_code in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return None
    if user.role_code == "DOCENTE":
        teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
        if teacher_id is None:
            return []
        return list(db.scalars(
            select(TeacherAssignment.salon_id)
            .where(
                TeacherAssignment.teacher_id == teacher_id,
                TeacherAssignment.salon_id.is_not(None),
                TeacherAssignment.is_active.is_(True),
            )
            .distinct()
        ).all())
    enrollment_ids = scoped_enrollment_ids(db, user)
    if not enrollment_ids:
        return []
    return list(db.scalars(
        select(Enrollment.salon_id)
        .where(Enrollment.id.in_(enrollment_ids), Enrollment.salon_id.is_not(None))
        .distinct()
    ).all())


def scoped_subject_ids(db: Session, user: User) -> list[int] | None:
    if user.role_code in ("SUPERADMIN", "ADMIN_INSTITUCION", "ESTUDIANTE", "APODERADO"):
        return None
    if user.role_code != "DOCENTE":
        return []
    teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
    if teacher_id is None:
        return []
    return list(db.scalars(
        select(TeacherAssignment.subject_id)
        .where(
            TeacherAssignment.teacher_id == teacher_id,
            TeacherAssignment.is_active.is_(True),
        )
        .distinct()
    ).all())


def can_access_student(db: Session, user: User, student_id: int) -> bool:
    ids = scoped_student_ids(db, user)
    return ids is None or student_id in ids


def can_access_enrollment(db: Session, user: User, enrollment_id: int) -> bool:
    ids = scoped_enrollment_ids(db, user)
    return ids is None or enrollment_id in ids


def can_manage_enrollment_subject(
    db: Session,
    user: User,
    enrollment_id: int,
    subject_id: int,
) -> bool:
    """Valida la pareja exacta estudiante-curso que puede calificar un docente."""
    if user.role_code in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return True
    if user.role_code != "DOCENTE":
        return False
    teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
    enrollment = db.get(Enrollment, enrollment_id)
    if teacher_id is None or enrollment is None:
        return False
    group_conditions = []
    if enrollment.salon_id is not None:
        group_conditions.append(TeacherAssignment.salon_id == enrollment.salon_id)
    group_conditions.append(
        and_(
            TeacherAssignment.salon_id.is_(None),
            TeacherAssignment.program_id == enrollment.program_id,
            TeacherAssignment.grade_id == enrollment.grade_id,
            or_(
                TeacherAssignment.section_id.is_(None),
                TeacherAssignment.section_id == enrollment.section_id,
            ),
        )
    )
    assignment_id = db.scalar(
        select(TeacherAssignment.id)
        .where(
            TeacherAssignment.teacher_id == teacher_id,
            TeacherAssignment.subject_id == subject_id,
            TeacherAssignment.is_active.is_(True),
            or_(
                TeacherAssignment.period_id.is_(None),
                TeacherAssignment.period_id == enrollment.period_id,
            ),
            or_(*group_conditions),
        )
        .limit(1)
    )
    return assignment_id is not None


def can_manage_salon_subject(
    db: Session,
    user: User,
    salon_id: int,
    subject_id: int,
) -> bool:
    """Valida que el docente dicte la materia en ese salón concreto."""
    if user.role_code in ("SUPERADMIN", "ADMIN_INSTITUCION"):
        return True
    if user.role_code != "DOCENTE":
        return False
    teacher_id = db.scalar(select(Teacher.id).where(Teacher.user_id == user.id))
    if teacher_id is None:
        return False
    assignment_id = db.scalar(
        select(TeacherAssignment.id)
        .where(
            TeacherAssignment.teacher_id == teacher_id,
            TeacherAssignment.subject_id == subject_id,
            TeacherAssignment.salon_id == salon_id,
            TeacherAssignment.is_active.is_(True),
        )
        .limit(1)
    )
    return assignment_id is not None

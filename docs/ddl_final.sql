-- ============================================================================
-- SYSACADEMIC - SCRIPT DDL FINAL (generado desde los modelos, Fase I)
-- Equivalente al SQL de la propuesta de tesis (docs/modelo_bd_propuesto.sql).
-- Los nombres de tabla/columna son los reales de la aplicacion; la propuesta
-- usa la traduccion al espanol (matricula/enrollments, etc.).
-- ============================================================================
BEGIN;

CREATE TABLE institutions (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	type VARCHAR(20) NOT NULL, 
	acronym VARCHAR(20), 
	ruc VARCHAR(20), 
	address VARCHAR(300), 
	phone VARCHAR(30), 
	email VARCHAR(120), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (ruc)
);

CREATE TABLE permissions (
	id SERIAL NOT NULL, 
	code VARCHAR(80) NOT NULL, 
	module VARCHAR(50) NOT NULL, 
	description VARCHAR(200), 
	PRIMARY KEY (id)
);

CREATE TABLE persons (
	id SERIAL NOT NULL, 
	document_type VARCHAR(20) NOT NULL, 
	document_number VARCHAR(30) NOT NULL, 
	first_name VARCHAR(100) NOT NULL, 
	last_name VARCHAR(100) NOT NULL, 
	birth_date DATE, 
	gender VARCHAR(20), 
	phone VARCHAR(30), 
	email VARCHAR(150), 
	address VARCHAR(250), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_person_document UNIQUE (document_type, document_number)
);

CREATE TABLE roles (
	id SERIAL NOT NULL, 
	code VARCHAR(50) NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	description VARCHAR(250), 
	is_system BOOLEAN NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE academic_periods (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	period_type VARCHAR(20) NOT NULL, 
	start_date DATE NOT NULL, 
	end_date DATE NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE academic_programs (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	code VARCHAR(20), 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE becas_convenios (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	tipo VARCHAR(20) NOT NULL, 
	valor FLOAT NOT NULL, 
	vigencia_fin DATE, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE classrooms (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(60) NOT NULL, 
	capacity INTEGER NOT NULL, 
	notes VARCHAR(250), 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE configuracion_institucion (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	nota_min FLOAT NOT NULL, 
	nota_max FLOAT NOT NULL, 
	nota_aprobatoria FLOAT NOT NULL, 
	tipo_periodo VARCHAR(20) NOT NULL, 
	moneda VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_config_institution UNIQUE (institution_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE evaluation_types (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	code VARCHAR(20) NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	weight FLOAT NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_evaluation_type_institution_code UNIQUE (institution_id, code), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE grading_scales (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	max_value FLOAT NOT NULL, 
	min_pass_value FLOAT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE payment_concepts (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	code VARCHAR(20) NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	default_amount FLOAT NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_concept_code UNIQUE (institution_id, code), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE
);

CREATE TABLE role_permissions (
	role_id INTEGER NOT NULL, 
	permission_id INTEGER NOT NULL, 
	assigned_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (role_id, permission_id), 
	FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE CASCADE, 
	FOREIGN KEY(permission_id) REFERENCES permissions (id) ON DELETE CASCADE
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	institution_id INTEGER, 
	person_id INTEGER, 
	role_id INTEGER, 
	username VARCHAR(50) NOT NULL, 
	email VARCHAR(120) NOT NULL, 
	full_name VARCHAR(150) NOT NULL, 
	hashed_password VARCHAR(255) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE RESTRICT, 
	UNIQUE (person_id), 
	FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE RESTRICT, 
	FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE RESTRICT
);

CREATE TABLE auditoria (
	id SERIAL NOT NULL, 
	institution_id INTEGER, 
	user_id INTEGER, 
	username VARCHAR(80), 
	tabla VARCHAR(60) NOT NULL, 
	operacion VARCHAR(10) NOT NULL, 
	registro_id BIGINT, 
	detalle JSONB, 
	fecha TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE grade_levels (
	id SERIAL NOT NULL, 
	program_id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	order_index INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE CASCADE
);

CREATE TABLE guardians (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	person_id INTEGER NOT NULL, 
	user_id INTEGER, 
	occupation VARCHAR(120), 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE RESTRICT, 
	UNIQUE (person_id), 
	FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE RESTRICT, 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE students (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	person_id INTEGER, 
	user_id INTEGER, 
	first_name VARCHAR(80) NOT NULL, 
	last_name VARCHAR(80) NOT NULL, 
	document_type VARCHAR(20) NOT NULL, 
	document_number VARCHAR(20) NOT NULL, 
	birth_date DATE, 
	gender VARCHAR(20), 
	address VARCHAR(300), 
	phone VARCHAR(30), 
	email VARCHAR(120), 
	representative_name VARCHAR(150), 
	representative_phone VARCHAR(30), 
	representative_email VARCHAR(120), 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_student_document UNIQUE (institution_id, document_type, document_number), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE RESTRICT, 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE study_plans (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	program_id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	description VARCHAR(300), 
	total_credits INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE CASCADE
);

CREATE TABLE subperiods (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	period_id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	position INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	is_closed BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_subperiod_period_position UNIQUE (period_id, position), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE CASCADE
);

CREATE TABLE teachers (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	person_id INTEGER NOT NULL, 
	user_id INTEGER, 
	code VARCHAR(30) NOT NULL, 
	specialty VARCHAR(150), 
	hire_date DATE, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_teacher_institution_code UNIQUE (institution_id, code), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE RESTRICT, 
	UNIQUE (person_id), 
	FOREIGN KEY(person_id) REFERENCES persons (id) ON DELETE RESTRICT, 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE RESTRICT
);

CREATE TABLE sections (
	id SERIAL NOT NULL, 
	grade_id INTEGER NOT NULL, 
	name VARCHAR(30) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE CASCADE
);

CREATE TABLE student_guardians (
	student_id INTEGER NOT NULL, 
	guardian_id INTEGER NOT NULL, 
	relationship VARCHAR(40) NOT NULL, 
	is_primary_contact BOOLEAN NOT NULL, 
	authorized_pickup BOOLEAN NOT NULL, 
	PRIMARY KEY (student_id, guardian_id), 
	FOREIGN KEY(student_id) REFERENCES students (id) ON DELETE CASCADE, 
	FOREIGN KEY(guardian_id) REFERENCES guardians (id) ON DELETE CASCADE
);

CREATE TABLE subjects (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	program_id INTEGER, 
	grade_id INTEGER, 
	name VARCHAR(150) NOT NULL, 
	code VARCHAR(20), 
	credits INTEGER NOT NULL, 
	weekly_hours FLOAT NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE SET NULL, 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE SET NULL
);

CREATE TABLE salons (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	period_id INTEGER NOT NULL, 
	grade_id INTEGER NOT NULL, 
	section_id INTEGER, 
	classroom_id INTEGER, 
	shift VARCHAR(20), 
	capacity INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_salon_period_grade_section UNIQUE (period_id, grade_id, section_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE RESTRICT, 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE RESTRICT, 
	FOREIGN KEY(section_id) REFERENCES sections (id) ON DELETE SET NULL, 
	FOREIGN KEY(classroom_id) REFERENCES classrooms (id) ON DELETE SET NULL
);

CREATE TABLE study_plan_courses (
	id SERIAL NOT NULL, 
	plan_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	credits INTEGER, 
	is_required BOOLEAN NOT NULL, 
	order_index INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_plan_course_subject UNIQUE (plan_id, subject_id), 
	FOREIGN KEY(plan_id) REFERENCES study_plans (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE RESTRICT
);

CREATE TABLE enrollments (
	id SERIAL NOT NULL, 
	student_id INTEGER NOT NULL, 
	period_id INTEGER NOT NULL, 
	program_id INTEGER NOT NULL, 
	grade_id INTEGER NOT NULL, 
	section_id INTEGER, 
	salon_id INTEGER, 
	status VARCHAR(20) NOT NULL, 
	enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_enrollment_student_period UNIQUE (student_id, period_id), 
	FOREIGN KEY(student_id) REFERENCES students (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE RESTRICT, 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE RESTRICT, 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE RESTRICT, 
	FOREIGN KEY(section_id) REFERENCES sections (id) ON DELETE RESTRICT, 
	FOREIGN KEY(salon_id) REFERENCES salons (id) ON DELETE RESTRICT
);

CREATE TABLE evaluations (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	period_id INTEGER, 
	subperiod_id INTEGER, 
	subject_id INTEGER NOT NULL, 
	salon_id INTEGER, 
	evaluation_type_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_evaluation_group UNIQUE (period_id, subject_id, salon_id, evaluation_type_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE SET NULL, 
	FOREIGN KEY(subperiod_id) REFERENCES subperiods (id) ON DELETE SET NULL, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE RESTRICT, 
	FOREIGN KEY(salon_id) REFERENCES salons (id) ON DELETE SET NULL, 
	FOREIGN KEY(evaluation_type_id) REFERENCES evaluation_types (id) ON DELETE RESTRICT
);

CREATE TABLE salon_waitlist (
	id SERIAL NOT NULL, 
	salon_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	position INTEGER NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	requested_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_waitlist_salon_student UNIQUE (salon_id, student_id), 
	FOREIGN KEY(salon_id) REFERENCES salons (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES students (id) ON DELETE CASCADE
);

CREATE TABLE teacher_assignments (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	period_id INTEGER, 
	teacher_id INTEGER, 
	subject_id INTEGER NOT NULL, 
	program_id INTEGER NOT NULL, 
	grade_id INTEGER NOT NULL, 
	section_id INTEGER, 
	salon_id INTEGER, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_teacher_assignment_group UNIQUE (period_id, teacher_id, subject_id, program_id, grade_id, section_id, salon_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE SET NULL, 
	FOREIGN KEY(teacher_id) REFERENCES teachers (id) ON DELETE SET NULL, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE RESTRICT, 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE RESTRICT, 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE RESTRICT, 
	FOREIGN KEY(section_id) REFERENCES sections (id) ON DELETE SET NULL, 
	FOREIGN KEY(salon_id) REFERENCES salons (id) ON DELETE SET NULL
);

CREATE TABLE attendance (
	id SERIAL NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	date DATE NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_attendance_enrollment_date UNIQUE (enrollment_id, date), 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
);

CREATE TABLE class_sessions (
	id SERIAL NOT NULL, 
	assignment_id INTEGER, 
	salon_id INTEGER, 
	session_date DATE NOT NULL, 
	start_time TIME WITHOUT TIME ZONE, 
	status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_session_assignment_date UNIQUE (assignment_id, session_date), 
	FOREIGN KEY(assignment_id) REFERENCES teacher_assignments (id) ON DELETE CASCADE, 
	FOREIGN KEY(salon_id) REFERENCES salons (id) ON DELETE SET NULL
);

CREATE TABLE cuentas_por_cobrar (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	period_id INTEGER NOT NULL, 
	concept_id INTEGER NOT NULL, 
	monto_original FLOAT NOT NULL, 
	saldo FLOAT NOT NULL, 
	due_date DATE, 
	estado VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_cuenta_enrollment_concept_period UNIQUE (enrollment_id, concept_id, period_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE RESTRICT, 
	FOREIGN KEY(concept_id) REFERENCES payment_concepts (id) ON DELETE RESTRICT
);

CREATE TABLE enrollment_courses (
	id SERIAL NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	is_required BOOLEAN NOT NULL, 
	credits INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_enrollment_course_subject UNIQUE (enrollment_id, subject_id), 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE RESTRICT
);

CREATE TABLE estudiante_beneficios (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	student_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	beca_id INTEGER NOT NULL, 
	descuento FLOAT NOT NULL, 
	aplicado BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_beneficio_enrollment_beca UNIQUE (enrollment_id, beca_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(student_id) REFERENCES students (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE, 
	FOREIGN KEY(beca_id) REFERENCES becas_convenios (id) ON DELETE RESTRICT
);

CREATE TABLE expedientes_egreso (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	tipo VARCHAR(20) NOT NULL, 
	fecha DATE NOT NULL, 
	promedio_final FLOAT, 
	creditos_aprobados INTEGER NOT NULL, 
	motivo VARCHAR(300), 
	creado_en TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_expediente_enrollment UNIQUE (enrollment_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
);

CREATE TABLE grades (
	id SERIAL NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	subject_id INTEGER NOT NULL, 
	partial_one FLOAT, 
	partial_two FLOAT, 
	partial_three FLOAT, 
	final_note FLOAT, 
	comment VARCHAR(300), 
	recorded_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_grade_enrollment_subject UNIQUE (enrollment_id, subject_id), 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE
);

CREATE TABLE notas (
	id SERIAL NOT NULL, 
	evaluation_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	score FLOAT, 
	comment VARCHAR(300), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_nota_evaluation_enrollment UNIQUE (evaluation_id, enrollment_id), 
	FOREIGN KEY(evaluation_id) REFERENCES evaluations (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
);

CREATE TABLE pagos (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	numero_operacion VARCHAR(80), 
	medio VARCHAR(20) NOT NULL, 
	monto_total FLOAT NOT NULL, 
	estado VARCHAR(20) NOT NULL, 
	fecha TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
);

CREATE TABLE payments (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	period_id INTEGER NOT NULL, 
	concept_id INTEGER NOT NULL, 
	amount FLOAT NOT NULL, 
	due_date DATE, 
	status VARCHAR(20) NOT NULL, 
	paid_amount FLOAT NOT NULL, 
	payment_method VARCHAR(20), 
	reference VARCHAR(80), 
	paid_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_payment_enrollment_concept_period UNIQUE (enrollment_id, concept_id, period_id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE, 
	FOREIGN KEY(period_id) REFERENCES academic_periods (id) ON DELETE RESTRICT, 
	FOREIGN KEY(concept_id) REFERENCES payment_concepts (id) ON DELETE RESTRICT
);

CREATE TABLE schedules (
	id SERIAL NOT NULL, 
	institution_id INTEGER NOT NULL, 
	program_id INTEGER NOT NULL, 
	grade_id INTEGER NOT NULL, 
	section_id INTEGER, 
	subject_id INTEGER NOT NULL, 
	teacher_user_id INTEGER, 
	assignment_id INTEGER, 
	day_of_week VARCHAR(10) NOT NULL, 
	start_time TIME WITHOUT TIME ZONE NOT NULL, 
	end_time TIME WITHOUT TIME ZONE NOT NULL, 
	classroom VARCHAR(50), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(institution_id) REFERENCES institutions (id) ON DELETE CASCADE, 
	FOREIGN KEY(program_id) REFERENCES academic_programs (id) ON DELETE CASCADE, 
	FOREIGN KEY(grade_id) REFERENCES grade_levels (id) ON DELETE CASCADE, 
	FOREIGN KEY(section_id) REFERENCES sections (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE, 
	FOREIGN KEY(teacher_user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(assignment_id) REFERENCES teacher_assignments (id) ON DELETE SET NULL
);

CREATE TABLE pago_detalles (
	id SERIAL NOT NULL, 
	pago_id INTEGER NOT NULL, 
	cuenta_id INTEGER NOT NULL, 
	monto_abono FLOAT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(pago_id) REFERENCES pagos (id) ON DELETE CASCADE, 
	FOREIGN KEY(cuenta_id) REFERENCES cuentas_por_cobrar (id) ON DELETE CASCADE
);

CREATE TABLE student_attendance (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	enrollment_id INTEGER NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_attendance_session_enrollment UNIQUE (session_id, enrollment_id), 
	FOREIGN KEY(session_id) REFERENCES class_sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
);

COMMIT;

-- ============================================================================
-- PROCEDIMIENTOS Y TRIGGERS (Fase I) - equivalencias del SQL de la tesis
-- sp_solicitar_matricula, sp_registrar_asistencia,
-- fn_validar_asistencia_estudiante + trigger, fn_aplicar_pago_cuenta,
-- sp_registrar_pago y sp_cerrar_subperiodo.
-- ============================================================================

CREATE OR REPLACE FUNCTION sp_solicitar_matricula(
        p_salon_id INTEGER,
        p_estudiante_id INTEGER
    ) RETURNS TABLE (creada BOOLEAN, mensaje TEXT, posicion INTEGER) AS $$
    DECLARE
        v_capacidad INTEGER;
        v_ocupados  INTEGER;
        v_activo    BOOLEAN;
        v_max       INTEGER;
    BEGIN
        SELECT capacity, is_active INTO v_capacidad, v_activo
          FROM salons WHERE id = p_salon_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Salon no encontrado';
        END IF;
        IF NOT v_activo THEN
            RAISE EXCEPTION 'El salon esta inactivo';
        END IF;

        SELECT count(*) INTO v_ocupados FROM enrollments
         WHERE salon_id = p_salon_id AND status = 'activo';

        IF v_ocupados < v_capacidad THEN
            RETURN QUERY SELECT TRUE::BOOLEAN, 'Matriculado con cupo'::TEXT, 0;
            RETURN;
        END IF;

        SELECT COALESCE(MAX(position), 0) + 1 INTO v_max
          FROM salon_waitlist WHERE salon_id = p_salon_id;
        INSERT INTO salon_waitlist (salon_id, student_id, position, status, requested_at)
        VALUES (p_salon_id, p_estudiante_id, v_max, 'esperando', now());

        RETURN QUERY SELECT FALSE::BOOLEAN, 'En lista de espera'::TEXT, v_max;
        RETURN;
    END;
    $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_validar_asistencia_estudiante()
    RETURNS TRIGGER AS $$
    DECLARE
        v_salon_sesion    INTEGER;
        v_salon_matricula INTEGER;
    BEGIN
        SELECT salon_id INTO v_salon_sesion FROM class_sessions WHERE id = NEW.session_id;
        SELECT salon_id INTO v_salon_matricula FROM enrollments WHERE id = NEW.enrollment_id;

        -- Si la sesión tiene salón, el estudiante debe pertenecerle.
        IF v_salon_sesion IS NOT NULL
           AND (v_salon_matricula IS NULL OR v_salon_matricula <> v_salon_sesion) THEN
            RAISE EXCEPTION 'El estudiante no pertenece al salon de la sesion';
        END IF;
        RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER tg_validar_asistencia_estudiante
        BEFORE INSERT OR UPDATE ON student_attendance
        FOR EACH ROW EXECUTE FUNCTION fn_validar_asistencia_estudiante();

CREATE OR REPLACE FUNCTION sp_registrar_asistencia(
        p_sesion_id INTEGER,
        p_matricula_id INTEGER,
        p_estado VARCHAR(20)
    ) RETURNS INTEGER AS $$
    DECLARE v_id INTEGER;
    BEGIN
        INSERT INTO student_attendance (session_id, enrollment_id, status, created_at)
        VALUES (p_sesion_id, p_matricula_id, p_estado, now())
        ON CONFLICT (session_id, enrollment_id)
        DO UPDATE SET status = EXCLUDED.status
        RETURNING id INTO v_id;
        RETURN v_id;
    END;
    $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_aplicar_pago_cuenta(
        p_cuenta_id INTEGER,
        p_monto     NUMERIC(10,2)
    ) RETURNS VOID AS $$
    DECLARE
        v_saldo NUMERIC(10,2);
    BEGIN
        SELECT saldo INTO v_saldo FROM cuentas_por_cobrar WHERE id = p_cuenta_id
          FOR UPDATE;
        IF v_saldo IS NULL THEN
            RAISE EXCEPTION 'Cuenta no encontrada';
        END IF;
        IF p_monto > v_saldo THEN
            RAISE EXCEPTION 'El monto excede el saldo de la cuenta';
        END IF;
        UPDATE cuentas_por_cobrar
           SET saldo = saldo - p_monto,
               estado = CASE WHEN saldo - p_monto <= 0 THEN 'pagado'
                             ELSE 'parcial' END
         WHERE id = p_cuenta_id;
    END;
    $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sp_registrar_pago(
        p_institucion_id  INTEGER,
        p_matricula_id    INTEGER,
        p_cuenta_id       INTEGER,
        p_monto           NUMERIC(10,2),
        p_medio           VARCHAR(20),
        p_numero_operacion VARCHAR(80)
    ) RETURNS TABLE (pago_id INTEGER, saldo_restante NUMERIC, estado VARCHAR) AS $$
    DECLARE
        v_pago_id INTEGER;
    BEGIN
        -- Valida el saldo (FOR UPDATE) y aplica el abono.
        PERFORM fn_aplicar_pago_cuenta(p_cuenta_id, p_monto);

        INSERT INTO pagos (institution_id, enrollment_id, numero_operacion,
                           medio, monto_total, estado, fecha)
        VALUES (p_institucion_id, p_matricula_id, p_numero_operacion,
                p_medio, p_monto, 'realizado', now())
        RETURNING id INTO v_pago_id;

        INSERT INTO pago_detalles (pago_id, cuenta_id, monto_abono)
        VALUES (v_pago_id, p_cuenta_id, p_monto);

        RETURN QUERY
            SELECT v_pago_id, c.saldo::NUMERIC, c.estado::VARCHAR
              FROM cuentas_por_cobrar c WHERE c.id = p_cuenta_id;
    END;
    $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sp_cerrar_subperiodo(p_subperiodo_id INTEGER)
    RETURNS VOID AS $$
    BEGIN
        UPDATE subperiods
           SET is_closed = TRUE, is_active = FALSE
         WHERE id = p_subperiodo_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Subperiodo no encontrado';
        END IF;
    END;
    $$ LANGUAGE plpgsql;

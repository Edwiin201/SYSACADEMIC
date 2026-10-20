--
-- PostgreSQL database dump
--

\restrict 0mqjJ6gZfdO32upxBpoCSYwF7nCpbCz84Z4lIOr1XCklgDh97w6ei8L0CNc88Zk

-- Dumped from database version 17.10
-- Dumped by pg_dump version 17.10

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: fn_aplicar_pago_cuenta(integer, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_aplicar_pago_cuenta(p_cuenta_id integer, p_monto numeric) RETURNS void
    LANGUAGE plpgsql
    AS $$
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
    $$;


--
-- Name: fn_validar_asistencia_estudiante(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_validar_asistencia_estudiante() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
    $$;


--
-- Name: sp_cerrar_subperiodo(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sp_cerrar_subperiodo(p_subperiodo_id integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
    BEGIN
        UPDATE subperiods
           SET is_closed = TRUE, is_active = FALSE
         WHERE id = p_subperiodo_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Subperiodo no encontrado';
        END IF;
    END;
    $$;


--
-- Name: sp_registrar_asistencia(integer, integer, character varying); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sp_registrar_asistencia(p_sesion_id integer, p_matricula_id integer, p_estado character varying) RETURNS integer
    LANGUAGE plpgsql
    AS $$
    DECLARE v_id INTEGER;
    BEGIN
        INSERT INTO student_attendance (session_id, enrollment_id, status, created_at)
        VALUES (p_sesion_id, p_matricula_id, p_estado, now())
        ON CONFLICT (session_id, enrollment_id)
        DO UPDATE SET status = EXCLUDED.status
        RETURNING id INTO v_id;
        RETURN v_id;
    END;
    $$;


--
-- Name: sp_registrar_pago(integer, integer, integer, numeric, character varying, character varying); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sp_registrar_pago(p_institucion_id integer, p_matricula_id integer, p_cuenta_id integer, p_monto numeric, p_medio character varying, p_numero_operacion character varying) RETURNS TABLE(pago_id integer, saldo_restante numeric, estado character varying)
    LANGUAGE plpgsql
    AS $$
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
    $$;


--
-- Name: sp_solicitar_matricula(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sp_solicitar_matricula(p_salon_id integer, p_estudiante_id integer) RETURNS TABLE(creada boolean, mensaje text, posicion integer)
    LANGUAGE plpgsql
    AS $$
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
    $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: academic_periods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academic_periods (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    name character varying(80) NOT NULL,
    period_type character varying(20) NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: academic_periods_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.academic_periods_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: academic_periods_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.academic_periods_id_seq OWNED BY public.academic_periods.id;


--
-- Name: academic_programs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.academic_programs (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    name character varying(150) NOT NULL,
    kind character varying(20) NOT NULL,
    code character varying(20),
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: academic_programs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.academic_programs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: academic_programs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.academic_programs_id_seq OWNED BY public.academic_programs.id;


--
-- Name: attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attendance (
    id integer NOT NULL,
    enrollment_id integer NOT NULL,
    date date NOT NULL,
    status character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.attendance_id_seq OWNED BY public.attendance.id;


--
-- Name: auditoria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auditoria (
    id integer NOT NULL,
    institution_id integer,
    user_id integer,
    username character varying(80),
    tabla character varying(60) NOT NULL,
    operacion character varying(10) NOT NULL,
    registro_id bigint,
    detalle jsonb,
    fecha timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auditoria_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.auditoria_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: auditoria_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.auditoria_id_seq OWNED BY public.auditoria.id;


--
-- Name: becas_convenios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.becas_convenios (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    name character varying(120) NOT NULL,
    tipo character varying(20) NOT NULL,
    valor double precision NOT NULL,
    vigencia_fin date,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: becas_convenios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.becas_convenios_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: becas_convenios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.becas_convenios_id_seq OWNED BY public.becas_convenios.id;


--
-- Name: class_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_sessions (
    id integer NOT NULL,
    assignment_id integer,
    salon_id integer,
    session_date date NOT NULL,
    start_time time without time zone,
    status character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: class_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.class_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: class_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.class_sessions_id_seq OWNED BY public.class_sessions.id;


--
-- Name: classrooms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.classrooms (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    name character varying(60) NOT NULL,
    capacity integer NOT NULL,
    notes character varying(250),
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: classrooms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.classrooms_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: classrooms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.classrooms_id_seq OWNED BY public.classrooms.id;


--
-- Name: configuracion_institucion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.configuracion_institucion (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    nota_min double precision NOT NULL,
    nota_max double precision NOT NULL,
    nota_aprobatoria double precision NOT NULL,
    tipo_periodo character varying(20) NOT NULL,
    moneda character varying(10) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: configuracion_institucion_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.configuracion_institucion_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: configuracion_institucion_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.configuracion_institucion_id_seq OWNED BY public.configuracion_institucion.id;


--
-- Name: cuentas_por_cobrar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cuentas_por_cobrar (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    period_id integer NOT NULL,
    concept_id integer NOT NULL,
    monto_original double precision NOT NULL,
    saldo double precision NOT NULL,
    due_date date,
    estado character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cuentas_por_cobrar_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cuentas_por_cobrar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cuentas_por_cobrar_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cuentas_por_cobrar_id_seq OWNED BY public.cuentas_por_cobrar.id;


--
-- Name: enrollment_courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollment_courses (
    id integer NOT NULL,
    enrollment_id integer NOT NULL,
    subject_id integer NOT NULL,
    is_required boolean NOT NULL,
    credits integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: enrollment_courses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.enrollment_courses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: enrollment_courses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.enrollment_courses_id_seq OWNED BY public.enrollment_courses.id;


--
-- Name: enrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.enrollments (
    id integer NOT NULL,
    student_id integer NOT NULL,
    period_id integer NOT NULL,
    program_id integer NOT NULL,
    grade_id integer NOT NULL,
    section_id integer,
    status character varying(20) NOT NULL,
    enrolled_at timestamp with time zone DEFAULT now() NOT NULL,
    salon_id bigint
);


--
-- Name: enrollments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.enrollments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: enrollments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.enrollments_id_seq OWNED BY public.enrollments.id;


--
-- Name: estudiante_beneficios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estudiante_beneficios (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    student_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    beca_id integer NOT NULL,
    descuento double precision NOT NULL,
    aplicado boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: estudiante_beneficios_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.estudiante_beneficios_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: estudiante_beneficios_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.estudiante_beneficios_id_seq OWNED BY public.estudiante_beneficios.id;


--
-- Name: evaluation_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evaluation_types (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(80) NOT NULL,
    weight double precision NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: evaluation_types_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.evaluation_types_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: evaluation_types_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.evaluation_types_id_seq OWNED BY public.evaluation_types.id;


--
-- Name: evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.evaluations (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    period_id integer,
    subperiod_id integer,
    subject_id integer NOT NULL,
    salon_id integer,
    evaluation_type_id integer NOT NULL,
    name character varying(120) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: evaluations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.evaluations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: evaluations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.evaluations_id_seq OWNED BY public.evaluations.id;


--
-- Name: expedientes_egreso; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expedientes_egreso (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    tipo character varying(20) NOT NULL,
    fecha date NOT NULL,
    promedio_final double precision,
    creditos_aprobados integer NOT NULL,
    motivo character varying(300),
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: expedientes_egreso_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.expedientes_egreso_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: expedientes_egreso_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.expedientes_egreso_id_seq OWNED BY public.expedientes_egreso.id;


--
-- Name: grade_levels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.grade_levels (
    id integer NOT NULL,
    program_id integer NOT NULL,
    name character varying(80) NOT NULL,
    order_index integer NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: grade_levels_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.grade_levels_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: grade_levels_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.grade_levels_id_seq OWNED BY public.grade_levels.id;


--
-- Name: grading_scales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.grading_scales (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    name character varying(80) NOT NULL,
    max_value double precision NOT NULL,
    min_pass_value double precision NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: grading_scales_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.grading_scales_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: grading_scales_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.grading_scales_id_seq OWNED BY public.grading_scales.id;


--
-- Name: guardians; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guardians (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    person_id integer NOT NULL,
    user_id integer,
    occupation character varying(120),
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: guardians_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.guardians_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: guardians_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.guardians_id_seq OWNED BY public.guardians.id;


--
-- Name: institutions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.institutions (
    id integer NOT NULL,
    name character varying(200) NOT NULL,
    type character varying(20) NOT NULL,
    acronym character varying(20),
    ruc character varying(20),
    address character varying(300),
    phone character varying(30),
    email character varying(120),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: institutions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.institutions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: institutions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.institutions_id_seq OWNED BY public.institutions.id;


--
-- Name: notas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notas (
    id integer NOT NULL,
    evaluation_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    score double precision,
    comment character varying(300),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notas_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.notas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notas_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.notas_id_seq OWNED BY public.notas.id;


--
-- Name: pago_detalles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pago_detalles (
    id integer NOT NULL,
    pago_id integer NOT NULL,
    cuenta_id integer NOT NULL,
    monto_abono double precision NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pago_detalles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pago_detalles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pago_detalles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pago_detalles_id_seq OWNED BY public.pago_detalles.id;


--
-- Name: pagos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    numero_operacion character varying(80),
    medio character varying(20) NOT NULL,
    monto_total double precision NOT NULL,
    estado character varying(20) NOT NULL,
    fecha timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pagos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pagos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pagos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pagos_id_seq OWNED BY public.pagos.id;


--
-- Name: payment_concepts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_concepts (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    code character varying(20) NOT NULL,
    name character varying(100) NOT NULL,
    default_amount double precision NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payment_concepts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payment_concepts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payment_concepts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payment_concepts_id_seq OWNED BY public.payment_concepts.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    period_id integer NOT NULL,
    concept_id integer NOT NULL,
    amount double precision NOT NULL,
    due_date date,
    status character varying(20) NOT NULL,
    paid_amount double precision NOT NULL,
    payment_method character varying(20),
    reference character varying(80),
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id integer NOT NULL,
    code character varying(80) NOT NULL,
    module character varying(50) NOT NULL,
    description character varying(200)
);


--
-- Name: permissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.permissions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: permissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.permissions_id_seq OWNED BY public.permissions.id;


--
-- Name: persons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.persons (
    id integer NOT NULL,
    document_type character varying(20) NOT NULL,
    document_number character varying(30) NOT NULL,
    first_name character varying(100) NOT NULL,
    last_name character varying(100) NOT NULL,
    birth_date date,
    gender character varying(20),
    phone character varying(30),
    email character varying(150),
    address character varying(250),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: persons_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.persons_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: persons_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.persons_id_seq OWNED BY public.persons.id;


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id integer NOT NULL,
    permission_id integer NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id integer NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    description character varying(250),
    is_system boolean NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.roles_id_seq OWNED BY public.roles.id;


--
-- Name: salon_waitlist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salon_waitlist (
    id integer NOT NULL,
    salon_id integer NOT NULL,
    student_id integer NOT NULL,
    "position" integer NOT NULL,
    status character varying(20) NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: salon_waitlist_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.salon_waitlist_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: salon_waitlist_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.salon_waitlist_id_seq OWNED BY public.salon_waitlist.id;


--
-- Name: salons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.salons (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    period_id integer NOT NULL,
    grade_id integer NOT NULL,
    section_id integer,
    classroom_id integer,
    shift character varying(20),
    capacity integer NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: salons_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.salons_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: salons_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.salons_id_seq OWNED BY public.salons.id;


--
-- Name: schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schedules (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    program_id integer NOT NULL,
    grade_id integer NOT NULL,
    section_id integer,
    subject_id integer NOT NULL,
    day_of_week character varying(10) NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    classroom character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    assignment_id bigint
);


--
-- Name: schedules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.schedules_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: schedules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.schedules_id_seq OWNED BY public.schedules.id;


--
-- Name: sections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sections (
    id integer NOT NULL,
    grade_id integer NOT NULL,
    name character varying(30) NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sections_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sections_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sections_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sections_id_seq OWNED BY public.sections.id;


--
-- Name: solicitudes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitudes (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    student_id integer NOT NULL,
    tipo_id integer NOT NULL,
    enrollment_id integer,
    estado character varying(20) NOT NULL,
    detalle text,
    respuesta text,
    solicitado_por_user_id integer,
    resuelto_por_user_id integer,
    fecha_solicitud timestamp with time zone DEFAULT now() NOT NULL,
    fecha_resolucion timestamp with time zone
);


--
-- Name: solicitudes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solicitudes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solicitudes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solicitudes_id_seq OWNED BY public.solicitudes.id;


--
-- Name: student_attendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_attendance (
    id integer NOT NULL,
    session_id integer NOT NULL,
    enrollment_id integer NOT NULL,
    status character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: student_attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.student_attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: student_attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.student_attendance_id_seq OWNED BY public.student_attendance.id;


--
-- Name: student_guardians; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.student_guardians (
    student_id integer NOT NULL,
    guardian_id integer NOT NULL,
    relationship character varying(40) NOT NULL,
    is_primary_contact boolean NOT NULL,
    authorized_pickup boolean NOT NULL
);


--
-- Name: students; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.students (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    user_id integer,
    first_name character varying(80) NOT NULL,
    last_name character varying(80) NOT NULL,
    document_type character varying(20) NOT NULL,
    document_number character varying(20) NOT NULL,
    birth_date date,
    gender character varying(20),
    address character varying(300),
    phone character varying(30),
    email character varying(120),
    representative_name character varying(150),
    representative_phone character varying(30),
    representative_email character varying(120),
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    person_id bigint
);


--
-- Name: students_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.students_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: students_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.students_id_seq OWNED BY public.students.id;


--
-- Name: study_plan_courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_plan_courses (
    id integer NOT NULL,
    plan_id integer NOT NULL,
    subject_id integer NOT NULL,
    credits integer,
    is_required boolean NOT NULL,
    order_index integer NOT NULL
);


--
-- Name: study_plan_courses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.study_plan_courses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: study_plan_courses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.study_plan_courses_id_seq OWNED BY public.study_plan_courses.id;


--
-- Name: study_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.study_plans (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    program_id integer NOT NULL,
    name character varying(150) NOT NULL,
    description character varying(300),
    total_credits integer NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: study_plans_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.study_plans_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: study_plans_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.study_plans_id_seq OWNED BY public.study_plans.id;


--
-- Name: subjects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subjects (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    program_id integer,
    grade_id integer,
    name character varying(150) NOT NULL,
    code character varying(20),
    credits integer NOT NULL,
    weekly_hours double precision NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: subjects_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.subjects_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: subjects_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.subjects_id_seq OWNED BY public.subjects.id;


--
-- Name: subperiods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subperiods (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    period_id integer NOT NULL,
    name character varying(80) NOT NULL,
    "position" integer NOT NULL,
    is_active boolean NOT NULL,
    is_closed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: subperiods_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.subperiods_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: subperiods_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.subperiods_id_seq OWNED BY public.subperiods.id;


--
-- Name: teacher_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teacher_assignments (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    period_id integer,
    teacher_id integer,
    subject_id integer NOT NULL,
    program_id integer NOT NULL,
    grade_id integer NOT NULL,
    section_id integer,
    salon_id integer,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: teacher_assignments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teacher_assignments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teacher_assignments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teacher_assignments_id_seq OWNED BY public.teacher_assignments.id;


--
-- Name: teachers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.teachers (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    person_id integer NOT NULL,
    user_id integer,
    code character varying(30) NOT NULL,
    specialty character varying(150),
    hire_date date,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: teachers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.teachers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: teachers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.teachers_id_seq OWNED BY public.teachers.id;


--
-- Name: tipos_solicitud; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipos_solicitud (
    id integer NOT NULL,
    institution_id integer NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(120) NOT NULL,
    description character varying(300),
    requires_enrollment boolean NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: tipos_solicitud_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tipos_solicitud_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tipos_solicitud_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tipos_solicitud_id_seq OWNED BY public.tipos_solicitud.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    username character varying(50) NOT NULL,
    email character varying(120) NOT NULL,
    full_name character varying(150) NOT NULL,
    hashed_password character varying(255) NOT NULL,
    is_active boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    institution_id bigint,
    role_id bigint,
    person_id bigint
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: academic_periods id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_periods ALTER COLUMN id SET DEFAULT nextval('public.academic_periods_id_seq'::regclass);


--
-- Name: academic_programs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_programs ALTER COLUMN id SET DEFAULT nextval('public.academic_programs_id_seq'::regclass);


--
-- Name: attendance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance ALTER COLUMN id SET DEFAULT nextval('public.attendance_id_seq'::regclass);


--
-- Name: auditoria id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria ALTER COLUMN id SET DEFAULT nextval('public.auditoria_id_seq'::regclass);


--
-- Name: becas_convenios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.becas_convenios ALTER COLUMN id SET DEFAULT nextval('public.becas_convenios_id_seq'::regclass);


--
-- Name: class_sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_sessions ALTER COLUMN id SET DEFAULT nextval('public.class_sessions_id_seq'::regclass);


--
-- Name: classrooms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classrooms ALTER COLUMN id SET DEFAULT nextval('public.classrooms_id_seq'::regclass);


--
-- Name: configuracion_institucion id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_institucion ALTER COLUMN id SET DEFAULT nextval('public.configuracion_institucion_id_seq'::regclass);


--
-- Name: cuentas_por_cobrar id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar ALTER COLUMN id SET DEFAULT nextval('public.cuentas_por_cobrar_id_seq'::regclass);


--
-- Name: enrollment_courses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_courses ALTER COLUMN id SET DEFAULT nextval('public.enrollment_courses_id_seq'::regclass);


--
-- Name: enrollments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments ALTER COLUMN id SET DEFAULT nextval('public.enrollments_id_seq'::regclass);


--
-- Name: estudiante_beneficios id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios ALTER COLUMN id SET DEFAULT nextval('public.estudiante_beneficios_id_seq'::regclass);


--
-- Name: evaluation_types id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_types ALTER COLUMN id SET DEFAULT nextval('public.evaluation_types_id_seq'::regclass);


--
-- Name: evaluations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations ALTER COLUMN id SET DEFAULT nextval('public.evaluations_id_seq'::regclass);


--
-- Name: expedientes_egreso id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expedientes_egreso ALTER COLUMN id SET DEFAULT nextval('public.expedientes_egreso_id_seq'::regclass);


--
-- Name: grade_levels id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grade_levels ALTER COLUMN id SET DEFAULT nextval('public.grade_levels_id_seq'::regclass);


--
-- Name: grading_scales id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grading_scales ALTER COLUMN id SET DEFAULT nextval('public.grading_scales_id_seq'::regclass);


--
-- Name: guardians id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians ALTER COLUMN id SET DEFAULT nextval('public.guardians_id_seq'::regclass);


--
-- Name: institutions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions ALTER COLUMN id SET DEFAULT nextval('public.institutions_id_seq'::regclass);


--
-- Name: notas id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notas ALTER COLUMN id SET DEFAULT nextval('public.notas_id_seq'::regclass);


--
-- Name: pago_detalles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago_detalles ALTER COLUMN id SET DEFAULT nextval('public.pago_detalles_id_seq'::regclass);


--
-- Name: pagos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos ALTER COLUMN id SET DEFAULT nextval('public.pagos_id_seq'::regclass);


--
-- Name: payment_concepts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_concepts ALTER COLUMN id SET DEFAULT nextval('public.payment_concepts_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: permissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions ALTER COLUMN id SET DEFAULT nextval('public.permissions_id_seq'::regclass);


--
-- Name: persons id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons ALTER COLUMN id SET DEFAULT nextval('public.persons_id_seq'::regclass);


--
-- Name: roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles ALTER COLUMN id SET DEFAULT nextval('public.roles_id_seq'::regclass);


--
-- Name: salon_waitlist id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salon_waitlist ALTER COLUMN id SET DEFAULT nextval('public.salon_waitlist_id_seq'::regclass);


--
-- Name: salons id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons ALTER COLUMN id SET DEFAULT nextval('public.salons_id_seq'::regclass);


--
-- Name: schedules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules ALTER COLUMN id SET DEFAULT nextval('public.schedules_id_seq'::regclass);


--
-- Name: sections id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sections ALTER COLUMN id SET DEFAULT nextval('public.sections_id_seq'::regclass);


--
-- Name: solicitudes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes ALTER COLUMN id SET DEFAULT nextval('public.solicitudes_id_seq'::regclass);


--
-- Name: student_attendance id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_attendance ALTER COLUMN id SET DEFAULT nextval('public.student_attendance_id_seq'::regclass);


--
-- Name: students id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students ALTER COLUMN id SET DEFAULT nextval('public.students_id_seq'::regclass);


--
-- Name: study_plan_courses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plan_courses ALTER COLUMN id SET DEFAULT nextval('public.study_plan_courses_id_seq'::regclass);


--
-- Name: study_plans id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans ALTER COLUMN id SET DEFAULT nextval('public.study_plans_id_seq'::regclass);


--
-- Name: subjects id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects ALTER COLUMN id SET DEFAULT nextval('public.subjects_id_seq'::regclass);


--
-- Name: subperiods id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subperiods ALTER COLUMN id SET DEFAULT nextval('public.subperiods_id_seq'::regclass);


--
-- Name: teacher_assignments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments ALTER COLUMN id SET DEFAULT nextval('public.teacher_assignments_id_seq'::regclass);


--
-- Name: teachers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers ALTER COLUMN id SET DEFAULT nextval('public.teachers_id_seq'::regclass);


--
-- Name: tipos_solicitud id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_solicitud ALTER COLUMN id SET DEFAULT nextval('public.tipos_solicitud_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Data for Name: academic_periods; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.academic_periods (id, institution_id, name, period_type, start_date, end_date, is_active, created_at) FROM stdin;
1	1	2026-I	semestre	2026-04-01	2026-09-30	t	2026-09-23 12:14:46.612333-05
2	1	2026-II	semestre	2026-08-01	2026-12-31	f	2026-09-23 14:18:47.573511-05
3	2	Año Escolar 2026	anio	2026-03-02	2026-12-18	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: academic_programs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.academic_programs (id, institution_id, name, kind, code, is_active, created_at) FROM stdin;
1	1	Ingeniería de Sistemas	carrera	IS-01	t	2026-09-23 12:18:07.464768-05
2	1	Educación Secundaria	nivel	SEC	t	2026-09-23 12:18:17.799045-05
3	2	Secundaria	nivel	SEC	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: attendance; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.attendance (id, enrollment_id, date, status, created_at) FROM stdin;
1	1	2026-09-23	ausente	2026-09-23 12:26:21.805172-05
\.


--
-- Data for Name: auditoria; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auditoria (id, institution_id, user_id, username, tabla, operacion, registro_id, detalle, fecha) FROM stdin;
1	1	1	admin	becas_convenios	INSERT	1	{"name": "Beca Excelencia 50", "tipo": "PORCENTAJE", "valor": 50.0}	2026-09-23 15:10:50.925662-05
2	1	1	admin	estudiante_beneficios	INSERT	1	{"beca_id": 1, "descuento": 0.0, "student_id": 1, "enrollment_id": 1}	2026-09-23 15:10:50.991907-05
3	1	1	admin	cuentas_por_cobrar	INSERT	4	{"becas": ["Beca Excelencia 50 (50%)"], "descuento": 175.0, "concept_id": 2, "monto_bruto": 350.0, "monto_final": 175.0, "enrollment_id": 1}	2026-09-23 15:10:59.01566-05
4	1	1	admin	expedientes_egreso	INSERT	\N	{"tipo": "EGRESO", "enrollment_id": 1, "promedio_final": 10.3, "creditos_aprobados": 6}	2026-09-23 15:11:13.818898-05
5	1	1	admin	pagos	INSERT	3	{"medio": "efectivo", "monto": 100.0, "cuenta_id": 4, "enrollment_id": 1, "saldo_restante": 75.0, "numero_operacion": "OP-2001"}	2026-09-23 15:11:13.909083-05
6	1	2	prof.juan	notas	UPDATE	11	{"evaluacion": "Final", "subject_id": 1, "evaluation_id": 11, "cantidad_notas": 1}	2026-09-23 15:11:49.073714-05
7	1	1	admin	pagos	INSERT	6	{"medio": "efectivo", "monto": 75.0, "cuenta_id": 4, "enrollment_id": 1, "saldo_restante": 0.0, "numero_operacion": "OP-2002"}	2026-09-23 15:26:32.529381-05
\.


--
-- Data for Name: becas_convenios; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.becas_convenios (id, institution_id, name, tipo, valor, vigencia_fin, is_active, created_at) FROM stdin;
1	1	Beca Excelencia 50	PORCENTAJE	50	\N	t	2026-09-23 15:10:50.925662-05
\.


--
-- Data for Name: class_sessions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.class_sessions (id, assignment_id, salon_id, session_date, start_time, status, created_at) FROM stdin;
1	\N	\N	2026-09-23	\N	dictada	2026-09-23 14:31:22.710704-05
2	2	1	2026-09-23	\N	dictada	2026-09-23 14:32:11.236774-05
3	\N	1	2026-09-23	\N	dictada	2026-09-23 14:32:11.268027-05
4	4	1	2026-08-28	08:00:00	dictada	2026-09-25 10:12:50.088502-05
5	4	1	2026-09-04	08:00:00	dictada	2026-09-25 10:12:50.088502-05
6	4	1	2026-09-11	08:00:00	dictada	2026-09-25 10:12:50.088502-05
7	4	1	2026-09-18	08:00:00	dictada	2026-09-25 10:12:50.088502-05
8	4	1	2026-09-25	08:00:00	dictada	2026-09-25 10:12:50.088502-05
9	4	1	2026-09-21	08:00:00	dictada	2026-09-25 10:12:50.088502-05
10	4	1	2026-09-14	08:00:00	dictada	2026-09-25 10:12:50.088502-05
11	4	1	2026-09-07	08:00:00	dictada	2026-09-25 10:12:50.088502-05
12	5	11	2026-08-28	10:00:00	dictada	2026-09-25 10:12:50.088502-05
13	5	11	2026-09-04	10:00:00	dictada	2026-09-25 10:12:50.088502-05
14	5	11	2026-09-11	10:00:00	dictada	2026-09-25 10:12:50.088502-05
15	5	11	2026-09-18	10:00:00	dictada	2026-09-25 10:12:50.088502-05
16	5	11	2026-09-25	10:00:00	dictada	2026-09-25 10:12:50.088502-05
17	5	11	2026-09-21	10:00:00	dictada	2026-09-25 10:12:50.088502-05
18	5	11	2026-09-14	10:00:00	dictada	2026-09-25 10:12:50.088502-05
19	5	11	2026-09-07	10:00:00	dictada	2026-09-25 10:12:50.088502-05
20	6	12	2026-08-28	08:00:00	dictada	2026-09-25 10:12:50.088502-05
21	6	12	2026-09-04	08:00:00	dictada	2026-09-25 10:12:50.088502-05
22	6	12	2026-09-11	08:00:00	dictada	2026-09-25 10:12:50.088502-05
23	6	12	2026-09-18	08:00:00	dictada	2026-09-25 10:12:50.088502-05
24	6	12	2026-09-25	08:00:00	dictada	2026-09-25 10:12:50.088502-05
25	6	12	2026-09-21	08:00:00	dictada	2026-09-25 10:12:50.088502-05
26	6	12	2026-09-14	08:00:00	dictada	2026-09-25 10:12:50.088502-05
27	6	12	2026-09-07	08:00:00	dictada	2026-09-25 10:12:50.088502-05
28	7	13	2026-08-28	10:00:00	dictada	2026-09-25 10:12:50.088502-05
29	7	13	2026-09-04	10:00:00	dictada	2026-09-25 10:12:50.088502-05
30	7	13	2026-09-11	10:00:00	dictada	2026-09-25 10:12:50.088502-05
31	7	13	2026-09-18	10:00:00	dictada	2026-09-25 10:12:50.088502-05
32	7	13	2026-09-25	10:00:00	dictada	2026-09-25 10:12:50.088502-05
33	7	13	2026-09-21	10:00:00	dictada	2026-09-25 10:12:50.088502-05
34	7	13	2026-09-14	10:00:00	dictada	2026-09-25 10:12:50.088502-05
35	7	13	2026-09-07	10:00:00	dictada	2026-09-25 10:12:50.088502-05
36	8	14	2026-08-28	08:00:00	dictada	2026-09-25 10:12:50.088502-05
37	8	14	2026-09-04	08:00:00	dictada	2026-09-25 10:12:50.088502-05
38	8	14	2026-09-11	08:00:00	dictada	2026-09-25 10:12:50.088502-05
39	8	14	2026-09-18	08:00:00	dictada	2026-09-25 10:12:50.088502-05
40	8	14	2026-09-25	08:00:00	dictada	2026-09-25 10:12:50.088502-05
41	8	14	2026-09-21	08:00:00	dictada	2026-09-25 10:12:50.088502-05
42	8	14	2026-09-14	08:00:00	dictada	2026-09-25 10:12:50.088502-05
43	8	14	2026-09-07	08:00:00	dictada	2026-09-25 10:12:50.088502-05
44	9	1	2026-08-28	10:00:00	dictada	2026-09-25 10:12:50.088502-05
45	9	1	2026-09-04	10:00:00	dictada	2026-09-25 10:12:50.088502-05
46	9	1	2026-09-11	10:00:00	dictada	2026-09-25 10:12:50.088502-05
47	9	1	2026-09-18	10:00:00	dictada	2026-09-25 10:12:50.088502-05
48	9	1	2026-09-25	10:00:00	dictada	2026-09-25 10:12:50.088502-05
49	9	1	2026-09-21	10:00:00	dictada	2026-09-25 10:12:50.088502-05
50	9	1	2026-09-14	10:00:00	dictada	2026-09-25 10:12:50.088502-05
51	9	1	2026-09-07	10:00:00	dictada	2026-09-25 10:12:50.088502-05
52	10	15	2026-09-01	08:00:00	dictada	2026-09-25 10:48:31.270039-05
53	10	15	2026-09-08	08:00:00	dictada	2026-09-25 10:48:31.270039-05
54	10	15	2026-09-15	08:00:00	dictada	2026-09-25 10:48:31.270039-05
55	10	15	2026-09-22	08:00:00	dictada	2026-09-25 10:48:31.270039-05
56	11	15	2026-09-01	08:00:00	dictada	2026-09-25 10:48:31.270039-05
57	11	15	2026-09-08	08:00:00	dictada	2026-09-25 10:48:31.270039-05
58	11	15	2026-09-15	08:00:00	dictada	2026-09-25 10:48:31.270039-05
59	11	15	2026-09-22	08:00:00	dictada	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: classrooms; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.classrooms (id, institution_id, name, capacity, notes, is_active, created_at) FROM stdin;
1	1	Aula 101	40	Piso 1	t	2026-09-23 14:11:02.015652-05
2	2	Aula A	35	\N	t	2026-09-25 10:48:31.270039-05
3	2	Aula B	35	\N	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: configuracion_institucion; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.configuracion_institucion (id, institution_id, nota_min, nota_max, nota_aprobatoria, tipo_periodo, moneda, created_at, updated_at) FROM stdin;
1	1	0	20	10.5	universidad	PEN	2026-09-23 15:06:35.708416-05	2026-09-23 15:06:35.708416-05
2	2	0	20	10.5	anio	PEN	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: cuentas_por_cobrar; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.cuentas_por_cobrar (id, institution_id, enrollment_id, period_id, concept_id, monto_original, saldo, due_date, estado, created_at, updated_at) FROM stdin;
1	1	1	1	1	350	0	2026-10-10	pagado	2026-09-23 14:57:02.661539-05	2026-09-23 14:57:02.661539-05
2	1	2	1	1	350	200	\N	parcial	2026-09-23 14:57:56.856899-05	2026-09-23 14:57:56.876373-05
3	1	4	1	1	350	350	\N	pendiente	2026-09-23 14:58:23.46012-05	2026-09-23 14:58:23.46012-05
4	1	1	1	2	175	0	\N	pagado	2026-09-23 15:10:59.01566-05	2026-09-23 15:11:13.909083-05
5	1	6	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
6	1	6	1	3	180	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
7	1	7	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
8	1	7	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
9	1	8	1	1	350	175	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
10	1	8	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
11	1	9	1	1	350	350	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
12	1	9	1	3	180	180	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
13	1	10	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
14	1	10	1	3	180	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
15	1	11	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
16	1	11	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
17	1	12	1	1	350	175	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
18	1	12	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
19	1	13	1	1	350	350	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
20	1	13	1	3	180	180	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
21	1	14	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
22	1	14	1	3	180	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
23	1	15	1	1	350	0	2026-10-15	pagado	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
24	1	15	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
25	1	16	1	1	350	175	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
26	1	16	1	3	180	90	2026-10-15	parcial	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
27	1	17	1	1	350	350	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
28	1	17	1	3	180	180	2026-10-15	pendiente	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
29	2	18	3	4	450	225	2026-10-15	parcial	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
30	2	18	3	5	200	200	2026-10-15	pendiente	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
31	2	21	3	4	450	0	2026-10-15	pagado	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
32	2	21	3	5	200	100	2026-10-15	parcial	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: enrollment_courses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.enrollment_courses (id, enrollment_id, subject_id, is_required, credits, created_at) FROM stdin;
1	3	1	t	4	2026-09-23 14:18:47.638757-05
2	3	2	t	6	2026-09-23 14:18:47.638757-05
3	1	1	t	4	2026-09-23 15:10:41.488275-05
4	1	2	t	6	2026-09-23 15:10:41.488275-05
7	6	1	t	4	2026-09-25 10:12:50.088502-05
8	6	2	t	4	2026-09-25 10:12:50.088502-05
9	6	11	t	4	2026-09-25 10:12:50.088502-05
10	6	12	t	3	2026-09-25 10:12:50.088502-05
11	6	13	t	3	2026-09-25 10:12:50.088502-05
12	6	14	t	2	2026-09-25 10:12:50.088502-05
13	7	1	t	4	2026-09-25 10:12:50.088502-05
14	7	2	t	4	2026-09-25 10:12:50.088502-05
15	7	11	t	4	2026-09-25 10:12:50.088502-05
16	7	12	t	3	2026-09-25 10:12:50.088502-05
17	7	13	t	3	2026-09-25 10:12:50.088502-05
18	7	14	t	2	2026-09-25 10:12:50.088502-05
19	8	1	t	4	2026-09-25 10:12:50.088502-05
20	8	2	t	4	2026-09-25 10:12:50.088502-05
21	8	11	t	4	2026-09-25 10:12:50.088502-05
22	8	12	t	3	2026-09-25 10:12:50.088502-05
23	8	13	t	3	2026-09-25 10:12:50.088502-05
24	8	14	t	2	2026-09-25 10:12:50.088502-05
25	9	1	t	4	2026-09-25 10:12:50.088502-05
26	9	2	t	4	2026-09-25 10:12:50.088502-05
27	9	11	t	4	2026-09-25 10:12:50.088502-05
28	9	12	t	3	2026-09-25 10:12:50.088502-05
29	9	13	t	3	2026-09-25 10:12:50.088502-05
30	9	14	t	2	2026-09-25 10:12:50.088502-05
31	10	1	t	4	2026-09-25 10:12:50.088502-05
32	10	2	t	4	2026-09-25 10:12:50.088502-05
33	10	11	t	4	2026-09-25 10:12:50.088502-05
34	10	12	t	3	2026-09-25 10:12:50.088502-05
35	10	13	t	3	2026-09-25 10:12:50.088502-05
36	10	14	t	2	2026-09-25 10:12:50.088502-05
37	11	1	t	4	2026-09-25 10:12:50.088502-05
38	11	2	t	4	2026-09-25 10:12:50.088502-05
39	11	11	t	4	2026-09-25 10:12:50.088502-05
40	11	12	t	3	2026-09-25 10:12:50.088502-05
41	11	13	t	3	2026-09-25 10:12:50.088502-05
42	11	14	t	2	2026-09-25 10:12:50.088502-05
43	12	1	t	4	2026-09-25 10:12:50.088502-05
44	12	2	t	4	2026-09-25 10:12:50.088502-05
45	12	11	t	4	2026-09-25 10:12:50.088502-05
46	12	12	t	3	2026-09-25 10:12:50.088502-05
47	12	13	t	3	2026-09-25 10:12:50.088502-05
48	12	14	t	2	2026-09-25 10:12:50.088502-05
49	13	1	t	4	2026-09-25 10:12:50.088502-05
50	13	2	t	4	2026-09-25 10:12:50.088502-05
51	13	11	t	4	2026-09-25 10:12:50.088502-05
52	13	12	t	3	2026-09-25 10:12:50.088502-05
53	13	13	t	3	2026-09-25 10:12:50.088502-05
54	13	14	t	2	2026-09-25 10:12:50.088502-05
55	14	1	t	4	2026-09-25 10:12:50.088502-05
56	14	2	t	4	2026-09-25 10:12:50.088502-05
57	14	11	t	4	2026-09-25 10:12:50.088502-05
58	14	12	t	3	2026-09-25 10:12:50.088502-05
59	14	13	t	3	2026-09-25 10:12:50.088502-05
60	14	14	t	2	2026-09-25 10:12:50.088502-05
61	15	1	t	4	2026-09-25 10:12:50.088502-05
62	15	2	t	4	2026-09-25 10:12:50.088502-05
63	15	11	t	4	2026-09-25 10:12:50.088502-05
64	15	12	t	3	2026-09-25 10:12:50.088502-05
65	15	13	t	3	2026-09-25 10:12:50.088502-05
66	15	14	t	2	2026-09-25 10:12:50.088502-05
67	16	1	t	4	2026-09-25 10:12:50.088502-05
68	16	2	t	4	2026-09-25 10:12:50.088502-05
69	16	11	t	4	2026-09-25 10:12:50.088502-05
70	16	12	t	3	2026-09-25 10:12:50.088502-05
71	16	13	t	3	2026-09-25 10:12:50.088502-05
72	16	14	t	2	2026-09-25 10:12:50.088502-05
73	17	1	t	4	2026-09-25 10:12:50.088502-05
74	17	2	t	4	2026-09-25 10:12:50.088502-05
75	17	11	t	4	2026-09-25 10:12:50.088502-05
76	17	12	t	3	2026-09-25 10:12:50.088502-05
77	17	13	t	3	2026-09-25 10:12:50.088502-05
78	17	14	t	2	2026-09-25 10:12:50.088502-05
79	18	15	t	0	2026-09-25 10:48:31.270039-05
80	18	16	t	0	2026-09-25 10:48:31.270039-05
81	18	17	t	0	2026-09-25 10:48:31.270039-05
82	18	18	t	0	2026-09-25 10:48:31.270039-05
83	19	15	t	0	2026-09-25 10:48:31.270039-05
84	19	16	t	0	2026-09-25 10:48:31.270039-05
85	19	17	t	0	2026-09-25 10:48:31.270039-05
86	19	18	t	0	2026-09-25 10:48:31.270039-05
87	20	15	t	0	2026-09-25 10:48:31.270039-05
88	20	16	t	0	2026-09-25 10:48:31.270039-05
89	20	17	t	0	2026-09-25 10:48:31.270039-05
90	20	18	t	0	2026-09-25 10:48:31.270039-05
91	21	15	t	0	2026-09-25 10:48:31.270039-05
92	21	16	t	0	2026-09-25 10:48:31.270039-05
93	21	17	t	0	2026-09-25 10:48:31.270039-05
94	21	18	t	0	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: enrollments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.enrollments (id, student_id, period_id, program_id, grade_id, section_id, status, enrolled_at, salon_id) FROM stdin;
2	2	1	1	1	\N	activo	2026-09-23 14:11:18.911444-05	1
3	1	2	1	1	\N	activo	2026-09-23 14:18:47.638757-05	2
4	3	1	1	1	\N	activo	2026-09-23 14:18:47.835039-05	\N
1	1	1	1	1	1	egresado	2026-09-23 12:21:24.264646-05	\N
6	4	1	1	1	\N	activo	2026-09-25 10:12:50.088502-05	1
7	5	1	1	11	\N	activo	2026-09-25 10:12:50.088502-05	11
8	6	1	1	12	\N	activo	2026-09-25 10:12:50.088502-05	12
9	7	1	1	13	\N	activo	2026-09-25 10:12:50.088502-05	13
10	8	1	1	14	\N	activo	2026-09-25 10:12:50.088502-05	14
11	9	1	1	1	\N	activo	2026-09-25 10:12:50.088502-05	1
12	10	1	1	11	\N	activo	2026-09-25 10:12:50.088502-05	11
13	11	1	1	12	\N	activo	2026-09-25 10:12:50.088502-05	12
14	12	1	1	13	\N	activo	2026-09-25 10:12:50.088502-05	13
15	13	1	1	14	\N	activo	2026-09-25 10:12:50.088502-05	14
16	14	1	1	1	\N	activo	2026-09-25 10:12:50.088502-05	1
17	15	1	1	11	\N	activo	2026-09-25 10:12:50.088502-05	11
18	16	3	3	15	\N	activo	2026-09-25 10:48:31.270039-05	15
19	17	3	3	15	\N	activo	2026-09-25 10:48:31.270039-05	15
20	18	3	3	15	\N	activo	2026-09-25 10:48:31.270039-05	15
21	19	3	3	16	\N	activo	2026-09-25 10:48:31.270039-05	16
\.


--
-- Data for Name: estudiante_beneficios; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.estudiante_beneficios (id, institution_id, student_id, enrollment_id, beca_id, descuento, aplicado, created_at) FROM stdin;
1	1	1	1	1	0	t	2026-09-23 15:10:50.991907-05
2	1	4	6	1	0	t	2026-09-25 10:12:50.088502-05
\.


--
-- Data for Name: evaluation_types; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.evaluation_types (id, institution_id, code, name, weight, is_active, created_at) FROM stdin;
2	1	parcial2	Parcial 2	25	t	2026-09-23 14:44:08.756385-05
3	1	parcial3	Parcial 3	25	t	2026-09-23 14:44:08.756385-05
4	1	final	Final	25	t	2026-09-23 14:44:08.756385-05
1	1	parcial1	Parcial 1	25	t	2026-09-23 14:44:08.756385-05
6	2	parcial1	Parcial 1	25	t	2026-09-25 10:48:31.270039-05
7	2	parcial2	Parcial 2	25	t	2026-09-25 10:48:31.270039-05
8	2	parcial3	Parcial 3	25	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: evaluations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.evaluations (id, institution_id, period_id, subperiod_id, subject_id, salon_id, evaluation_type_id, name, created_at) FROM stdin;
3	1	1	1	1	\N	1	Parcial 1	2026-09-23 14:49:34.682598-05
4	1	1	1	1	\N	2	Parcial 2	2026-09-23 14:49:34.682598-05
9	1	1	1	2	\N	1	Parcial 1 - Prog II	2026-09-23 15:10:41.488275-05
10	1	1	1	2	\N	2	Parcial 2 - Prog II	2026-09-23 15:10:41.488275-05
11	1	1	1	1	1	4	Final	2026-09-23 15:11:48.78419-05
12	1	1	1	11	1	1	Parcial 1 - Base de Datos	2026-09-25 10:12:50.088502-05
13	1	1	1	11	1	2	Parcial 2 - Base de Datos	2026-09-25 10:12:50.088502-05
14	1	1	1	11	1	3	Parcial 3 - Base de Datos	2026-09-25 10:12:50.088502-05
15	1	1	1	12	11	1	Parcial 1 - Ingeniería de Software	2026-09-25 10:12:50.088502-05
16	1	1	1	12	11	2	Parcial 2 - Ingeniería de Software	2026-09-25 10:12:50.088502-05
17	1	1	1	12	11	3	Parcial 3 - Ingeniería de Software	2026-09-25 10:12:50.088502-05
18	1	1	1	2	12	1	Parcial 1 - Programacion II	2026-09-25 10:12:50.088502-05
19	1	1	1	2	12	2	Parcial 2 - Programacion II	2026-09-25 10:12:50.088502-05
20	1	1	1	2	12	3	Parcial 3 - Programacion II	2026-09-25 10:12:50.088502-05
21	1	1	1	14	13	1	Parcial 1 - Matemática Aplicada	2026-09-25 10:12:50.088502-05
22	1	1	1	14	13	2	Parcial 2 - Matemática Aplicada	2026-09-25 10:12:50.088502-05
23	1	1	1	14	13	3	Parcial 3 - Matemática Aplicada	2026-09-25 10:12:50.088502-05
24	1	1	1	13	14	1	Parcial 1 - Redes y Comunicaciones	2026-09-25 10:12:50.088502-05
25	1	1	1	13	14	2	Parcial 2 - Redes y Comunicaciones	2026-09-25 10:12:50.088502-05
26	1	1	1	13	14	3	Parcial 3 - Redes y Comunicaciones	2026-09-25 10:12:50.088502-05
27	1	1	1	1	1	1	Parcial 1 - Programación I	2026-09-25 10:12:50.088502-05
28	1	1	1	1	1	2	Parcial 2 - Programación I	2026-09-25 10:12:50.088502-05
29	1	1	1	1	1	3	Parcial 3 - Programación I	2026-09-25 10:12:50.088502-05
30	2	3	5	15	15	6	Parcial 1 - Matemática	2026-09-25 10:48:31.270039-05
31	2	3	5	15	15	7	Parcial 2 - Matemática	2026-09-25 10:48:31.270039-05
32	2	3	5	15	15	8	Parcial 3 - Matemática	2026-09-25 10:48:31.270039-05
33	2	3	5	16	15	6	Parcial 1 - Comunicación	2026-09-25 10:48:31.270039-05
34	2	3	5	16	15	7	Parcial 2 - Comunicación	2026-09-25 10:48:31.270039-05
35	2	3	5	16	15	8	Parcial 3 - Comunicación	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: expedientes_egreso; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.expedientes_egreso (id, institution_id, enrollment_id, tipo, fecha, promedio_final, creditos_aprobados, motivo, creado_en) FROM stdin;
1	1	1	EGRESO	2026-09-23	10.3	6	Culmino el periodo 2026-I	2026-09-23 15:11:13.818898-05
\.


--
-- Data for Name: grade_levels; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.grade_levels (id, program_id, name, order_index, is_active, created_at) FROM stdin;
1	1	Semestre I	1	t	2026-09-23 12:18:17.74491-05
2	2	1° Grado	1	t	2026-09-23 12:18:17.813799-05
11	1	Semestre II	2	t	2026-09-25 10:12:50.088502-05
12	1	Semestre III	3	t	2026-09-25 10:12:50.088502-05
13	1	Semestre IV	4	t	2026-09-25 10:12:50.088502-05
14	1	Semestre V	5	t	2026-09-25 10:12:50.088502-05
15	3	1° Secundaria	1	t	2026-09-25 10:48:31.270039-05
16	3	2° Secundaria	2	t	2026-09-25 10:48:31.270039-05
17	3	3° Secundaria	3	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: grading_scales; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.grading_scales (id, institution_id, name, max_value, min_pass_value, created_at) FROM stdin;
1	1	Escala 0-20	20	10.5	2026-09-23 12:14:46.655793-05
2	2	Escala 0-20	20	10.5	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: guardians; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.guardians (id, institution_id, person_id, user_id, occupation, is_active, created_at) FROM stdin;
1	1	4	5	Abogado	t	2026-09-23 14:02:13.936152-05
2	1	5	\N	Docente	t	2026-09-23 14:02:14.458779-05
3	2	14	15	Contadora	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: institutions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.institutions (id, name, type, acronym, ruc, address, phone, email, created_at) FROM stdin;
1	Mi Institución Educativa	universidad	MIE	\N	\N	\N	\N	2026-09-23 12:14:26.906766-05
2	Colegio Los Andes	colegio	CLA	\N	Av. Los Andes 458	01-555-1234	contacto@losandes.edu.pe	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: notas; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.notas (id, evaluation_id, enrollment_id, score, comment, created_at, updated_at) FROM stdin;
3	3	1	9	\N	2026-09-23 14:49:34.682598-05	2026-09-23 14:49:34.682598-05
4	4	1	8	\N	2026-09-23 14:49:34.682598-05	2026-09-23 14:49:34.682598-05
8	9	1	11	\N	2026-09-23 15:10:41.488275-05	2026-09-23 15:10:41.488275-05
9	10	1	12	\N	2026-09-23 15:10:41.488275-05	2026-09-23 15:10:41.488275-05
10	11	2	13	\N	2026-09-23 15:11:49.073714-05	2026-09-23 15:11:49.073714-05
11	12	6	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
12	12	11	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
13	12	16	12	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
14	13	6	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
15	13	11	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
16	13	16	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
17	14	6	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
18	14	11	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
19	14	16	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
20	15	7	17	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
21	15	12	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
22	15	17	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
23	16	7	10	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
24	16	12	17	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
25	16	17	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
26	17	7	11	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
27	17	12	10	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
28	17	17	17	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
29	18	8	12	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
30	18	13	11	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
31	19	8	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
32	19	13	12	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
33	20	8	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
34	20	13	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
35	21	9	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
36	21	14	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
37	22	9	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
38	22	14	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
39	23	9	17	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
40	23	14	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
41	24	10	10	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
42	24	15	17	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
43	25	10	11	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
44	25	15	10	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
45	26	10	12	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
46	26	15	11	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
47	27	6	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
48	27	11	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
49	27	16	12	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
50	28	6	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
51	28	11	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
52	28	16	13	\N	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
53	29	6	16	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
54	29	11	15	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
55	29	16	14	Participación en clase	2026-09-25 10:12:50.088502-05	2026-09-25 10:12:50.088502-05
56	30	18	16	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
57	30	19	11	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
58	30	20	14	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
59	31	18	16	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
60	31	19	11	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
61	31	20	14	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
62	32	18	16	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
63	32	19	11	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
64	32	20	14	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
65	33	18	17	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
66	33	19	12	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
67	33	20	15	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
68	34	18	17	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
69	34	19	12	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
70	34	20	15	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
71	35	18	17	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
72	35	19	12	\N	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
73	35	20	15	Participación activa	2026-09-25 10:48:31.270039-05	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: pago_detalles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.pago_detalles (id, pago_id, cuenta_id, monto_abono, created_at) FROM stdin;
1	1	1	350	2026-09-23 14:57:02.661539-05
2	2	2	150	2026-09-23 14:57:56.876373-05
3	3	4	100	2026-09-23 15:11:13.909083-05
6	6	4	75	2026-09-23 15:26:32.529381-05
7	7	5	350	2026-09-25 10:12:50.088502-05
8	8	6	180	2026-09-25 10:12:50.088502-05
9	9	7	350	2026-09-25 10:12:50.088502-05
10	10	8	90	2026-09-25 10:12:50.088502-05
11	11	9	175	2026-09-25 10:12:50.088502-05
12	12	10	90	2026-09-25 10:12:50.088502-05
13	13	13	350	2026-09-25 10:12:50.088502-05
14	14	14	180	2026-09-25 10:12:50.088502-05
15	15	15	350	2026-09-25 10:12:50.088502-05
16	16	16	90	2026-09-25 10:12:50.088502-05
17	17	17	175	2026-09-25 10:12:50.088502-05
18	18	18	90	2026-09-25 10:12:50.088502-05
19	19	21	350	2026-09-25 10:12:50.088502-05
20	20	22	180	2026-09-25 10:12:50.088502-05
21	21	23	350	2026-09-25 10:12:50.088502-05
22	22	24	90	2026-09-25 10:12:50.088502-05
23	23	25	175	2026-09-25 10:12:50.088502-05
24	24	26	90	2026-09-25 10:12:50.088502-05
25	25	29	225	2026-09-25 10:48:31.270039-05
26	26	31	450	2026-09-25 10:48:31.270039-05
27	27	32	100	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: pagos; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.pagos (id, institution_id, enrollment_id, numero_operacion, medio, monto_total, estado, fecha) FROM stdin;
1	1	1	\N	transferencia	350	realizado	2026-09-23 12:32:42.203355-05
2	1	2	OP-1001	efectivo	150	realizado	2026-09-23 14:57:56.876373-05
3	1	1	OP-2001	efectivo	100	realizado	2026-09-23 15:11:13.909083-05
6	1	1	OP-2002	efectivo	75	realizado	2026-09-23 15:26:32.529381-05
7	1	6	OP-001-1	transferencia	350	realizado	2026-09-20 10:00:00-05
8	1	6	OP-001-3	transferencia	180	realizado	2026-09-20 10:00:00-05
9	1	7	OP-002-1	efectivo	350	realizado	2026-09-20 10:00:00-05
10	1	7	OP-002-3	efectivo	90	realizado	2026-09-20 10:00:00-05
11	1	8	OP-003-1	transferencia	175	realizado	2026-09-20 10:00:00-05
12	1	8	OP-003-3	transferencia	90	realizado	2026-09-20 10:00:00-05
13	1	10	OP-005-1	transferencia	350	realizado	2026-09-20 10:00:00-05
14	1	10	OP-005-3	transferencia	180	realizado	2026-09-20 10:00:00-05
15	1	11	OP-006-1	efectivo	350	realizado	2026-09-20 10:00:00-05
16	1	11	OP-006-3	efectivo	90	realizado	2026-09-20 10:00:00-05
17	1	12	OP-007-1	transferencia	175	realizado	2026-09-20 10:00:00-05
18	1	12	OP-007-3	transferencia	90	realizado	2026-09-20 10:00:00-05
19	1	14	OP-009-1	transferencia	350	realizado	2026-09-20 10:00:00-05
20	1	14	OP-009-3	transferencia	180	realizado	2026-09-20 10:00:00-05
21	1	15	OP-010-1	efectivo	350	realizado	2026-09-20 10:00:00-05
22	1	15	OP-010-3	efectivo	90	realizado	2026-09-20 10:00:00-05
23	1	16	OP-011-1	transferencia	175	realizado	2026-09-20 10:00:00-05
24	1	16	OP-011-3	transferencia	90	realizado	2026-09-20 10:00:00-05
25	2	18	CL-20251234-PENSION	efectivo	225	realizado	2026-09-05 09:30:00-05
26	2	21	CL-20251237-PENSION	transferencia	450	realizado	2026-09-05 09:30:00-05
27	2	21	CL-20251237-MATRICULA	transferencia	100	realizado	2026-09-05 09:30:00-05
\.


--
-- Data for Name: payment_concepts; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payment_concepts (id, institution_id, code, name, default_amount, is_active, created_at) FROM stdin;
1	1	PENSION	Pensión mensual	350	t	2026-09-23 12:32:42.072093-05
2	1	PENS2	Pension period-2	0	t	2026-09-23 15:10:58.98065-05
3	1	MATRICULA	Matrícula	180	t	2026-09-25 10:12:50.088502-05
4	2	PENSION	Pensión	450	t	2026-09-25 10:48:31.270039-05
5	2	MATRICULA	Matrícula	200	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: payments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payments (id, institution_id, enrollment_id, period_id, concept_id, amount, due_date, status, paid_amount, payment_method, reference, paid_at, created_at) FROM stdin;
1	1	1	1	1	350	2026-10-10	pagado	350	transferencia	\N	2026-09-23 12:32:42.203355-05	2026-09-23 12:32:42.103467-05
\.


--
-- Data for Name: permissions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.permissions (id, code, module, description) FROM stdin;
1	instituciones:crear	INSTITUCIONES	Crear instituciones
2	instituciones:editar	INSTITUCIONES	Editar instituciones
3	instituciones:supervisar	INSTITUCIONES	Supervisar instituciones
4	usuarios:gestionar	USUARIOS	Gestionar usuarios
5	estudiantes:gestionar	ACADEMICO	Gestionar estudiantes
6	apoderados:gestionar	ACADEMICO	Gestionar apoderados
7	docentes:gestionar	ACADEMICO	Gestionar docentes
8	periodos:gestionar	ACADEMICO	Gestionar periodos
9	cursos:gestionar	ACADEMICO	Gestionar cursos
10	salones:gestionar	ACADEMICO	Gestionar salones
11	matriculas:gestionar	ACADEMICO	Gestionar matriculas
12	horarios:gestionar	ACADEMICO	Gestionar horarios
13	asistencia:registrar	ACADEMICO	Registrar asistencia
14	asistencia:consultar	ACADEMICO	Consultar asistencia
15	evaluaciones:gestionar	ACADEMICO	Gestionar evaluaciones
16	notas:registrar	ACADEMICO	Registrar notas
17	notas:consultar	ACADEMICO	Consultar notas
18	finanzas:gestionar	FINANZAS	Gestionar cobros y pagos
19	reportes:consultar	REPORTES	Consultar reportes
20	solicitudes:gestionar	TRAMITES	Gestionar solicitudes de trámite
21	solicitudes:crear	TRAMITES	Solicitar trámites académicos
\.


--
-- Data for Name: persons; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.persons (id, document_type, document_number, first_name, last_name, birth_date, gender, phone, email, address, created_at) FROM stdin;
1	dni	12345678	María	Gómez	2005-03-15	\N	\N	maria@example.com	\N	2026-09-23 14:01:23.084541-05
2	otros	AUTO-USER-2	Juan	Pérez	\N	\N	\N	juan@prof.edu	\N	2026-09-23 14:01:23.084541-05
3	dni	87654321	Ana	Torres	\N	\N	\N	ana.torres@prof.edu	\N	2026-09-23 14:02:13.413441-05
4	dni	11122233	Carlos	Gómez	\N	\N	999888777	\N	\N	2026-09-23 14:02:13.936152-05
5	dni	44445555	Luisa	Gómez	\N	\N	999111222	\N	\N	2026-09-23 14:02:14.458779-05
6	dni	99999999	Lucia	Ramirez	2004-03-10	femenino	\N	\N	\N	2026-09-23 14:11:18.887947-05
7	dni	88888888	Sofia	Mendoza	2005-06-15	femenino	\N	\N	\N	2026-09-23 14:18:47.815459-05
8	dni	20455678	Carla	Mendoza	\N	\N	\N	prof.carla@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
9	dni	30112233	Rosa	Quispe	\N	\N	\N	prof.rosa@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
10	dni	20251234	Valentina	Mendoza	\N	\N	\N	valentina.mendoza@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
11	dni	20251235	Mateo	Rojas	\N	\N	\N	mateo.rojas@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
12	dni	20251236	Lucía	Torres	\N	\N	\N	lucia.torres@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
13	dni	20251237	Diego	Ramos	\N	\N	\N	diego.ramos@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
14	dni	10105050	Doris	Mendoza	\N	\N	\N	dni.10105050@demo.edu.pe	\N	2026-09-25 10:48:31.270039-05
15	dni	DEMO001	Ana	García	2005-02-05	masculino	\N	demo1@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
16	dni	DEMO002	Luis	Pérez	2006-03-05	femenino	\N	demo2@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
17	dni	DEMO003	María	Fernández	2007-04-05	masculino	\N	demo3@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
18	dni	DEMO004	Carlos	Rodríguez	2004-05-05	femenino	\N	demo4@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
19	dni	DEMO005	Lucía	López	2005-06-05	masculino	\N	demo5@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
20	dni	DEMO006	Diego	Martínez	2006-07-05	femenino	\N	demo6@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
21	dni	DEMO007	Sofía	Sánchez	2007-08-05	masculino	\N	demo7@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
22	dni	DEMO008	Martín	Ramírez	2004-09-05	femenino	\N	demo8@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
23	dni	DEMO009	Valeria	Torres	2005-10-05	masculino	\N	demo9@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
24	dni	DEMO010	Andrés	Flores	2006-11-05	femenino	\N	demo10@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
25	dni	DEMO011	Camila	Rivera	2007-12-05	masculino	\N	demo11@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
26	dni	DEMO012	Jorge	Castillo	2004-01-05	femenino	\N	demo12@tec.edu.pe	\N	2026-09-25 10:50:12.344161-05
\.


--
-- Data for Name: role_permissions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.role_permissions (role_id, permission_id, assigned_at) FROM stdin;
1	1	2026-09-23 13:49:09.874524-05
1	2	2026-09-23 13:49:09.874524-05
1	3	2026-09-23 13:49:09.874524-05
1	4	2026-09-23 13:49:09.874524-05
1	5	2026-09-23 13:49:09.874524-05
1	6	2026-09-23 13:49:09.874524-05
1	7	2026-09-23 13:49:09.874524-05
1	8	2026-09-23 13:49:09.874524-05
1	9	2026-09-23 13:49:09.874524-05
1	10	2026-09-23 13:49:09.874524-05
1	11	2026-09-23 13:49:09.874524-05
1	12	2026-09-23 13:49:09.874524-05
1	13	2026-09-23 13:49:09.874524-05
1	14	2026-09-23 13:49:09.874524-05
1	15	2026-09-23 13:49:09.874524-05
1	16	2026-09-23 13:49:09.874524-05
1	17	2026-09-23 13:49:09.874524-05
1	18	2026-09-23 13:49:09.874524-05
1	19	2026-09-23 13:49:09.874524-05
2	2	2026-09-23 13:49:09.874524-05
2	4	2026-09-23 13:49:09.874524-05
2	5	2026-09-23 13:49:09.874524-05
2	6	2026-09-23 13:49:09.874524-05
2	7	2026-09-23 13:49:09.874524-05
2	8	2026-09-23 13:49:09.874524-05
2	9	2026-09-23 13:49:09.874524-05
2	10	2026-09-23 13:49:09.874524-05
2	11	2026-09-23 13:49:09.874524-05
2	12	2026-09-23 13:49:09.874524-05
2	13	2026-09-23 13:49:09.874524-05
2	14	2026-09-23 13:49:09.874524-05
2	15	2026-09-23 13:49:09.874524-05
2	16	2026-09-23 13:49:09.874524-05
2	17	2026-09-23 13:49:09.874524-05
2	18	2026-09-23 13:49:09.874524-05
2	19	2026-09-23 13:49:09.874524-05
3	13	2026-09-23 13:49:09.874524-05
3	14	2026-09-23 13:49:09.874524-05
3	15	2026-09-23 13:49:09.874524-05
3	16	2026-09-23 13:49:09.874524-05
3	17	2026-09-23 13:49:09.874524-05
3	12	2026-09-23 13:49:09.874524-05
4	14	2026-09-23 13:49:09.874524-05
4	17	2026-09-23 13:49:09.874524-05
5	14	2026-09-23 13:49:09.874524-05
5	17	2026-09-23 13:49:09.874524-05
1	20	2026-09-25 18:29:47.973613-05
1	21	2026-09-25 18:29:47.973613-05
2	20	2026-09-25 18:29:47.973613-05
2	21	2026-09-25 18:29:47.973613-05
4	21	2026-09-25 18:29:47.973613-05
3	19	2026-10-19 21:52:02.495132-05
\.


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.roles (id, code, name, description, is_system, is_active, created_at) FROM stdin;
1	SUPERADMIN	Superadministrador	Acceso total al sistema y a todas las instituciones	t	t	2026-09-23 13:49:09.874524-05
2	ADMIN_INSTITUCION	Administrador institucional	Administra la informacion de su institucion	t	t	2026-09-23 13:49:09.874524-05
3	DOCENTE	Docente	Registra notas, asistencia, evaluaciones y horarios	t	t	2026-09-23 13:49:09.874524-05
4	ESTUDIANTE	Estudiante	Consulta sus notas y asistencia	t	t	2026-09-23 13:49:09.874524-05
5	APODERADO	Padre o apoderado	Consulta notas y asistencia de su representado	t	t	2026-09-23 13:49:09.874524-05
\.


--
-- Data for Name: salon_waitlist; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.salon_waitlist (id, salon_id, student_id, "position", status, requested_at) FROM stdin;
\.


--
-- Data for Name: salons; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.salons (id, institution_id, period_id, grade_id, section_id, classroom_id, shift, capacity, is_active, created_at) FROM stdin;
1	1	1	1	\N	1	tarde	35	t	2026-09-23 14:11:02.035255-05
2	1	2	1	\N	\N	noche	40	t	2026-09-23 14:18:47.601963-05
11	1	1	11	\N	1	manana	30	t	2026-09-25 10:12:50.088502-05
12	1	1	12	\N	1	manana	30	t	2026-09-25 10:12:50.088502-05
13	1	1	13	\N	1	manana	30	t	2026-09-25 10:12:50.088502-05
14	1	1	14	\N	1	manana	30	t	2026-09-25 10:12:50.088502-05
15	2	3	15	\N	2	manana	35	t	2026-09-25 10:48:31.270039-05
16	2	3	16	\N	2	manana	35	t	2026-09-25 10:48:31.270039-05
17	2	3	17	\N	3	tarde	35	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: schedules; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schedules (id, institution_id, program_id, grade_id, section_id, subject_id, day_of_week, start_time, end_time, classroom, created_at, assignment_id) FROM stdin;
1	1	1	1	1	1	lunes	07:00:00	07:45:00	A-101	2026-09-23 12:28:50.159093-05	1
2	1	1	1	\N	2	miercoles	07:45:00	08:30:00	A-101	2026-09-23 14:31:58.665184-05	2
3	1	1	1	\N	1	viernes	07:45:00	08:30:00	\N	2026-09-23 14:31:58.701221-05	3
4	1	1	1	\N	11	martes	08:00:00	09:30:00	Aula 101	2026-09-25 10:12:50.088502-05	4
5	1	1	11	\N	12	miercoles	10:00:00	11:30:00	Aula 102	2026-09-25 10:12:50.088502-05	5
6	1	1	12	\N	2	jueves	08:00:00	09:30:00	Lab STEM	2026-09-25 10:12:50.088502-05	6
7	1	1	13	\N	14	viernes	10:00:00	11:30:00	Aula 101	2026-09-25 10:12:50.088502-05	7
8	1	1	14	\N	13	lunes	08:00:00	09:30:00	Aula 102	2026-09-25 10:12:50.088502-05	8
9	1	1	1	\N	1	martes	10:00:00	11:30:00	Aula 101	2026-09-25 10:12:50.088502-05	9
10	2	3	15	\N	15	lunes	08:00:00	09:30:00	Aula A	2026-09-25 10:48:31.270039-05	10
11	2	3	15	\N	16	martes	08:00:00	09:30:00	Aula B	2026-09-25 10:48:31.270039-05	11
12	2	3	16	\N	17	martes	10:00:00	11:30:00	Aula B	2026-09-25 10:48:31.270039-05	12
\.


--
-- Data for Name: sections; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.sections (id, grade_id, name, is_active, created_at) FROM stdin;
1	2	A	t	2026-09-23 12:18:17.824832-05
\.


--
-- Data for Name: solicitudes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.solicitudes (id, institution_id, student_id, tipo_id, enrollment_id, estado, detalle, respuesta, solicitado_por_user_id, resuelto_por_user_id, fecha_solicitud, fecha_resolucion) FROM stdin;
8	1	1	1	\N	APROBADA	Para trámite laboral ante el empleador.	Aprobada. Acercarse a Secretaría Académica para el recojo.	\N	\N	2026-09-25 18:33:52.55315-05	2026-09-25 18:33:53.788199-05
9	1	1	7	\N	PENDIENTE	Egresada del programa; solicito el grado de bachiller.	\N	\N	\N	2026-09-25 18:33:52.55315-05	\N
11	2	16	17	\N	PENDIENTE	Cambio de colegio por motivos familiares.	\N	\N	\N	2026-09-25 18:33:52.55315-05	\N
12	2	17	13	\N	APROBADA	Para trámite de beca municipal.	Aprobada. Entregada en Dirección.	\N	\N	2026-09-25 18:33:52.55315-05	2026-09-25 18:33:53.795117-05
10	1	1	4	\N	APROBADA	Duplicado del carné por pérdida.	\N	\N	1	2026-09-25 18:33:52.55315-05	2026-10-19 22:07:00.454814-05
13	1	1	2	3	CANCELADA	QA visual - solicitud de prueba (se cancelará)	\N	3	\N	2026-10-19 22:25:52.892969-05	\N
\.


--
-- Data for Name: student_attendance; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.student_attendance (id, session_id, enrollment_id, status, created_at) FROM stdin;
3	3	2	tardanza	2026-09-23 14:32:11.268027-05
1	1	1	presente	2026-09-23 12:26:21.805172-05
4	1	2	presente	2026-09-23 14:32:11.276624-05
5	2	2	presente	2026-09-23 15:28:52.789925-05
7	4	6	presente	2026-09-25 10:12:50.088502-05
8	4	11	presente	2026-09-25 10:12:50.088502-05
9	4	16	presente	2026-09-25 10:12:50.088502-05
10	5	6	presente	2026-09-25 10:12:50.088502-05
11	5	11	presente	2026-09-25 10:12:50.088502-05
12	5	16	presente	2026-09-25 10:12:50.088502-05
13	6	6	presente	2026-09-25 10:12:50.088502-05
14	6	11	presente	2026-09-25 10:12:50.088502-05
15	6	16	presente	2026-09-25 10:12:50.088502-05
16	7	6	presente	2026-09-25 10:12:50.088502-05
17	7	11	presente	2026-09-25 10:12:50.088502-05
18	7	16	presente	2026-09-25 10:12:50.088502-05
19	8	6	presente	2026-09-25 10:12:50.088502-05
20	8	11	presente	2026-09-25 10:12:50.088502-05
21	8	16	presente	2026-09-25 10:12:50.088502-05
22	9	6	presente	2026-09-25 10:12:50.088502-05
23	9	11	presente	2026-09-25 10:12:50.088502-05
24	9	16	presente	2026-09-25 10:12:50.088502-05
25	10	6	presente	2026-09-25 10:12:50.088502-05
26	10	11	presente	2026-09-25 10:12:50.088502-05
27	10	16	presente	2026-09-25 10:12:50.088502-05
28	11	6	presente	2026-09-25 10:12:50.088502-05
29	11	11	presente	2026-09-25 10:12:50.088502-05
30	11	16	presente	2026-09-25 10:12:50.088502-05
31	12	7	ausente	2026-09-25 10:12:50.088502-05
32	12	12	presente	2026-09-25 10:12:50.088502-05
33	12	17	presente	2026-09-25 10:12:50.088502-05
34	13	7	ausente	2026-09-25 10:12:50.088502-05
35	13	12	presente	2026-09-25 10:12:50.088502-05
36	13	17	presente	2026-09-25 10:12:50.088502-05
37	14	7	ausente	2026-09-25 10:12:50.088502-05
38	14	12	presente	2026-09-25 10:12:50.088502-05
39	14	17	presente	2026-09-25 10:12:50.088502-05
40	15	7	ausente	2026-09-25 10:12:50.088502-05
41	15	12	presente	2026-09-25 10:12:50.088502-05
42	15	17	presente	2026-09-25 10:12:50.088502-05
43	16	7	ausente	2026-09-25 10:12:50.088502-05
44	16	12	presente	2026-09-25 10:12:50.088502-05
45	16	17	presente	2026-09-25 10:12:50.088502-05
46	17	7	ausente	2026-09-25 10:12:50.088502-05
47	17	12	presente	2026-09-25 10:12:50.088502-05
48	17	17	presente	2026-09-25 10:12:50.088502-05
49	18	7	ausente	2026-09-25 10:12:50.088502-05
50	18	12	presente	2026-09-25 10:12:50.088502-05
51	18	17	presente	2026-09-25 10:12:50.088502-05
52	19	7	ausente	2026-09-25 10:12:50.088502-05
53	19	12	presente	2026-09-25 10:12:50.088502-05
54	19	17	presente	2026-09-25 10:12:50.088502-05
55	20	8	presente	2026-09-25 10:12:50.088502-05
56	20	13	tardanza	2026-09-25 10:12:50.088502-05
57	21	8	presente	2026-09-25 10:12:50.088502-05
58	21	13	tardanza	2026-09-25 10:12:50.088502-05
59	22	8	presente	2026-09-25 10:12:50.088502-05
60	22	13	tardanza	2026-09-25 10:12:50.088502-05
61	23	8	presente	2026-09-25 10:12:50.088502-05
62	23	13	tardanza	2026-09-25 10:12:50.088502-05
63	24	8	presente	2026-09-25 10:12:50.088502-05
64	24	13	tardanza	2026-09-25 10:12:50.088502-05
65	25	8	presente	2026-09-25 10:12:50.088502-05
66	25	13	tardanza	2026-09-25 10:12:50.088502-05
67	26	8	presente	2026-09-25 10:12:50.088502-05
68	26	13	tardanza	2026-09-25 10:12:50.088502-05
69	27	8	presente	2026-09-25 10:12:50.088502-05
70	27	13	tardanza	2026-09-25 10:12:50.088502-05
71	28	9	presente	2026-09-25 10:12:50.088502-05
72	28	14	presente	2026-09-25 10:12:50.088502-05
73	29	9	presente	2026-09-25 10:12:50.088502-05
74	29	14	presente	2026-09-25 10:12:50.088502-05
75	30	9	presente	2026-09-25 10:12:50.088502-05
76	30	14	presente	2026-09-25 10:12:50.088502-05
77	31	9	presente	2026-09-25 10:12:50.088502-05
78	31	14	presente	2026-09-25 10:12:50.088502-05
79	32	9	presente	2026-09-25 10:12:50.088502-05
80	32	14	presente	2026-09-25 10:12:50.088502-05
81	33	9	presente	2026-09-25 10:12:50.088502-05
82	33	14	presente	2026-09-25 10:12:50.088502-05
83	34	9	presente	2026-09-25 10:12:50.088502-05
84	34	14	presente	2026-09-25 10:12:50.088502-05
85	35	9	presente	2026-09-25 10:12:50.088502-05
86	35	14	presente	2026-09-25 10:12:50.088502-05
87	36	10	ausente	2026-09-25 10:12:50.088502-05
88	36	15	presente	2026-09-25 10:12:50.088502-05
89	37	10	ausente	2026-09-25 10:12:50.088502-05
90	37	15	presente	2026-09-25 10:12:50.088502-05
91	38	10	ausente	2026-09-25 10:12:50.088502-05
92	38	15	presente	2026-09-25 10:12:50.088502-05
93	39	10	ausente	2026-09-25 10:12:50.088502-05
94	39	15	presente	2026-09-25 10:12:50.088502-05
95	40	10	ausente	2026-09-25 10:12:50.088502-05
96	40	15	presente	2026-09-25 10:12:50.088502-05
97	41	10	ausente	2026-09-25 10:12:50.088502-05
98	41	15	presente	2026-09-25 10:12:50.088502-05
99	42	10	ausente	2026-09-25 10:12:50.088502-05
100	42	15	presente	2026-09-25 10:12:50.088502-05
101	43	10	ausente	2026-09-25 10:12:50.088502-05
102	43	15	presente	2026-09-25 10:12:50.088502-05
103	44	6	presente	2026-09-25 10:12:50.088502-05
104	44	11	presente	2026-09-25 10:12:50.088502-05
105	44	16	tardanza	2026-09-25 10:12:50.088502-05
106	45	6	presente	2026-09-25 10:12:50.088502-05
107	45	11	presente	2026-09-25 10:12:50.088502-05
108	45	16	tardanza	2026-09-25 10:12:50.088502-05
109	46	6	presente	2026-09-25 10:12:50.088502-05
110	46	11	presente	2026-09-25 10:12:50.088502-05
111	46	16	tardanza	2026-09-25 10:12:50.088502-05
112	47	6	presente	2026-09-25 10:12:50.088502-05
113	47	11	presente	2026-09-25 10:12:50.088502-05
114	47	16	tardanza	2026-09-25 10:12:50.088502-05
115	48	6	presente	2026-09-25 10:12:50.088502-05
116	48	11	presente	2026-09-25 10:12:50.088502-05
117	48	16	tardanza	2026-09-25 10:12:50.088502-05
118	49	6	presente	2026-09-25 10:12:50.088502-05
119	49	11	presente	2026-09-25 10:12:50.088502-05
120	49	16	tardanza	2026-09-25 10:12:50.088502-05
121	50	6	presente	2026-09-25 10:12:50.088502-05
122	50	11	presente	2026-09-25 10:12:50.088502-05
123	50	16	tardanza	2026-09-25 10:12:50.088502-05
124	51	6	presente	2026-09-25 10:12:50.088502-05
125	51	11	presente	2026-09-25 10:12:50.088502-05
126	51	16	tardanza	2026-09-25 10:12:50.088502-05
127	52	18	presente	2026-09-25 10:48:31.270039-05
128	52	19	tardanza	2026-09-25 10:48:31.270039-05
129	52	20	ausente	2026-09-25 10:48:31.270039-05
130	53	18	tardanza	2026-09-25 10:48:31.270039-05
131	53	19	ausente	2026-09-25 10:48:31.270039-05
132	53	20	presente	2026-09-25 10:48:31.270039-05
133	54	18	ausente	2026-09-25 10:48:31.270039-05
134	54	19	presente	2026-09-25 10:48:31.270039-05
135	54	20	presente	2026-09-25 10:48:31.270039-05
136	55	18	presente	2026-09-25 10:48:31.270039-05
137	55	19	presente	2026-09-25 10:48:31.270039-05
138	55	20	presente	2026-09-25 10:48:31.270039-05
139	56	18	presente	2026-09-25 10:48:31.270039-05
140	56	19	tardanza	2026-09-25 10:48:31.270039-05
141	56	20	ausente	2026-09-25 10:48:31.270039-05
142	57	18	tardanza	2026-09-25 10:48:31.270039-05
143	57	19	ausente	2026-09-25 10:48:31.270039-05
144	57	20	presente	2026-09-25 10:48:31.270039-05
145	58	18	ausente	2026-09-25 10:48:31.270039-05
146	58	19	presente	2026-09-25 10:48:31.270039-05
147	58	20	presente	2026-09-25 10:48:31.270039-05
148	59	18	presente	2026-09-25 10:48:31.270039-05
149	59	19	presente	2026-09-25 10:48:31.270039-05
150	59	20	presente	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: student_guardians; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.student_guardians (student_id, guardian_id, relationship, is_primary_contact, authorized_pickup) FROM stdin;
1	1	padre	t	t
16	3	madre	t	t
\.


--
-- Data for Name: students; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.students (id, institution_id, user_id, first_name, last_name, document_type, document_number, birth_date, gender, address, phone, email, representative_name, representative_phone, representative_email, is_active, created_at, person_id) FROM stdin;
1	1	3	María	Gómez	dni	12345678	2005-03-15	\N	\N	\N	maria@example.com	\N	\N	\N	t	2026-09-23 12:21:23.779688-05	1
2	1	\N	Lucia	Ramirez	dni	99999999	2004-03-10	femenino	\N	\N	\N	\N	\N	\N	t	2026-09-23 14:11:18.887947-05	6
3	1	\N	Sofia	Mendoza	dni	88888888	2005-06-15	femenino	\N	\N	\N	\N	\N	\N	t	2026-09-23 14:18:47.815459-05	7
16	2	11	Valentina	Mendoza	dni	20251234	2011-05-10	femenino	\N	\N	valentina.mendoza@demo.edu.pe	\N	\N	doris.mendoza@demo.edu.pe	t	2026-09-25 10:48:31.270039-05	10
17	2	12	Mateo	Rojas	dni	20251235	2011-05-10	masculino	\N	\N	mateo.rojas@demo.edu.pe	\N	\N	doris.mendoza@demo.edu.pe	t	2026-09-25 10:48:31.270039-05	11
18	2	13	Lucía	Torres	dni	20251236	2011-05-10	femenino	\N	\N	lucia.torres@demo.edu.pe	\N	\N	doris.mendoza@demo.edu.pe	t	2026-09-25 10:48:31.270039-05	12
19	2	14	Diego	Ramos	dni	20251237	2011-05-10	masculino	\N	\N	diego.ramos@demo.edu.pe	\N	\N	doris.mendoza@demo.edu.pe	t	2026-09-25 10:48:31.270039-05	13
4	1	\N	Ana	García	dni	DEMO001	2005-02-05	masculino	\N	\N	demo1@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	15
5	1	\N	Luis	Pérez	dni	DEMO002	2006-03-05	femenino	\N	\N	demo2@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	16
6	1	\N	María	Fernández	dni	DEMO003	2007-04-05	masculino	\N	\N	demo3@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	17
7	1	\N	Carlos	Rodríguez	dni	DEMO004	2004-05-05	femenino	\N	\N	demo4@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	18
8	1	\N	Lucía	López	dni	DEMO005	2005-06-05	masculino	\N	\N	demo5@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	19
9	1	\N	Diego	Martínez	dni	DEMO006	2006-07-05	femenino	\N	\N	demo6@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	20
10	1	\N	Sofía	Sánchez	dni	DEMO007	2007-08-05	masculino	\N	\N	demo7@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	21
11	1	\N	Martín	Ramírez	dni	DEMO008	2004-09-05	femenino	\N	\N	demo8@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	22
12	1	\N	Valeria	Torres	dni	DEMO009	2005-10-05	masculino	\N	\N	demo9@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	23
13	1	\N	Andrés	Flores	dni	DEMO010	2006-11-05	femenino	\N	\N	demo10@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	24
14	1	\N	Camila	Rivera	dni	DEMO011	2007-12-05	masculino	\N	\N	demo11@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	25
15	1	\N	Jorge	Castillo	dni	DEMO012	2004-01-05	femenino	\N	\N	demo12@tec.edu.pe	\N	\N	\N	t	2026-09-25 10:12:50.088502-05	26
\.


--
-- Data for Name: study_plan_courses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.study_plan_courses (id, plan_id, subject_id, credits, is_required, order_index) FROM stdin;
1	1	1	\N	t	1
3	1	2	6	t	2
12	1	11	4	t	3
13	1	12	3	t	4
14	1	13	3	t	5
15	1	14	2	t	6
16	2	15	0	t	1
17	2	16	0	t	2
18	2	17	0	t	3
19	2	18	0	t	4
\.


--
-- Data for Name: study_plans; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.study_plans (id, institution_id, program_id, name, description, total_credits, is_active, created_at) FROM stdin;
1	1	1	Malla Ing. Sistemas 2026	Plan oficial	200	t	2026-09-23 14:11:18.779209-05
2	2	3	Plan Secundaria 2026	Malla anual de Secundaria (demo)	0	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: subjects; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.subjects (id, institution_id, program_id, grade_id, name, code, credits, weekly_hours, is_active, created_at) FROM stdin;
1	1	1	\N	Programación I	PRO-101	4	6	t	2026-09-23 12:18:17.779554-05
2	1	1	1	Programacion II	PRO2	4	4	t	2026-09-23 14:11:18.750973-05
11	1	1	\N	Base de Datos	BD	4	4	t	2026-09-25 10:12:50.088502-05
12	1	1	\N	Ingeniería de Software	ISW	3	3	t	2026-09-25 10:12:50.088502-05
13	1	1	\N	Redes y Comunicaciones	RED	3	3	t	2026-09-25 10:12:50.088502-05
14	1	1	\N	Matemática Aplicada	MAT	2	3	t	2026-09-25 10:12:50.088502-05
15	2	3	\N	Matemática	MAT	0	5	t	2026-09-25 10:48:31.270039-05
16	2	3	\N	Comunicación	COM	0	5	t	2026-09-25 10:48:31.270039-05
17	2	3	\N	Ciencias y Tecnología	CYT	0	4	t	2026-09-25 10:48:31.270039-05
18	2	3	\N	Inglés	ING	0	3	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: subperiods; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.subperiods (id, institution_id, period_id, name, "position", is_active, is_closed, created_at) FROM stdin;
1	1	1	Período completo	1	t	f	2026-09-23 14:44:08.756385-05
2	1	2	Período completo	1	f	f	2026-09-23 14:44:08.756385-05
3	1	1	Bimestre 1	2	f	t	2026-09-23 14:50:41.133502-05
5	2	3	Bimestre I	1	t	f	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: teacher_assignments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.teacher_assignments (id, institution_id, period_id, teacher_id, subject_id, program_id, grade_id, section_id, salon_id, is_active, created_at) FROM stdin;
1	1	\N	\N	1	1	1	1	\N	t	2026-09-23 14:31:22.696801-05
2	1	\N	1	2	1	1	\N	1	t	2026-09-23 14:31:58.665184-05
3	1	\N	2	1	1	1	\N	1	t	2026-09-23 14:31:58.701221-05
4	1	\N	\N	11	1	1	\N	1	t	2026-09-25 10:12:50.088502-05
5	1	\N	\N	12	1	11	\N	11	t	2026-09-25 10:12:50.088502-05
6	1	\N	\N	2	1	12	\N	12	t	2026-09-25 10:12:50.088502-05
7	1	\N	\N	14	1	13	\N	13	t	2026-09-25 10:12:50.088502-05
8	1	\N	\N	13	1	14	\N	14	t	2026-09-25 10:12:50.088502-05
9	1	\N	\N	1	1	1	\N	1	t	2026-09-25 10:12:50.088502-05
10	2	\N	3	15	3	15	\N	15	t	2026-09-25 10:48:31.270039-05
11	2	\N	4	16	3	15	\N	15	t	2026-09-25 10:48:31.270039-05
12	2	\N	3	17	3	16	\N	16	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: teachers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.teachers (id, institution_id, person_id, user_id, code, specialty, hire_date, is_active, created_at) FROM stdin;
1	1	2	2	D002	\N	2026-09-23	t	2026-09-23 14:01:23.084541-05
2	1	3	4	D003	Álgebra Lineal	\N	t	2026-09-23 14:02:13.413441-05
3	2	8	9	D008	Matemática	2023-03-01	t	2026-09-25 10:48:31.270039-05
4	2	9	10	D009	Comunicación	2023-03-01	t	2026-09-25 10:48:31.270039-05
\.


--
-- Data for Name: tipos_solicitud; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tipos_solicitud (id, institution_id, code, name, description, requires_enrollment, is_active, created_at) FROM stdin;
1	1	constancia-estudios	Constancia de estudios	\N	t	t	2026-09-25 18:29:48.169329-05
2	1	constancia-matricula	Constancia de matrícula	\N	t	t	2026-09-25 18:29:48.169329-05
3	1	certificado-estudios	Certificado de estudios	\N	t	t	2026-09-25 18:29:48.169329-05
4	1	carnet-universitario	Carné universitario	\N	t	t	2026-09-25 18:29:48.169329-05
5	1	duplicado-carnet	Duplicado de carné universitario	\N	t	t	2026-09-25 18:29:48.169329-05
6	1	constancia-egresado	Constancia de egresado	\N	t	t	2026-09-25 18:29:48.169329-05
7	1	solicitud-bachiller	Solicitud de grado de bachiller	\N	t	t	2026-09-25 18:29:48.169329-05
8	1	solicitud-titulo	Solicitud de título profesional	\N	t	t	2026-09-25 18:29:48.169329-05
9	1	transferencia	Documento de transferencia	\N	t	t	2026-09-25 18:29:48.169329-05
10	1	egreso	Trámite de egreso	\N	t	t	2026-09-25 18:29:48.169329-05
11	1	retiro-programa	Retiro del programa	\N	t	t	2026-09-25 18:29:48.169329-05
12	1	convalidacion	Convalidación de cursos	\N	t	t	2026-09-25 18:29:48.169329-05
13	2	constancia-estudios	Constancia de estudios	\N	t	t	2026-09-25 18:29:48.169329-05
14	2	constancia-matricula	Constancia de matrícula	\N	t	t	2026-09-25 18:29:48.169329-05
15	2	certificado-estudios	Certificado de estudios	\N	t	t	2026-09-25 18:29:48.169329-05
16	2	constancia-no-adeudo	Constancia de no adeudo	\N	t	t	2026-09-25 18:29:48.169329-05
17	2	traslado	Documento de traslado	\N	t	t	2026-09-25 18:29:48.169329-05
18	2	retiro-colegio	Retiro del colegio	\N	t	t	2026-09-25 18:29:48.169329-05
19	2	duplicado-boletas	Duplicado de boletas y certificados	\N	t	t	2026-09-25 18:29:48.169329-05
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, username, email, full_name, hashed_password, is_active, created_at, institution_id, role_id, person_id) FROM stdin;
1	admin	admin@sysacademic.edu	Administrador del Sistema	$2b$12$0i4lytrLyU2FxWeufodvfeXCW2YmvTc8H97ZwPTKzEdufHPOEZVIq	t	2026-09-23 11:44:48.847285-05	\N	1	\N
7	admin.uni	admin.uni@demo.edu.pe	Administrador de la Universidad	$2b$12$79ebV0hBi9MYl5oa..FOme/aOIghzfChhHJcCyFHTIiFZsescpoi6	t	2026-09-25 10:48:31.270039-05	1	2	\N
8	admin.colegio	admin.colegio@demo.edu.pe	Administrador del Colegio	$2b$12$ekfNKDpRDtCmoDt17PlDJuwf857dQXpmeK5T.U6OY1GYc4MoOvQ0e	t	2026-09-25 10:48:31.270039-05	2	2	\N
9	prof.carla	prof.carla@demo.edu.pe	Carla Mendoza	$2b$12$u9PLDncQqrBLYls2sLqzuOuKmiLaemIPpbzIXo/tRx9Y1iejpVTbS	t	2026-09-25 10:48:31.270039-05	2	3	\N
10	prof.rosa	prof.rosa@demo.edu.pe	Rosa Quispe	$2b$12$B/ptRPV3SZO2nUa//xEKUeuwJGq34Snf1nyw2soKabCSAGXjosc1.	t	2026-09-25 10:48:31.270039-05	2	3	\N
15	dni.10105050	dni.10105050@demo.edu.pe	Doris Mendoza	$2b$12$G./bJGMFl65rFU8QX3no9epo5OI03OjbLOOlyWOR.Eo/hlYt7zBJ2	t	2026-09-25 10:48:31.270039-05	2	5	\N
11	dni.20251234	dni.20251234@demo.edu.pe	Valentina Mendoza	$2b$12$low8V8Aa9gYyOI/Zp25r8ecsJ/K9euYirBDmcot9V6c8ygGWY/0Zq	t	2026-09-25 10:48:31.270039-05	2	4	10
12	dni.20251235	dni.20251235@demo.edu.pe	Mateo Rojas	$2b$12$2jASLrQloXwUP6TULh2kVeTjDFKf1/nwDz9yFYXxwryI64IZ.DZL6	t	2026-09-25 10:48:31.270039-05	2	4	11
13	dni.20251236	dni.20251236@demo.edu.pe	Lucía Torres	$2b$12$hDZRiEZQh1YdGuUEaoe0yOywU/ttPajtDfbZvnb9PQOOJEapbDND.	t	2026-09-25 10:48:31.270039-05	2	4	12
14	dni.20251237	dni.20251237@demo.edu.pe	Diego Ramos	$2b$12$REnnyQQL7x34XhfrFMDoguZucJoMT/HgAx20zmAM3Ibufqzp.WA8u	t	2026-09-25 10:48:31.270039-05	2	4	13
2	prof.juan	juan@prof.edu	Juan Pérez	$2b$12$aCDe3DtfhRt0cqjVylPoFeY4dsnTswyru5DMkmkrohByy5GDWPPji	t	2026-09-23 11:46:08.456293-05	1	3	2
3	dni.12345678	maria@example.com	María Gómez	$2b$12$c9zQvwKJa1tAUodp5ArcdeIZB4u556SqKtnmYRrzlOq5cGDyVwOLG	t	2026-09-23 12:21:23.779688-05	1	4	1
4	dni.87654321	ana.torres@prof.edu	Ana Torres	$2b$12$oKwKsnJy6xY.2LTf25wIM.UGUDZbNCX3.NCcsjwWvj/eJ4qkS3BCm	t	2026-09-23 14:02:13.413441-05	1	3	3
5	dni.11122233	dni.11122233@sysacademic.edu	Carlos Gómez	$2b$12$zXtx7TK1XQGybp1XiK/hdegglO5gGC69QT5ZouAKJd3BAfM6GYqu2	t	2026-09-23 14:02:13.936152-05	1	5	4
\.


--
-- Name: academic_periods_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.academic_periods_id_seq', 3, true);


--
-- Name: academic_programs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.academic_programs_id_seq', 3, true);


--
-- Name: attendance_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.attendance_id_seq', 1, true);


--
-- Name: auditoria_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.auditoria_id_seq', 7, true);


--
-- Name: becas_convenios_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.becas_convenios_id_seq', 1, true);


--
-- Name: class_sessions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.class_sessions_id_seq', 59, true);


--
-- Name: classrooms_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.classrooms_id_seq', 3, true);


--
-- Name: configuracion_institucion_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.configuracion_institucion_id_seq', 2, true);


--
-- Name: cuentas_por_cobrar_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.cuentas_por_cobrar_id_seq', 32, true);


--
-- Name: enrollment_courses_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.enrollment_courses_id_seq', 94, true);


--
-- Name: enrollments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.enrollments_id_seq', 21, true);


--
-- Name: estudiante_beneficios_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.estudiante_beneficios_id_seq', 2, true);


--
-- Name: evaluation_types_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.evaluation_types_id_seq', 8, true);


--
-- Name: evaluations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.evaluations_id_seq', 35, true);


--
-- Name: expedientes_egreso_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.expedientes_egreso_id_seq', 1, true);


--
-- Name: grade_levels_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.grade_levels_id_seq', 17, true);


--
-- Name: grading_scales_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.grading_scales_id_seq', 2, true);


--
-- Name: guardians_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.guardians_id_seq', 3, true);


--
-- Name: institutions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.institutions_id_seq', 2, true);


--
-- Name: notas_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.notas_id_seq', 73, true);


--
-- Name: pago_detalles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pago_detalles_id_seq', 27, true);


--
-- Name: pagos_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pagos_id_seq', 27, true);


--
-- Name: payment_concepts_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.payment_concepts_id_seq', 5, true);


--
-- Name: payments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.payments_id_seq', 1, true);


--
-- Name: permissions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.permissions_id_seq', 21, true);


--
-- Name: persons_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.persons_id_seq', 26, true);


--
-- Name: roles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.roles_id_seq', 5, true);


--
-- Name: salon_waitlist_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.salon_waitlist_id_seq', 5, true);


--
-- Name: salons_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.salons_id_seq', 17, true);


--
-- Name: schedules_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.schedules_id_seq', 12, true);


--
-- Name: sections_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.sections_id_seq', 1, true);


--
-- Name: solicitudes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.solicitudes_id_seq', 13, true);


--
-- Name: student_attendance_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.student_attendance_id_seq', 150, true);


--
-- Name: students_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.students_id_seq', 19, true);


--
-- Name: study_plan_courses_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.study_plan_courses_id_seq', 19, true);


--
-- Name: study_plans_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.study_plans_id_seq', 2, true);


--
-- Name: subjects_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.subjects_id_seq', 18, true);


--
-- Name: subperiods_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.subperiods_id_seq', 5, true);


--
-- Name: teacher_assignments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.teacher_assignments_id_seq', 12, true);


--
-- Name: teachers_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.teachers_id_seq', 4, true);


--
-- Name: tipos_solicitud_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.tipos_solicitud_id_seq', 20, true);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.users_id_seq', 15, true);


--
-- Name: academic_periods academic_periods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_periods
    ADD CONSTRAINT academic_periods_pkey PRIMARY KEY (id);


--
-- Name: academic_programs academic_programs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_programs
    ADD CONSTRAINT academic_programs_pkey PRIMARY KEY (id);


--
-- Name: attendance attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_pkey PRIMARY KEY (id);


--
-- Name: auditoria auditoria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria
    ADD CONSTRAINT auditoria_pkey PRIMARY KEY (id);


--
-- Name: becas_convenios becas_convenios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.becas_convenios
    ADD CONSTRAINT becas_convenios_pkey PRIMARY KEY (id);


--
-- Name: class_sessions class_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_sessions
    ADD CONSTRAINT class_sessions_pkey PRIMARY KEY (id);


--
-- Name: classrooms classrooms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT classrooms_pkey PRIMARY KEY (id);


--
-- Name: configuracion_institucion configuracion_institucion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_institucion
    ADD CONSTRAINT configuracion_institucion_pkey PRIMARY KEY (id);


--
-- Name: cuentas_por_cobrar cuentas_por_cobrar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT cuentas_por_cobrar_pkey PRIMARY KEY (id);


--
-- Name: enrollment_courses enrollment_courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_courses
    ADD CONSTRAINT enrollment_courses_pkey PRIMARY KEY (id);


--
-- Name: enrollments enrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_pkey PRIMARY KEY (id);


--
-- Name: estudiante_beneficios estudiante_beneficios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT estudiante_beneficios_pkey PRIMARY KEY (id);


--
-- Name: evaluation_types evaluation_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_types
    ADD CONSTRAINT evaluation_types_pkey PRIMARY KEY (id);


--
-- Name: evaluations evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_pkey PRIMARY KEY (id);


--
-- Name: expedientes_egreso expedientes_egreso_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expedientes_egreso
    ADD CONSTRAINT expedientes_egreso_pkey PRIMARY KEY (id);


--
-- Name: grade_levels grade_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grade_levels
    ADD CONSTRAINT grade_levels_pkey PRIMARY KEY (id);


--
-- Name: grading_scales grading_scales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grading_scales
    ADD CONSTRAINT grading_scales_pkey PRIMARY KEY (id);


--
-- Name: guardians guardians_person_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_person_id_key UNIQUE (person_id);


--
-- Name: guardians guardians_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_pkey PRIMARY KEY (id);


--
-- Name: guardians guardians_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_user_id_key UNIQUE (user_id);


--
-- Name: institutions institutions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions
    ADD CONSTRAINT institutions_pkey PRIMARY KEY (id);


--
-- Name: institutions institutions_ruc_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.institutions
    ADD CONSTRAINT institutions_ruc_key UNIQUE (ruc);


--
-- Name: notas notas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notas
    ADD CONSTRAINT notas_pkey PRIMARY KEY (id);


--
-- Name: pago_detalles pago_detalles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago_detalles
    ADD CONSTRAINT pago_detalles_pkey PRIMARY KEY (id);


--
-- Name: pagos pagos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_pkey PRIMARY KEY (id);


--
-- Name: payment_concepts payment_concepts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_concepts
    ADD CONSTRAINT payment_concepts_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: persons persons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons
    ADD CONSTRAINT persons_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: salon_waitlist salon_waitlist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salon_waitlist
    ADD CONSTRAINT salon_waitlist_pkey PRIMARY KEY (id);


--
-- Name: salons salons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_pkey PRIMARY KEY (id);


--
-- Name: schedules schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_pkey PRIMARY KEY (id);


--
-- Name: sections sections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sections
    ADD CONSTRAINT sections_pkey PRIMARY KEY (id);


--
-- Name: solicitudes solicitudes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_pkey PRIMARY KEY (id);


--
-- Name: student_attendance student_attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_attendance
    ADD CONSTRAINT student_attendance_pkey PRIMARY KEY (id);


--
-- Name: student_guardians student_guardians_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_guardians
    ADD CONSTRAINT student_guardians_pkey PRIMARY KEY (student_id, guardian_id);


--
-- Name: students students_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_pkey PRIMARY KEY (id);


--
-- Name: students students_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_user_id_key UNIQUE (user_id);


--
-- Name: study_plan_courses study_plan_courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plan_courses
    ADD CONSTRAINT study_plan_courses_pkey PRIMARY KEY (id);


--
-- Name: study_plans study_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans
    ADD CONSTRAINT study_plans_pkey PRIMARY KEY (id);


--
-- Name: subjects subjects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_pkey PRIMARY KEY (id);


--
-- Name: subperiods subperiods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subperiods
    ADD CONSTRAINT subperiods_pkey PRIMARY KEY (id);


--
-- Name: teacher_assignments teacher_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_pkey PRIMARY KEY (id);


--
-- Name: teachers teachers_person_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_person_id_key UNIQUE (person_id);


--
-- Name: teachers teachers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_pkey PRIMARY KEY (id);


--
-- Name: teachers teachers_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_user_id_key UNIQUE (user_id);


--
-- Name: tipos_solicitud tipos_solicitud_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_solicitud
    ADD CONSTRAINT tipos_solicitud_pkey PRIMARY KEY (id);


--
-- Name: attendance uq_attendance_enrollment_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT uq_attendance_enrollment_date UNIQUE (enrollment_id, date);


--
-- Name: student_attendance uq_attendance_session_enrollment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_attendance
    ADD CONSTRAINT uq_attendance_session_enrollment UNIQUE (session_id, enrollment_id);


--
-- Name: estudiante_beneficios uq_beneficio_enrollment_beca; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT uq_beneficio_enrollment_beca UNIQUE (enrollment_id, beca_id);


--
-- Name: payment_concepts uq_concept_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_concepts
    ADD CONSTRAINT uq_concept_code UNIQUE (institution_id, code);


--
-- Name: configuracion_institucion uq_config_institution; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_institucion
    ADD CONSTRAINT uq_config_institution UNIQUE (institution_id);


--
-- Name: cuentas_por_cobrar uq_cuenta_enrollment_concept_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT uq_cuenta_enrollment_concept_period UNIQUE (enrollment_id, concept_id, period_id);


--
-- Name: enrollment_courses uq_enrollment_course_subject; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_courses
    ADD CONSTRAINT uq_enrollment_course_subject UNIQUE (enrollment_id, subject_id);


--
-- Name: enrollments uq_enrollment_student_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT uq_enrollment_student_period UNIQUE (student_id, period_id);


--
-- Name: evaluations uq_evaluation_group; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT uq_evaluation_group UNIQUE (period_id, subject_id, salon_id, evaluation_type_id);


--
-- Name: evaluation_types uq_evaluation_type_institution_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_types
    ADD CONSTRAINT uq_evaluation_type_institution_code UNIQUE (institution_id, code);


--
-- Name: expedientes_egreso uq_expediente_enrollment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expedientes_egreso
    ADD CONSTRAINT uq_expediente_enrollment UNIQUE (enrollment_id);


--
-- Name: notas uq_nota_evaluation_enrollment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notas
    ADD CONSTRAINT uq_nota_evaluation_enrollment UNIQUE (evaluation_id, enrollment_id);


--
-- Name: payments uq_payment_enrollment_concept_period; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT uq_payment_enrollment_concept_period UNIQUE (enrollment_id, concept_id, period_id);


--
-- Name: persons uq_person_document; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons
    ADD CONSTRAINT uq_person_document UNIQUE (document_type, document_number);


--
-- Name: study_plan_courses uq_plan_course_subject; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plan_courses
    ADD CONSTRAINT uq_plan_course_subject UNIQUE (plan_id, subject_id);


--
-- Name: salons uq_salon_period_grade_section; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT uq_salon_period_grade_section UNIQUE (period_id, grade_id, section_id);


--
-- Name: class_sessions uq_session_assignment_date; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_sessions
    ADD CONSTRAINT uq_session_assignment_date UNIQUE (assignment_id, session_date);


--
-- Name: students uq_student_document; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT uq_student_document UNIQUE (institution_id, document_type, document_number);


--
-- Name: subperiods uq_subperiod_period_position; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subperiods
    ADD CONSTRAINT uq_subperiod_period_position UNIQUE (period_id, "position");


--
-- Name: teacher_assignments uq_teacher_assignment_group; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT uq_teacher_assignment_group UNIQUE (period_id, teacher_id, subject_id, program_id, grade_id, section_id, salon_id);


--
-- Name: teachers uq_teacher_institution_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT uq_teacher_institution_code UNIQUE (institution_id, code);


--
-- Name: tipos_solicitud uq_tipo_solicitud_institucion_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_solicitud
    ADD CONSTRAINT uq_tipo_solicitud_institucion_code UNIQUE (institution_id, code);


--
-- Name: salon_waitlist uq_waitlist_salon_student; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salon_waitlist
    ADD CONSTRAINT uq_waitlist_salon_student UNIQUE (salon_id, student_id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: ix_academic_periods_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_academic_periods_institution_id ON public.academic_periods USING btree (institution_id);


--
-- Name: ix_academic_periods_period_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_academic_periods_period_type ON public.academic_periods USING btree (period_type);


--
-- Name: ix_academic_programs_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_academic_programs_institution_id ON public.academic_programs USING btree (institution_id);


--
-- Name: ix_academic_programs_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_academic_programs_kind ON public.academic_programs USING btree (kind);


--
-- Name: ix_attendance_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_attendance_date ON public.attendance USING btree (date);


--
-- Name: ix_attendance_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_attendance_enrollment_id ON public.attendance USING btree (enrollment_id);


--
-- Name: ix_attendance_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_attendance_status ON public.attendance USING btree (status);


--
-- Name: ix_auditoria_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_fecha ON public.auditoria USING btree (fecha);


--
-- Name: ix_auditoria_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_institution_id ON public.auditoria USING btree (institution_id);


--
-- Name: ix_auditoria_operacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_operacion ON public.auditoria USING btree (operacion);


--
-- Name: ix_auditoria_tabla; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_tabla ON public.auditoria USING btree (tabla);


--
-- Name: ix_auditoria_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_auditoria_user_id ON public.auditoria USING btree (user_id);


--
-- Name: ix_becas_convenios_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_becas_convenios_institution_id ON public.becas_convenios USING btree (institution_id);


--
-- Name: ix_becas_convenios_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_becas_convenios_tipo ON public.becas_convenios USING btree (tipo);


--
-- Name: ix_class_sessions_assignment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_class_sessions_assignment_id ON public.class_sessions USING btree (assignment_id);


--
-- Name: ix_class_sessions_salon_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_class_sessions_salon_id ON public.class_sessions USING btree (salon_id);


--
-- Name: ix_class_sessions_session_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_class_sessions_session_date ON public.class_sessions USING btree (session_date);


--
-- Name: ix_class_sessions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_class_sessions_status ON public.class_sessions USING btree (status);


--
-- Name: ix_classrooms_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_classrooms_institution_id ON public.classrooms USING btree (institution_id);


--
-- Name: ix_configuracion_institucion_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_configuracion_institucion_institution_id ON public.configuracion_institucion USING btree (institution_id);


--
-- Name: ix_cuentas_por_cobrar_concept_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_cuentas_por_cobrar_concept_id ON public.cuentas_por_cobrar USING btree (concept_id);


--
-- Name: ix_cuentas_por_cobrar_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_cuentas_por_cobrar_enrollment_id ON public.cuentas_por_cobrar USING btree (enrollment_id);


--
-- Name: ix_cuentas_por_cobrar_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_cuentas_por_cobrar_estado ON public.cuentas_por_cobrar USING btree (estado);


--
-- Name: ix_cuentas_por_cobrar_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_cuentas_por_cobrar_institution_id ON public.cuentas_por_cobrar USING btree (institution_id);


--
-- Name: ix_cuentas_por_cobrar_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_cuentas_por_cobrar_period_id ON public.cuentas_por_cobrar USING btree (period_id);


--
-- Name: ix_enrollment_courses_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollment_courses_enrollment_id ON public.enrollment_courses USING btree (enrollment_id);


--
-- Name: ix_enrollment_courses_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollment_courses_subject_id ON public.enrollment_courses USING btree (subject_id);


--
-- Name: ix_enrollments_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_grade_id ON public.enrollments USING btree (grade_id);


--
-- Name: ix_enrollments_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_period_id ON public.enrollments USING btree (period_id);


--
-- Name: ix_enrollments_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_program_id ON public.enrollments USING btree (program_id);


--
-- Name: ix_enrollments_section_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_section_id ON public.enrollments USING btree (section_id);


--
-- Name: ix_enrollments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_status ON public.enrollments USING btree (status);


--
-- Name: ix_enrollments_student_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_enrollments_student_id ON public.enrollments USING btree (student_id);


--
-- Name: ix_estudiante_beneficios_beca_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_estudiante_beneficios_beca_id ON public.estudiante_beneficios USING btree (beca_id);


--
-- Name: ix_estudiante_beneficios_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_estudiante_beneficios_enrollment_id ON public.estudiante_beneficios USING btree (enrollment_id);


--
-- Name: ix_estudiante_beneficios_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_estudiante_beneficios_institution_id ON public.estudiante_beneficios USING btree (institution_id);


--
-- Name: ix_estudiante_beneficios_student_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_estudiante_beneficios_student_id ON public.estudiante_beneficios USING btree (student_id);


--
-- Name: ix_evaluation_types_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluation_types_institution_id ON public.evaluation_types USING btree (institution_id);


--
-- Name: ix_evaluations_evaluation_type_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_evaluation_type_id ON public.evaluations USING btree (evaluation_type_id);


--
-- Name: ix_evaluations_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_institution_id ON public.evaluations USING btree (institution_id);


--
-- Name: ix_evaluations_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_period_id ON public.evaluations USING btree (period_id);


--
-- Name: ix_evaluations_salon_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_salon_id ON public.evaluations USING btree (salon_id);


--
-- Name: ix_evaluations_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_subject_id ON public.evaluations USING btree (subject_id);


--
-- Name: ix_evaluations_subperiod_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_evaluations_subperiod_id ON public.evaluations USING btree (subperiod_id);


--
-- Name: ix_expedientes_egreso_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_expedientes_egreso_enrollment_id ON public.expedientes_egreso USING btree (enrollment_id);


--
-- Name: ix_expedientes_egreso_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_expedientes_egreso_institution_id ON public.expedientes_egreso USING btree (institution_id);


--
-- Name: ix_grade_levels_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_grade_levels_program_id ON public.grade_levels USING btree (program_id);


--
-- Name: ix_grading_scales_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_grading_scales_institution_id ON public.grading_scales USING btree (institution_id);


--
-- Name: ix_guardians_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_guardians_institution_id ON public.guardians USING btree (institution_id);


--
-- Name: ix_institutions_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_institutions_type ON public.institutions USING btree (type);


--
-- Name: ix_notas_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notas_enrollment_id ON public.notas USING btree (enrollment_id);


--
-- Name: ix_notas_evaluation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notas_evaluation_id ON public.notas USING btree (evaluation_id);


--
-- Name: ix_pago_detalles_cuenta_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pago_detalles_cuenta_id ON public.pago_detalles USING btree (cuenta_id);


--
-- Name: ix_pago_detalles_pago_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pago_detalles_pago_id ON public.pago_detalles USING btree (pago_id);


--
-- Name: ix_pagos_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_enrollment_id ON public.pagos USING btree (enrollment_id);


--
-- Name: ix_pagos_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_estado ON public.pagos USING btree (estado);


--
-- Name: ix_pagos_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_institution_id ON public.pagos USING btree (institution_id);


--
-- Name: ix_pagos_medio; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_medio ON public.pagos USING btree (medio);


--
-- Name: ix_payment_concepts_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payment_concepts_code ON public.payment_concepts USING btree (code);


--
-- Name: ix_payment_concepts_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payment_concepts_institution_id ON public.payment_concepts USING btree (institution_id);


--
-- Name: ix_payments_concept_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payments_concept_id ON public.payments USING btree (concept_id);


--
-- Name: ix_payments_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payments_enrollment_id ON public.payments USING btree (enrollment_id);


--
-- Name: ix_payments_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payments_institution_id ON public.payments USING btree (institution_id);


--
-- Name: ix_payments_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payments_period_id ON public.payments USING btree (period_id);


--
-- Name: ix_payments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_payments_status ON public.payments USING btree (status);


--
-- Name: ix_permissions_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_permissions_code ON public.permissions USING btree (code);


--
-- Name: ix_permissions_module; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_permissions_module ON public.permissions USING btree (module);


--
-- Name: ix_persons_document_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_persons_document_number ON public.persons USING btree (document_number);


--
-- Name: ix_roles_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_roles_code ON public.roles USING btree (code);


--
-- Name: ix_salon_waitlist_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salon_waitlist_position ON public.salon_waitlist USING btree ("position");


--
-- Name: ix_salon_waitlist_salon_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salon_waitlist_salon_id ON public.salon_waitlist USING btree (salon_id);


--
-- Name: ix_salon_waitlist_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salon_waitlist_status ON public.salon_waitlist USING btree (status);


--
-- Name: ix_salon_waitlist_student_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salon_waitlist_student_id ON public.salon_waitlist USING btree (student_id);


--
-- Name: ix_salons_classroom_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_classroom_id ON public.salons USING btree (classroom_id);


--
-- Name: ix_salons_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_grade_id ON public.salons USING btree (grade_id);


--
-- Name: ix_salons_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_institution_id ON public.salons USING btree (institution_id);


--
-- Name: ix_salons_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_period_id ON public.salons USING btree (period_id);


--
-- Name: ix_salons_section_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_section_id ON public.salons USING btree (section_id);


--
-- Name: ix_salons_shift; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_salons_shift ON public.salons USING btree (shift);


--
-- Name: ix_schedules_day_of_week; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_day_of_week ON public.schedules USING btree (day_of_week);


--
-- Name: ix_schedules_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_grade_id ON public.schedules USING btree (grade_id);


--
-- Name: ix_schedules_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_institution_id ON public.schedules USING btree (institution_id);


--
-- Name: ix_schedules_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_program_id ON public.schedules USING btree (program_id);


--
-- Name: ix_schedules_section_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_section_id ON public.schedules USING btree (section_id);


--
-- Name: ix_schedules_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_schedules_subject_id ON public.schedules USING btree (subject_id);


--
-- Name: ix_sections_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sections_grade_id ON public.sections USING btree (grade_id);


--
-- Name: ix_solicitudes_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_solicitudes_enrollment_id ON public.solicitudes USING btree (enrollment_id);


--
-- Name: ix_solicitudes_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_solicitudes_estado ON public.solicitudes USING btree (estado);


--
-- Name: ix_solicitudes_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_solicitudes_institution_id ON public.solicitudes USING btree (institution_id);


--
-- Name: ix_solicitudes_student_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_solicitudes_student_id ON public.solicitudes USING btree (student_id);


--
-- Name: ix_solicitudes_tipo_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_solicitudes_tipo_id ON public.solicitudes USING btree (tipo_id);


--
-- Name: ix_student_attendance_enrollment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_student_attendance_enrollment_id ON public.student_attendance USING btree (enrollment_id);


--
-- Name: ix_student_attendance_session_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_student_attendance_session_id ON public.student_attendance USING btree (session_id);


--
-- Name: ix_student_attendance_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_student_attendance_status ON public.student_attendance USING btree (status);


--
-- Name: ix_students_document_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_students_document_number ON public.students USING btree (document_number);


--
-- Name: ix_students_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_students_institution_id ON public.students USING btree (institution_id);


--
-- Name: ix_study_plan_courses_plan_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_study_plan_courses_plan_id ON public.study_plan_courses USING btree (plan_id);


--
-- Name: ix_study_plan_courses_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_study_plan_courses_subject_id ON public.study_plan_courses USING btree (subject_id);


--
-- Name: ix_study_plans_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_study_plans_institution_id ON public.study_plans USING btree (institution_id);


--
-- Name: ix_study_plans_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_study_plans_program_id ON public.study_plans USING btree (program_id);


--
-- Name: ix_subjects_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subjects_grade_id ON public.subjects USING btree (grade_id);


--
-- Name: ix_subjects_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subjects_institution_id ON public.subjects USING btree (institution_id);


--
-- Name: ix_subjects_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subjects_program_id ON public.subjects USING btree (program_id);


--
-- Name: ix_subperiods_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subperiods_institution_id ON public.subperiods USING btree (institution_id);


--
-- Name: ix_subperiods_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_subperiods_period_id ON public.subperiods USING btree (period_id);


--
-- Name: ix_teacher_assignments_grade_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_grade_id ON public.teacher_assignments USING btree (grade_id);


--
-- Name: ix_teacher_assignments_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_institution_id ON public.teacher_assignments USING btree (institution_id);


--
-- Name: ix_teacher_assignments_period_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_period_id ON public.teacher_assignments USING btree (period_id);


--
-- Name: ix_teacher_assignments_program_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_program_id ON public.teacher_assignments USING btree (program_id);


--
-- Name: ix_teacher_assignments_salon_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_salon_id ON public.teacher_assignments USING btree (salon_id);


--
-- Name: ix_teacher_assignments_section_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_section_id ON public.teacher_assignments USING btree (section_id);


--
-- Name: ix_teacher_assignments_subject_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_subject_id ON public.teacher_assignments USING btree (subject_id);


--
-- Name: ix_teacher_assignments_teacher_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teacher_assignments_teacher_id ON public.teacher_assignments USING btree (teacher_id);


--
-- Name: ix_teachers_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_teachers_institution_id ON public.teachers USING btree (institution_id);


--
-- Name: ix_tipos_solicitud_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tipos_solicitud_code ON public.tipos_solicitud USING btree (code);


--
-- Name: ix_tipos_solicitud_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tipos_solicitud_institution_id ON public.tipos_solicitud USING btree (institution_id);


--
-- Name: ix_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);


--
-- Name: ix_users_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_username ON public.users USING btree (username);


--
-- Name: uq_session_generic_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_session_generic_date ON public.class_sessions USING btree (salon_id, session_date) WHERE (assignment_id IS NULL);


--
-- Name: student_attendance tg_validar_asistencia_estudiante; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tg_validar_asistencia_estudiante BEFORE INSERT OR UPDATE ON public.student_attendance FOR EACH ROW EXECUTE FUNCTION public.fn_validar_asistencia_estudiante();


--
-- Name: academic_periods academic_periods_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_periods
    ADD CONSTRAINT academic_periods_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: academic_programs academic_programs_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.academic_programs
    ADD CONSTRAINT academic_programs_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: attendance attendance_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: auditoria auditoria_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria
    ADD CONSTRAINT auditoria_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: auditoria auditoria_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria
    ADD CONSTRAINT auditoria_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: becas_convenios becas_convenios_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.becas_convenios
    ADD CONSTRAINT becas_convenios_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: class_sessions class_sessions_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_sessions
    ADD CONSTRAINT class_sessions_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES public.teacher_assignments(id) ON DELETE CASCADE;


--
-- Name: class_sessions class_sessions_salon_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_sessions
    ADD CONSTRAINT class_sessions_salon_id_fkey FOREIGN KEY (salon_id) REFERENCES public.salons(id) ON DELETE SET NULL;


--
-- Name: classrooms classrooms_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.classrooms
    ADD CONSTRAINT classrooms_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: configuracion_institucion configuracion_institucion_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.configuracion_institucion
    ADD CONSTRAINT configuracion_institucion_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: cuentas_por_cobrar cuentas_por_cobrar_concept_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT cuentas_por_cobrar_concept_id_fkey FOREIGN KEY (concept_id) REFERENCES public.payment_concepts(id) ON DELETE RESTRICT;


--
-- Name: cuentas_por_cobrar cuentas_por_cobrar_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT cuentas_por_cobrar_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: cuentas_por_cobrar cuentas_por_cobrar_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT cuentas_por_cobrar_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: cuentas_por_cobrar cuentas_por_cobrar_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cuentas_por_cobrar
    ADD CONSTRAINT cuentas_por_cobrar_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE RESTRICT;


--
-- Name: enrollment_courses enrollment_courses_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_courses
    ADD CONSTRAINT enrollment_courses_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: enrollment_courses enrollment_courses_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollment_courses
    ADD CONSTRAINT enrollment_courses_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: enrollments enrollments_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE RESTRICT;


--
-- Name: enrollments enrollments_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE RESTRICT;


--
-- Name: enrollments enrollments_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE RESTRICT;


--
-- Name: enrollments enrollments_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE RESTRICT;


--
-- Name: enrollments enrollments_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT enrollments_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: estudiante_beneficios estudiante_beneficios_beca_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT estudiante_beneficios_beca_id_fkey FOREIGN KEY (beca_id) REFERENCES public.becas_convenios(id) ON DELETE RESTRICT;


--
-- Name: estudiante_beneficios estudiante_beneficios_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT estudiante_beneficios_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: estudiante_beneficios estudiante_beneficios_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT estudiante_beneficios_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: estudiante_beneficios estudiante_beneficios_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estudiante_beneficios
    ADD CONSTRAINT estudiante_beneficios_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: evaluation_types evaluation_types_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluation_types
    ADD CONSTRAINT evaluation_types_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: evaluations evaluations_evaluation_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_evaluation_type_id_fkey FOREIGN KEY (evaluation_type_id) REFERENCES public.evaluation_types(id) ON DELETE RESTRICT;


--
-- Name: evaluations evaluations_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: evaluations evaluations_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE SET NULL;


--
-- Name: evaluations evaluations_salon_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_salon_id_fkey FOREIGN KEY (salon_id) REFERENCES public.salons(id) ON DELETE SET NULL;


--
-- Name: evaluations evaluations_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: evaluations evaluations_subperiod_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.evaluations
    ADD CONSTRAINT evaluations_subperiod_id_fkey FOREIGN KEY (subperiod_id) REFERENCES public.subperiods(id) ON DELETE SET NULL;


--
-- Name: expedientes_egreso expedientes_egreso_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expedientes_egreso
    ADD CONSTRAINT expedientes_egreso_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: expedientes_egreso expedientes_egreso_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expedientes_egreso
    ADD CONSTRAINT expedientes_egreso_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: enrollments fk_enrollments_salon_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.enrollments
    ADD CONSTRAINT fk_enrollments_salon_id FOREIGN KEY (salon_id) REFERENCES public.salons(id) ON DELETE RESTRICT;


--
-- Name: schedules fk_schedules_assignment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT fk_schedules_assignment_id FOREIGN KEY (assignment_id) REFERENCES public.teacher_assignments(id) ON DELETE SET NULL;


--
-- Name: students fk_students_person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT fk_students_person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: users fk_users_institution_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT fk_users_institution_id FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE RESTRICT;


--
-- Name: users fk_users_person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT fk_users_person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: users fk_users_role_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT fk_users_role_id FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE RESTRICT;


--
-- Name: grade_levels grade_levels_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grade_levels
    ADD CONSTRAINT grade_levels_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE CASCADE;


--
-- Name: grading_scales grading_scales_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.grading_scales
    ADD CONSTRAINT grading_scales_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: guardians guardians_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE RESTRICT;


--
-- Name: guardians guardians_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: guardians guardians_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guardians
    ADD CONSTRAINT guardians_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: notas notas_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notas
    ADD CONSTRAINT notas_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: notas notas_evaluation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notas
    ADD CONSTRAINT notas_evaluation_id_fkey FOREIGN KEY (evaluation_id) REFERENCES public.evaluations(id) ON DELETE CASCADE;


--
-- Name: pago_detalles pago_detalles_cuenta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago_detalles
    ADD CONSTRAINT pago_detalles_cuenta_id_fkey FOREIGN KEY (cuenta_id) REFERENCES public.cuentas_por_cobrar(id) ON DELETE CASCADE;


--
-- Name: pago_detalles pago_detalles_pago_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago_detalles
    ADD CONSTRAINT pago_detalles_pago_id_fkey FOREIGN KEY (pago_id) REFERENCES public.pagos(id) ON DELETE CASCADE;


--
-- Name: pagos pagos_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: pagos pagos_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: payment_concepts payment_concepts_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_concepts
    ADD CONSTRAINT payment_concepts_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: payments payments_concept_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_concept_id_fkey FOREIGN KEY (concept_id) REFERENCES public.payment_concepts(id) ON DELETE RESTRICT;


--
-- Name: payments payments_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: payments payments_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: payments payments_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: salon_waitlist salon_waitlist_salon_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salon_waitlist
    ADD CONSTRAINT salon_waitlist_salon_id_fkey FOREIGN KEY (salon_id) REFERENCES public.salons(id) ON DELETE CASCADE;


--
-- Name: salon_waitlist salon_waitlist_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salon_waitlist
    ADD CONSTRAINT salon_waitlist_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: salons salons_classroom_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_classroom_id_fkey FOREIGN KEY (classroom_id) REFERENCES public.classrooms(id) ON DELETE SET NULL;


--
-- Name: salons salons_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE RESTRICT;


--
-- Name: salons salons_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: salons salons_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE RESTRICT;


--
-- Name: salons salons_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.salons
    ADD CONSTRAINT salons_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE SET NULL;


--
-- Name: schedules schedules_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE CASCADE;


--
-- Name: schedules schedules_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: schedules schedules_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE CASCADE;


--
-- Name: schedules schedules_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE CASCADE;


--
-- Name: schedules schedules_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schedules
    ADD CONSTRAINT schedules_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE CASCADE;


--
-- Name: sections sections_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sections
    ADD CONSTRAINT sections_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE CASCADE;


--
-- Name: solicitudes solicitudes_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: solicitudes solicitudes_resuelto_por_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_resuelto_por_user_id_fkey FOREIGN KEY (resuelto_por_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_solicitado_por_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_solicitado_por_user_id_fkey FOREIGN KEY (solicitado_por_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: solicitudes solicitudes_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: solicitudes solicitudes_tipo_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitudes
    ADD CONSTRAINT solicitudes_tipo_id_fkey FOREIGN KEY (tipo_id) REFERENCES public.tipos_solicitud(id) ON DELETE RESTRICT;


--
-- Name: student_attendance student_attendance_enrollment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_attendance
    ADD CONSTRAINT student_attendance_enrollment_id_fkey FOREIGN KEY (enrollment_id) REFERENCES public.enrollments(id) ON DELETE CASCADE;


--
-- Name: student_attendance student_attendance_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_attendance
    ADD CONSTRAINT student_attendance_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.class_sessions(id) ON DELETE CASCADE;


--
-- Name: student_guardians student_guardians_guardian_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_guardians
    ADD CONSTRAINT student_guardians_guardian_id_fkey FOREIGN KEY (guardian_id) REFERENCES public.guardians(id) ON DELETE CASCADE;


--
-- Name: student_guardians student_guardians_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.student_guardians
    ADD CONSTRAINT student_guardians_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: students students_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: students students_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: study_plan_courses study_plan_courses_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plan_courses
    ADD CONSTRAINT study_plan_courses_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.study_plans(id) ON DELETE CASCADE;


--
-- Name: study_plan_courses study_plan_courses_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plan_courses
    ADD CONSTRAINT study_plan_courses_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: study_plans study_plans_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans
    ADD CONSTRAINT study_plans_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: study_plans study_plans_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.study_plans
    ADD CONSTRAINT study_plans_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE CASCADE;


--
-- Name: subjects subjects_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE SET NULL;


--
-- Name: subjects subjects_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: subjects subjects_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subjects
    ADD CONSTRAINT subjects_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE SET NULL;


--
-- Name: subperiods subperiods_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subperiods
    ADD CONSTRAINT subperiods_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: subperiods subperiods_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subperiods
    ADD CONSTRAINT subperiods_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE CASCADE;


--
-- Name: teacher_assignments teacher_assignments_grade_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_grade_id_fkey FOREIGN KEY (grade_id) REFERENCES public.grade_levels(id) ON DELETE RESTRICT;


--
-- Name: teacher_assignments teacher_assignments_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- Name: teacher_assignments teacher_assignments_period_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_period_id_fkey FOREIGN KEY (period_id) REFERENCES public.academic_periods(id) ON DELETE SET NULL;


--
-- Name: teacher_assignments teacher_assignments_program_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_program_id_fkey FOREIGN KEY (program_id) REFERENCES public.academic_programs(id) ON DELETE RESTRICT;


--
-- Name: teacher_assignments teacher_assignments_salon_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_salon_id_fkey FOREIGN KEY (salon_id) REFERENCES public.salons(id) ON DELETE SET NULL;


--
-- Name: teacher_assignments teacher_assignments_section_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.sections(id) ON DELETE SET NULL;


--
-- Name: teacher_assignments teacher_assignments_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE RESTRICT;


--
-- Name: teacher_assignments teacher_assignments_teacher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teacher_assignments
    ADD CONSTRAINT teacher_assignments_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES public.teachers(id) ON DELETE SET NULL;


--
-- Name: teachers teachers_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE RESTRICT;


--
-- Name: teachers teachers_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: teachers teachers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: tipos_solicitud tipos_solicitud_institution_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipos_solicitud
    ADD CONSTRAINT tipos_solicitud_institution_id_fkey FOREIGN KEY (institution_id) REFERENCES public.institutions(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 0mqjJ6gZfdO32upxBpoCSYwF7nCpbCz84Z4lIOr1XCklgDh97w6ei8L0CNc88Zk


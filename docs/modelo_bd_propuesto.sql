-- =============================================================================
-- MODELO DE BASE DE DATOS PROPUESTO PARA LA TESIS — SYSACADEMIC
-- -----------------------------------------------------------------------------
-- RECONSTRUCCIÓN desde PLAN_MIGRACION.md y el esquema ya implementado en el
-- sistema (las fases A–E materializan este modelo). Este archivo documenta la
-- propuesta completa (~40 tablas, RBAC, multi-tenant, triggers y procedimientos
-- almacenados) en español, tal como se presenta en la tesis.
--
-- NOTA: el archivo .sql original pegado por el autor quedó fuera del contexto
-- de esta sesión (el historial se truncó). Esta versión es una reconstrucción
-- fiel basada en el mapeo documentado; si conservas el original, compáralo y
-- reemplaza este archivo.
--
-- Convenciones:
--   * Nombres en español (propuesta de tesis); el código usa nombres en inglés.
--   * Multi-tenant: casi todas las tablas llevan institucion_id (FK).
--   * Soft delete / estado: columna `estado` o `is_active` según la tabla.
-- =============================================================================

-- ================================ AUTH / RBAC ================================
CREATE TABLE rol (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER,
    nombre          VARCHAR(50)  NOT NULL UNIQUE,          -- SUPERADMIN, ADMIN, DOCENTE, ESTUDIANTE, APODERADO
    descripcion     VARCHAR(200),
    estado          BOOLEAN DEFAULT TRUE,
    creado_en       TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE permiso (
    id          SERIAL PRIMARY KEY,
    codigo      VARCHAR(50) NOT NULL UNIQUE,               -- ej.: ver_notas, registrar_asistencia
    nombre      VARCHAR(100) NOT NULL,
    modulo      VARCHAR(50),
    estado      BOOLEAN DEFAULT TRUE
);

CREATE TABLE rol_permiso (
    id          SERIAL PRIMARY KEY,
    rol_id      INTEGER NOT NULL REFERENCES rol(id) ON DELETE CASCADE,
    permiso_id  INTEGER NOT NULL REFERENCES permiso(id) ON DELETE CASCADE,
    UNIQUE (rol_id, permiso_id)
);

CREATE TABLE usuario (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    persona_id      INTEGER NOT NULL REFERENCES persona(id),
    rol_id          INTEGER NOT NULL REFERENCES rol(id),
    username        VARCHAR(50) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    estado          BOOLEAN DEFAULT TRUE,
    creado_en       TIMESTAMPTZ DEFAULT now(),
    UNIQUE (institucion_id, persona_id)
);

-- ============================= INSTITUCIÓN ==================================
CREATE TABLE institucion (
    id            SERIAL PRIMARY KEY,
    codigo        VARCHAR(20) UNIQUE,
    razon_social  VARCHAR(200) NOT NULL,
    tipo          VARCHAR(20) NOT NULL,                    -- universidad | colegio
    acronimo      VARCHAR(20),
    ruc           VARCHAR(20) UNIQUE,
    direccion     VARCHAR(300),
    telefono      VARCHAR(30),
    email         VARCHAR(120),
    logo_url      VARCHAR(255),
    estado        BOOLEAN DEFAULT TRUE
);

CREATE TABLE configuracion_institucion (
    id                SERIAL PRIMARY KEY,
    institucion_id    INTEGER NOT NULL REFERENCES institucion(id),
    nota_min          NUMERIC(4,2) DEFAULT 0,
    nota_max          NUMERIC(4,2) DEFAULT 20,
    nota_aprobatoria  NUMERIC(4,2) DEFAULT 10.5,
    tipo_periodo      VARCHAR(20) DEFAULT 'semestre',      -- semestre | trimestre | anual
    moneda            VARCHAR(10) DEFAULT 'PEN'
);

CREATE TABLE periodo_academico (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    nombre          VARCHAR(80) NOT NULL,
    tipo            VARCHAR(20) NOT NULL,
    fecha_inicio    DATE NOT NULL,
    fecha_fin       DATE NOT NULL,
    es_actual       BOOLEAN DEFAULT FALSE,
    cerrado         BOOLEAN DEFAULT FALSE,
    estado          VARCHAR(15) DEFAULT 'ABIERTO'          -- ABIERTO | CERRADO | PLANIFICADO
);

CREATE TABLE subperiodo_academico (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    periodo_id      INTEGER NOT NULL REFERENCES periodo_academico(id) ON DELETE CASCADE,
    nombre          VARCHAR(80) NOT NULL,
    posicion        SMALLINT NOT NULL,                     -- orden dentro del período
    es_actual       BOOLEAN DEFAULT FALSE,
    cerrado         BOOLEAN DEFAULT FALSE,
    UNIQUE (periodo_id, posicion)
);

-- ============================== ACADÉMICO ===================================
CREATE TABLE nivel_academico (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    nombre          VARCHAR(80) NOT NULL,                  -- Educación Básica | Pregrado | Posgrado
    nivel           SMALLINT NOT NULL                       -- orden jerárquico
);

CREATE TABLE programa_academico (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    nivel_id        INTEGER REFERENCES nivel_academico(id),
    nombre          VARCHAR(150) NOT NULL,                 -- Ing. de Sistemas, Secundaria...
    duracion        SMALLINT,
    estado          BOOLEAN DEFAULT TRUE
);

CREATE TABLE grado_ciclo (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    programa_id     INTEGER NOT NULL REFERENCES programa_academico(id),
    nivel_id        INTEGER REFERENCES nivel_academico(id),
    nombre          VARCHAR(80) NOT NULL,                  -- 1er grado, Ciclo I, ...
    orden           SMALLINT NOT NULL
);

CREATE TABLE curso (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    codigo          VARCHAR(20),
    nombre          VARCHAR(120) NOT NULL,
    descripcion     VARCHAR(300),
    horas_teoria    SMALLINT DEFAULT 0,
    horas_practica  SMALLINT DEFAULT 0,
    creditos        SMALLINT DEFAULT 0,
    estado          BOOLEAN DEFAULT TRUE
);

CREATE TABLE plan_estudio (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    programa_id     INTEGER NOT NULL REFERENCES programa_academico(id),
    nombre          VARCHAR(150) NOT NULL,
    anio            INTEGER,
    estado          BOOLEAN DEFAULT TRUE
);

CREATE TABLE plan_estudio_curso (
    id              SERIAL PRIMARY KEY,
    plan_id         INTEGER NOT NULL REFERENCES plan_estudio(id) ON DELETE CASCADE,
    curso_id        INTEGER NOT NULL REFERENCES curso(id) ON DELETE CASCADE,
    creditos        SMALLINT,
    UNIQUE (plan_id, curso_id)
);

CREATE TABLE aula (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    codigo          VARCHAR(30) NOT NULL,
    capacidad       SMALLINT DEFAULT 30,
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (institucion_id, codigo)
);

CREATE TABLE salon (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    periodo_id      INTEGER NOT NULL REFERENCES periodo_academico(id),
    grado_id        INTEGER NOT NULL REFERENCES grado_ciclo(id),
    seccion_id      INTEGER,
    aula_id         INTEGER REFERENCES aula(id),
    turno           VARCHAR(10),                            -- manana | tarde | noche
    capacidad       SMALLINT DEFAULT 30,
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (periodo_id, grado_id, seccion_id)
);

-- ============================== PERSONAS ====================================
CREATE TABLE persona (
    id              SERIAL PRIMARY KEY,
    tipo_documento  VARCHAR(20) DEFAULT 'DNI',
    numero_documento VARCHAR(30) NOT NULL,
    nombres         VARCHAR(100) NOT NULL,
    apellidos       VARCHAR(100) NOT NULL,
    fecha_nacimiento DATE,
    genero          VARCHAR(20),
    telefono        VARCHAR(30),
    email           VARCHAR(150),
    direccion       VARCHAR(250),
    UNIQUE (tipo_documento, numero_documento)
);

CREATE TABLE estudiante (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    persona_id      INTEGER NOT NULL REFERENCES persona(id),
    usuario_id      INTEGER REFERENCES usuario(id),
    codigo          VARCHAR(30) NOT NULL,
    fecha_ingreso   DATE,
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (institucion_id, codigo),
    UNIQUE (persona_id)
);

CREATE TABLE docente (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    persona_id      INTEGER NOT NULL REFERENCES persona(id),
    usuario_id      INTEGER REFERENCES usuario(id),
    codigo          VARCHAR(30) NOT NULL,
    especialidad    VARCHAR(150),
    fecha_contrato  DATE,
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (institucion_id, codigo),
    UNIQUE (persona_id)
);

CREATE TABLE apoderado (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    persona_id      INTEGER NOT NULL REFERENCES persona(id),
    usuario_id      INTEGER REFERENCES usuario(id),
    ocupacion       VARCHAR(120),
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (persona_id)
);

CREATE TABLE estudiante_apoderado (
    id              SERIAL PRIMARY KEY,
    estudiante_id   INTEGER NOT NULL REFERENCES estudiante(id) ON DELETE CASCADE,
    apoderado_id    INTEGER NOT NULL REFERENCES apoderado(id) ON DELETE CASCADE,
    parentesco      VARCHAR(30) NOT NULL,                   -- PADRE, MADRE, TUTOR...
    puede_recoger   BOOLEAN DEFAULT FALSE,
    UNIQUE (estudiante_id, apoderado_id)
);

-- ============================== MATRÍCULA ===================================
CREATE TABLE matricula (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    estudiante_id   INTEGER NOT NULL REFERENCES estudiante(id),
    periodo_id      INTEGER NOT NULL REFERENCES periodo_academico(id),
    programa_id     INTEGER NOT NULL REFERENCES programa_academico(id),
    grado_id        INTEGER NOT NULL REFERENCES grado_ciclo(id),
    seccion_id      INTEGER,
    salon_id        INTEGER REFERENCES salon(id),
    plan_id         INTEGER REFERENCES plan_estudio(id),
    estado          VARCHAR(15) DEFAULT 'ACTIVO',           -- ACTIVO | RETIRADO | EGRESADO
    fecha_matricula DATE DEFAULT CURRENT_DATE
);

CREATE TABLE matricula_curso (
    id              SERIAL PRIMARY KEY,
    matricula_id    INTEGER NOT NULL REFERENCES matricula(id) ON DELETE CASCADE,
    curso_id        INTEGER NOT NULL REFERENCES curso(id),
    UNIQUE (matricula_id, curso_id)
);

CREATE TABLE salon_lista_espera (
    id              SERIAL PRIMARY KEY,
    salon_id        INTEGER NOT NULL REFERENCES salon(id) ON DELETE CASCADE,
    matricula_id    INTEGER NOT NULL REFERENCES matricula(id) ON DELETE CASCADE,
    posicion        SMALLINT NOT NULL,
    fecha_solicitud TIMESTAMPTZ DEFAULT now(),
    UNIQUE (salon_id, matricula_id)
);

-- ===================== HORARIOS / ASIGNACIONES / CLASES =====================
CREATE TABLE asignacion_docente (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    periodo_id      INTEGER REFERENCES periodo_academico(id),
    docente_id      INTEGER REFERENCES docente(id),
    curso_id        INTEGER NOT NULL REFERENCES curso(id),
    grado_id        INTEGER NOT NULL REFERENCES grado_ciclo(id),
    seccion_id      INTEGER,
    salon_id        INTEGER REFERENCES salon(id),
    estado          BOOLEAN DEFAULT TRUE
);

CREATE TABLE horario (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    asignacion_id   INTEGER NOT NULL REFERENCES asignacion_docente(id) ON DELETE SET NULL,
    dia_semana      VARCHAR(10) NOT NULL,                    -- lunes..sabado
    hora_inicio     TIME NOT NULL,
    hora_fin        TIME NOT NULL,
    aula            VARCHAR(50)
);

CREATE TABLE sesion_clase (
    id              SERIAL PRIMARY KEY,
    asignacion_id   INTEGER REFERENCES asignacion_docente(id) ON DELETE CASCADE,
    salon_id        INTEGER REFERENCES salon(id),
    fecha           DATE NOT NULL,
    hora_inicio     TIME,
    estado          VARCHAR(15) DEFAULT 'DICTADA',           -- PLANIFICADA | DICTADA | CANCELADA
    UNIQUE (asignacion_id, fecha)
);

CREATE TABLE asistencia_estudiante (
    id              SERIAL PRIMARY KEY,
    sesion_id       INTEGER NOT NULL REFERENCES sesion_clase(id) ON DELETE CASCADE,
    matricula_id    INTEGER NOT NULL REFERENCES matricula(id) ON DELETE CASCADE,
    estado          VARCHAR(15) NOT NULL,                    -- PRESENTE | AUSENTE | TARDANZA | JUSTIFICADO
    UNIQUE (sesion_id, matricula_id)
);

-- ============================== EVALUACIÓN ==================================
CREATE TABLE tipo_evaluacion (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    codigo          VARCHAR(20) NOT NULL,                    -- P1, P2, P3, FINAL
    nombre          VARCHAR(80) NOT NULL,                    -- Parcial 1, Parcial 2...
    peso            NUMERIC(5,2) NOT NULL DEFAULT 25,        -- porcentaje (suma 100)
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (institucion_id, codigo)
);

CREATE TABLE evaluacion (
    id                  SERIAL PRIMARY KEY,
    institucion_id      INTEGER NOT NULL REFERENCES institucion(id),
    periodo_id          INTEGER REFERENCES periodo_academico(id),
    subperiodo_id       INTEGER REFERENCES subperiodo_academico(id),
    curso_id            INTEGER NOT NULL REFERENCES curso(id),
    salon_id            INTEGER REFERENCES salon(id),
    tipo_evaluacion_id  INTEGER NOT NULL REFERENCES tipo_evaluacion(id),
    nombre              VARCHAR(120) NOT NULL,
    UNIQUE (periodo_id, curso_id, salon_id, tipo_evaluacion_id)
);

CREATE TABLE nota (
    id              SERIAL PRIMARY KEY,
    evaluacion_id   INTEGER NOT NULL REFERENCES evaluacion(id) ON DELETE CASCADE,
    matricula_id    INTEGER NOT NULL REFERENCES matricula(id) ON DELETE CASCADE,
    puntaje         NUMERIC(5,2),
    comentario      VARCHAR(300),
    creado_en       TIMESTAMPTZ DEFAULT now(),
    actualizado_en  TIMESTAMPTZ DEFAULT now(),
    UNIQUE (evaluacion_id, matricula_id)
);

-- ============================= FINANZAS =====================================
CREATE TABLE concepto_pago (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    codigo          VARCHAR(20) NOT NULL,
    nombre          VARCHAR(120) NOT NULL,
    monto_base      NUMERIC(10,2) NOT NULL,
    recurrente      BOOLEAN DEFAULT TRUE,                    -- mensual / anual
    estado          BOOLEAN DEFAULT TRUE,
    UNIQUE (institucion_id, codigo)
);

CREATE TABLE beca_convenio (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    nombre          VARCHAR(120) NOT NULL,
    tipo            VARCHAR(20) NOT NULL,                    -- PORCENTAJE | MONTO
    valor           NUMERIC(10,2) NOT NULL,                  -- % o monto fijo
    vigencia_fin    DATE,
    estado          BOOLEAN DEFAULT TRUE
);

CREATE TABLE estudiante_beneficio (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    estudiante_id   INTEGER NOT NULL REFERENCES estudiante(id),
    beca_id         INTEGER REFERENCES beca_convenio(id),
    descuento       NUMERIC(5,2) DEFAULT 0,                  -- % adicional si aplica
    aplicado        BOOLEAN DEFAULT TRUE
);

CREATE TABLE cuenta_por_cobrar (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    matricula_id    INTEGER REFERENCES matricula(id),
    concepto_id     INTEGER NOT NULL REFERENCES concepto_pago(id),
    periodo_id      INTEGER REFERENCES periodo_academico(id),
    monto_original  NUMERIC(10,2) NOT NULL,
    saldo           NUMERIC(10,2) NOT NULL,
    vencimiento     DATE,
    estado          VARCHAR(15) DEFAULT 'PENDIENTE',          -- PENDIENTE | PARCIAL | PAGADO | ANULADO
    creado_en       TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE pago (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    matricula_id    INTEGER REFERENCES matricula(id),
    numero_operacion VARCHAR(30),
    medio           VARCHAR(30) NOT NULL,                    -- EFECTIVO | TARJETA | TRANSFERENCIA
    monto_total     NUMERIC(10,2) NOT NULL,
    estado          VARCHAR(15) DEFAULT 'REALIZADO',          -- REALIZADO | ANULADO
    fecha           TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE pago_detalle (
    id              SERIAL PRIMARY KEY,
    pago_id         INTEGER NOT NULL REFERENCES pago(id) ON DELETE CASCADE,
    cuenta_id       INTEGER NOT NULL REFERENCES cuenta_por_cobrar(id),
    monto_abono     NUMERIC(10,2) NOT NULL
);

-- ============================ EGRESO / AUDITORÍA ============================
CREATE TABLE expediente_egreso (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    matricula_id    INTEGER NOT NULL REFERENCES matricula(id),
    tipo            VARCHAR(20) NOT NULL,                    -- EGRESO | TRASLADO | RETIRO
    fecha           DATE NOT NULL,
    promedio_final  NUMERIC(5,2),
    creditos_aprobados SMALLINT NOT NULL,
    motivo          VARCHAR(300)
);

CREATE TABLE auditoria (
    id              SERIAL PRIMARY KEY,
    institucion_id  INTEGER NOT NULL REFERENCES institucion(id),
    usuario_id      INTEGER REFERENCES usuario(id),
    tabla           VARCHAR(60) NOT NULL,
    operacion       VARCHAR(10) NOT NULL,                    -- INSERT | UPDATE | DELETE
    registro_id     INTEGER,
    detalle         JSONB,
    fecha           TIMESTAMPTZ DEFAULT now()
);

-- =============================================================================
-- ÍNDICES parciales útiles (provenientes de la implementación)
-- =============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_sesion_generica
    ON sesion_clase (salon_id, fecha) WHERE asignacion_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_periodo_actual
    ON periodo_academico (institucion_id) WHERE es_actual = TRUE;

-- =============================================================================
-- STORED PROCEDURES Y TRIGGERS (equivalencias de la tesis)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- TRIGGER: valida que un estudiante solo se marque en sesiones de SU salón.
-- Equivale a fn_validar_asistencia_estudiante.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_validar_asistencia_estudiante()
RETURNS TRIGGER AS $$
DECLARE
    v_salon_sesion  INTEGER;
    v_salon_matricula INTEGER;
BEGIN
    SELECT salon_id INTO v_salon_sesion FROM sesion_clase WHERE id = NEW.sesion_id;
    SELECT salon_id INTO v_salon_matricula FROM matricula WHERE id = NEW.matricula_id;

    -- Si la sesión tiene salón (curso con salón), el estudiante debe pertenecerle.
    IF v_salon_sesion IS NOT NULL
       AND (v_salon_matricula IS NULL OR v_salon_matricula <> v_salon_sesion) THEN
        RAISE EXCEPTION 'El estudiante no pertenece al salon de la sesion';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER tg_validar_asistencia_estudiante
    BEFORE INSERT OR UPDATE ON asistencia_estudiante
    FOR EACH ROW EXECUTE FUNCTION fn_validar_asistencia_estudiante();

-- -----------------------------------------------------------------------------
-- SP: solicita matrícula con cupo y lista de espera.
-- Equivale a sp_solicitar_matricula.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sp_solicitar_matricula(
    p_matricula_id INTEGER,
    p_salon_id     INTEGER
) RETURNS TABLE (creada BOOLEAN, mensaje TEXT) AS $$
DECLARE
    v_capacidad INTEGER;
    v_ocupados  INTEGER;
    v_salon_estado BOOLEAN;
BEGIN
    SELECT capacidad, estado INTO v_capacidad, v_salon_estado
      FROM salon WHERE id = p_salon_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Salon no encontrado';
    END IF;
    IF NOT v_salon_estado THEN
        RAISE EXCEPTION 'El salon esta inactivo';
    END IF;

    -- Evita matrícula duplicada en el salón
    PERFORM 1 FROM matricula
     WHERE id = p_matricula_id AND salon_id = p_salon_id;
    IF FOUND THEN
        RAISE EXCEPTION 'El estudiante ya esta matriculado en este salon';
    END IF;

    SELECT count(*) INTO v_ocupados FROM matricula
     WHERE salon_id = p_salon_id AND estado = 'ACTIVO';

    IF v_ocupados < v_capacidad THEN
        UPDATE matricula SET salon_id = p_salon_id WHERE id = p_matricula_id;
        RETURN QUERY SELECT TRUE, 'Matriculado con cupo';
    ELSE
        INSERT INTO salon_lista_espera (salon_id, matricula_id, posicion)
        SELECT p_salon_id, p_matricula_id,
               COALESCE(MAX(posicion), 0) + 1
          FROM salon_lista_espera WHERE salon_id = p_salon_id;
        RETURN QUERY SELECT FALSE, 'En lista de espera';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- FN: promedio ponderado del estudiante por curso (fn_promedio_estudiante).
-- La final fija el promedio; si no existe, pondera los parciales presentes.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_promedio_estudiante(
    p_matricula_id INTEGER,
    p_curso_id     INTEGER
) RETURNS NUMERIC(5,2) AS $$
DECLARE
    v_final   NUMERIC(5,2);
    v_sum     NUMERIC(12,2) := 0;
    v_peso    NUMERIC(6,2) := 0;
    v_row     RECORD;
BEGIN
    SELECT n.puntaje INTO v_final
      FROM nota n
      JOIN evaluacion e ON e.id = n.evaluacion_id
      JOIN tipo_evaluacion t ON t.id = e.tipo_evaluacion_id
     WHERE n.matricula_id = p_matricula_id
       AND e.curso_id = p_curso_id
       AND t.codigo = 'FINAL'
       AND n.puntaje IS NOT NULL
     LIMIT 1;

    IF v_final IS NOT NULL THEN
        RETURN v_final;
    END IF;

    FOR v_row IN
        SELECT n.puntaje AS puntaje, t.peso AS peso
          FROM nota n
          JOIN evaluacion e ON e.id = n.evaluacion_id
          JOIN tipo_evaluacion t ON t.id = e.tipo_evaluacion_id
         WHERE n.matricula_id = p_matricula_id
           AND e.curso_id = p_curso_id
           AND n.puntaje IS NOT NULL
           AND t.codigo <> 'FINAL'
    LOOP
        v_sum := v_sum + v_row.puntaje * v_row.peso;
        v_peso := v_peso + v_row.peso;
    END LOOP;

    IF v_peso = 0 THEN
        RETURN NULL;
    END IF;
    RETURN round(v_sum / v_peso, 2);
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- SP: cierra un subperíodo (sp_cerrar_subperiodo).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sp_cerrar_subperiodo(p_subperiodo_id INTEGER)
RETURNS VOID AS $$
BEGIN
    UPDATE subperiodo_academico
       SET cerrado = TRUE, es_actual = FALSE
     WHERE id = p_subperiodo_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Subperiodo no encontrado';
    END IF;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- FN: aplica un pago y recalcula saldo/estado de la cuenta (fn_aplicar_pago_cuenta).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_aplicar_pago_cuenta(
    p_cuenta_id INTEGER,
    p_monto     NUMERIC(10,2)
) RETURNS VOID AS $$
DECLARE
    v_saldo NUMERIC(10,2);
BEGIN
    SELECT saldo INTO v_saldo FROM cuenta_por_cobrar WHERE id = p_cuenta_id
      FOR UPDATE;
    IF v_saldo IS NULL THEN
        RAISE EXCEPTION 'Cuenta no encontrada';
    END IF;
    IF p_monto > v_saldo THEN
        RAISE EXCEPTION 'El monto excede el saldo de la cuenta';
    END IF;
    UPDATE cuenta_por_cobrar
       SET saldo = saldo - p_monto,
           estado = CASE WHEN saldo - p_monto <= 0 THEN 'PAGADO'
                         ELSE 'PARCIAL' END
     WHERE id = p_cuenta_id;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- FN: descuento por beneficio/beca al emitir la cuenta (fn_calcular_descuento_cuenta).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_calcular_descuento_cuenta(
    p_concepto_id INTEGER,
    p_matricula_id INTEGER,
    p_monto       NUMERIC(10,2)
) RETURNS NUMERIC(10,2) AS $$
DECLARE
    v_descuento NUMERIC(5,2) := 0;
    v_beneficio RECORD;
BEGIN
    FOR v_beneficio IN
        SELECT eb.descuento, b.tipo, b.valor
          FROM estudiante_beneficio eb
          LEFT JOIN beca_convenio b ON b.id = eb.beca_id
         WHERE eb.aplicado = TRUE
           AND eb.matricula_id = p_matricula_id
    LOOP
        IF v_beneficio.tipo = 'PORCENTAJE' THEN
            v_descuento := v_descuento + v_beneficio.valor + COALESCE(v_beneficio.descuento, 0);
        END IF;
    END LOOP;
    IF v_descuento >= 100 THEN
        RETURN 0;
    END IF;
    RETURN p_monto * (1 - v_descuento / 100);
END;
$$ LANGUAGE plpgsql;
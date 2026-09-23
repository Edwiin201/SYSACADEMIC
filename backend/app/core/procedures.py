"""Procedimientos almacenados y triggers (Fase I).

Porta a PostgreSQL la lógica crítica que la propuesta de tesis define como
funciones/procedimientos (`docs/modelo_bd_propuesto.sql`), adaptada al esquema
real de la aplicación. Se instala de forma idempotente en cada arranque con
`CREATE OR REPLACE ...`, así que puede ejecutarse N veces sin efecto:

- `sp_solicitar_matricula`  → cupo / lista de espera (Fase D).
- `sp_registrar_asistencia` → upsert de asistencia + trigger de pertenencia al
  salón de la sesión (`fn_validar_asistencia_estudiante`, Fase E).
- `fn_aplicar_pago_cuenta`  → abono: valida saldo (FOR UPDATE) y recalcula
  saldo/estado (Fase G).
- `sp_registrar_pago`       → abono completo: fn_aplicar_pago_cuenta + INSERT
  en `pagos` y `pago_detalles` (equivalente a `sp_registrar_pago`).
- `sp_cerrar_subperiodo`    → congela un subperíodo (Fase F).
"""
from sqlalchemy import text

from app.core.database import engine

PROCEDURES = [
    # ── Matrícula: cupo y lista de espera (sp_solicitar_matricula) ────────────
    """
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
    """,
    # ── Asistencia: trigger de pertenencia (fn_validar_asistencia_estudiante) ─
    """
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
    """,
    """
    CREATE OR REPLACE TRIGGER tg_validar_asistencia_estudiante
        BEFORE INSERT OR UPDATE ON student_attendance
        FOR EACH ROW EXECUTE FUNCTION fn_validar_asistencia_estudiante();
    """,
    # ── Asistencia: registro/actualización (sp_registrar_asistencia) ──────────
    """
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
    """,
    # ── Pagos: aplica abono y recalcula saldo/estado (fn_aplicar_pago_cuenta) ─
    """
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
    """,
    # ── Pagos: abono completo (sp_registrar_pago) ─────────────────────────────
    """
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
    """,
    # ── Subperíodo: cierre congela las notas (sp_cerrar_subperiodo) ───────────
    """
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
    """,
]


def install_procedures() -> None:
    """Crea/actualiza procedimientos y triggers (idempotente, sin commit propio)."""
    with engine.begin() as conn:
        for statement in PROCEDURES:
            conn.execute(text(statement))
    print("[OK] Procedimientos y triggers instalados (Fase I)")
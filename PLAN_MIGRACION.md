# PLAN DE MIGRACIÓN — SYSACADEMIC hacia el modelo de datos propuesto

**Objetivo:** evolucionar el esquema actual (15 tablas, lógica en Python) hacia la
propuesta de base de datos que se preparó para la tesis (~40 tablas, RBAC,
multi-tenant, procedimientos almacenados, auditoría), **sin romper** el sistema que
ya funciona (API + frontend React).

---

## 0. Estrategia general

1. **Fases aditivas:** cada fase agrega tablas nuevas (que `create_all` crea solas)
   y solo altera tablas existentes de forma **idempotente** (nunca destructiva).
2. **Runner de migraciones:** hoy `main.py` solo hace `Base.metadata.create_all` en
   el `lifespan`. Para los cambios que tocan tablas existentes se agrega
   `backend/app/core/migrations.py`, que ejecuta sentencias seguras del tipo:
   - `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`
   - `CREATE UNIQUE INDEX IF NOT EXISTS ...`
   - `CREATE INDEX ... WHERE ...` (índices parciales)
   Se ejecuta justo después de `create_all`. Es idempotente: se puede correr N veces.
3. **Backfill idempotente:** los seeds (como `seed_admin`) migran/rellenan datos
   existentes solo si faltan (mismo patrón "si ya existe, no hacer nada").
4. **Compatibilidad de API/frontend:** mientras un módulo no se migra del todo, la
   API sigue devolviendo los campos antiguos (p. ej. `role`), calculándolos a partir
   de las tablas nuevas. El frontend **no se rompe en ninguna fase**.
5. **Nombres de tablas:** se conservan los nombres actuales en inglés para las
   tablas existentes (evita churn y riesgo). Las tablas nuevas siguen la convención
   del código (inglés). La sección 2 documenta el mapeo exacto tabla ↔ propuesta de
   tesis, para el diagrama ER y anexos. (Alternativa opcional: renombrar todo al
   español en una fase final — ver Fase I.)

---

## 1. Estado actual y estado objetivo (resumen)

| Módulo | Actual | Propuesta (tu SQL) |
|---|---|---|
| Auth | `users` con `role` string | `roles`, `permisos`, `rol_permisos`, `usuarios` |
| Institutions | `institutions`, `academic_periods`, `grading_scales` | `instituciones`, `periodos_academicos`, `subperiodos_academicos`, `configuracion_institucion` |
| Academics | `academic_programs`, `grade_levels`, `sections`, `subjects` | `niveles_academicos`, `programas_academicos`, `grados_ciclos`, `planes_estudio`, `plan_estudio_cursos`, `cursos`, `salones`, `aulas` |
| Students | `students` (representante embebido), `enrollments` | `personas`, `estudiantes`, `docentes`, `apoderados`, `estudiante_apoderado`, `matriculas`, `matricula_cursos`, `salon_lista_espera` |
| Schedules | `schedules` (+ `teacher_user_id`) | `asignaciones_docentes`, `horarios`, `aulas` |
| Attendance | `attendance` (matrícula + fecha) | `sesiones_clase`, `asistencias_estudiantes` |
| Grades | `grades` (parciales por matrícula+materia) | `subperiodos_academicos`, `tipos_evaluacion`, `evaluaciones`, `notas` |
| Payments | `payment_concepts`, `payments` (obligación+abono juntos) | `conceptos_pago`, `becas_convenios`, `estudiante_beneficios`, `cuentas_por_cobrar`, `pagos`, `pago_detalles` |
| — | (no existe) | `expedientes_egreso`, `auditoria`, `configuracion_institucion` |

---

## 2. Mapeo de tablas (para la tesis)

| Actual (código) | Propuesta (tesis) | Tipo de cambio |
|---|---|---|
| `institutions` | `instituciones` | Renombrar campos (codigo, razon_social, logo_url, estado) |
| `academic_periods` | `periodos_academicos` | + `es_actual` (índice parcial), `cerrado`, `estado` |
| `grading_scales` | parte de `configuracion_institucion` | Fusionar al final (Fase H) |
| `users` | `usuarios` + `personas` | Separar credenciales de datos personales |
| `students` | `estudiantes` + `personas` + `usuario` | Mover campos de representante a `apoderados` |
| `enrollments` | `matriculas` + `matricula_cursos` | + salón, plan de estudio, cursos inscritos |
| `sections` | `salones` | Pasa a tener período, capacidad, turno |
| `subjects` | `cursos` | + FK a institucion, descripcion, horas |
| `academic_programs` | `programas_academicos` + `niveles_academicos` | + duración, nivel |
| `grade_levels` | `grados_ciclos` | + nivel, programa, orden |
| `schedules` | `asignaciones_docentes` + `horarios` | Horario cuelga de la asignación |
| `attendance` | `sesiones_clase` + `asistencias_estudiantes` | Asistencia cuelga de la sesión |
| `grades` | `evaluaciones` + `notas` | Nota por evaluación (peso, cierre) |
| `payment_concepts` | `conceptos_pago` | + monto_base |
| `payments` | `cuentas_por_cobrar` + `pagos` + `pago_detalles` | Separar obligación, operación y abono |
| — | `roles`, `permisos`, `rol_permisos` | Nuevo |
| — | `docentes`, `apoderados`, `estudiante_apoderado` | Nuevo |
| — | `planes_estudio`, `plan_estudio_cursos`, `aulas`, `salon_lista_espera` | Nuevo |
| — | `becas_convenios`, `estudiante_beneficios` | Nuevo |
| — | `expedientes_egreso`, `auditoria` | Nuevo |

---

## 3. Fases de migración

### Fase A — Base institucional y RBAC *(no rompe nada)*
**BD:** tablas nuevas `roles`, `permisos`, `rol_permisos` (additivas, las crea `create_all`).
Alter idempotente a `users`: `institucion_id` y `rol_id` (nullable). Seed de roles y
permisos tal cual tu script (SUPERADMIN, ADMIN_INSTITUCION, DOCENTE, ESTUDIANTE,
APODERADO + los 19 permisos).

**Backend:** backfill que mapea `users.role` → `rol_id` (admin→SUPERADMIN/ADMIN_INSTITUCION,
docente→DOCENTE, estudiante→ESTUDIANTE, representante→APODERADO). Helper
`tiene_permiso(user, "modulo:accion")` en `core/deps.py` (equivalente Python de
`fn_usuario_tiene_permiso`). El login devuelve `role` (calculado desde el rol) **más**
la lista `permisos`, para no romper el frontend.

**Frontend:** sin cambios (sigue leyendo `role`).

**Verificación:** login admin/docente/estudiante sin cambios + `/me` expone permisos.

---

### Fase B — Personas, docentes y apoderados ✅
**BD (implementado):** tablas nuevas `persons`, `teachers`, `guardians`,
`student_guardians` (equivalentes a `personas`, `docentes`, `apoderados`,
`estudiante_apoderado`). `users.person_id` y `students.person_id` (nullable,
único). `users.role` **eliminada** con `DROP COLUMN`; el rol legacy ahora es una
**propiedad calculada** del modelo `User` derivada de `role_id` (mapa
`CODIGO_A_ROLE_LEGACY` en `auth/models.py`) — el frontend no cambió.

**Backend (implementado):**
- Nuevo módulo `people` (`personas`): modelos, CRUD de docentes y apoderados,
  vínculos estudiante↔apoderado (`relationship`, `is_primary_contact`,
  `authorized_pickup`), y `servicios` con dedupe por documento
  (`obtener_o_crear_persona`, `cuenta_para_persona`).
- Backfill idempotente (`people/seed.backfill_personas`): estudiantes → `persons`,
  usuarios con rol DOCENTE → fila en `teachers` (persona de respaldo
  `AUTO-USER-<id>`), representantes legacy (`representative_*`) → apoderados.
- `students/` al crear estudiante crea su persona; la cuenta se crea con `role_id`
  e `institution_id` (sin tocar la columna legacy).
- Migraciones (`core/migrations.py`): `ADD COLUMN IF NOT EXISTS persons_rel`,
  `DROP COLUMN IF EXISTS role`, FKs `fk_users_person_id`, `fk_students_person_id`.

**Frontend (implementado):** página **Docentes** (admin: formulario + tabla con
creación automática de cuenta); pestaña **Apoderados** en Estudiantes (vincular
apoderado existente, crear apoderado con/sin cuenta, ver/desvincular del
estudiante seleccionado, listado de apoderados registrados).

**Verificación (implementado):** login admin/docente/estudiante sigue devolviendo
`role` legacy (propiedad); crear docente y apoderado genera su cuenta
(`<tipo>.<número>` / `123456`) y su login devuelve `role=docente|representante`;
vínculo padre/madre + desvincular funcionan; `tsc -b` limpio; Vite HTTP 200.

---

### Fase C — Malla curricular, salones y aulas ✅ *(implementada)*
**BD (implementado):** tablas nuevas `study_plans` (`planes_estudio`),
`study_plan_courses` (`plan_estudio_cursos`), `classrooms` (`aulas`) y `salons`
(`salones`). A `enrollments` se le agregó `salon_id` (nullable, FK `RESTRICT`).
`sections` queda en desuso (no se elimina hasta Fase I).
> **Decisión documentada:** `niveles_academicos` se difiere a la Fase I. La app ya
> modela "nivel (colegio) / carrera (universidad)" con `academic_programs.kind`, y
> crear una tabla paralela ahora duplicaría esa estructura sin consumidores; la tabla
> final se generará en la convergencia PostgreSQL (Fase I) como parte del renombrado.

**Backend (implementado):**
- `study_plans`: plan por programa (nombre, descripción, créditos totales) y
  `study_plan_courses` con clave `UNIQUE (plan_id, subject_id)`; `credits` nullable
  (si es NULL se heredan los de la materia), `is_required`, `order_index`. CRUD de
  planes + agregar/quitar curso del plan.
- `classrooms`: aulas físicas (nombre, capacidad, notas). CRUD simple.
- `salons`: salón por (período, grado, sección opcional, aula opcional, turno
  mañana/tarde/noche, capacidad) con `UNIQUE (period_id, grade_id, section_id)`.
  CRUD + validación de duplicados (409).
- Endpoint `POST /students/enrollments` acepta `salon_id` opcional y valida que el
  salón exista, pertenezca al mismo período y grado (400 si no) y sea coherente con
  la sección elegida.
- Migraciones idempotentes: `ADD COLUMN IF NOT EXISTS salon_id` +
  `fk_enrollments_salon_id`.

**Frontend (implementado):** la página **Académico** gana pestañas **Planes de
estudio** (crear plan, agregar/quitar cursos desde las materias del programa),
**Salones** (filtros período/programa/grado/sección, crear con turno/capacidad/aula)
y **Aulas** (CRUD). La pestaña **Matrículas** (Estudiantes) gana el selector
"Salón (opcional)" filtrado por período+grado(+sección) y una columna Salón.

**Verificación (implementado):** aula creada; salón 2026-I/Semestre I con turno tarde
y aula (duplicado → 409); plan "Malla Ing. Sistemas 2026" con 2 cursos (créditos
heredados y explícitos; duplicado → 409; quitar curso ok); matrícula con `salon_id`
persiste; salón inexistente → 404; `tsc -b` limpio; tablas y columna confirmadas en
PostgreSQL.

---

### Fase D — Matrícula por cursos y lista de espera ✅ *(implementada)*
**BD (implementado):** tablas nuevas `enrollment_courses` (`matricula_cursos`,
`UNIQUE (enrollment_id, subject_id)`) y `salon_waitlist` (`salon_lista_espera`,
`UNIQUE (salon_id, student_id)`, `position` indexada, estado
esperando/admitido/retirado).

**Backend (implementado):** `POST /students/enrollments` con `salon_id` equivale a
`sp_solicitar_matricula`: bloquea el salón (`SELECT … FOR UPDATE`), valida salón
activo del período (400 si no), rechaza doble matrícula y duplicado en cola (409),
computa ocupación (matrículas activas del salón) vs capacidad; **con cupo** crea la
matrícula y puebla los cursos **obligatorios** del plan del programa
(`study_plan_courses` → `enrollment_courses`, con créditos heredados/explícitos);
**sin cupo** no crea matrícula e inserta en la cola con posición = MAX+1 (mismo
mensaje que el script). Sin `salon_id` **no cambia** el comportamiento histórico.
La respuesta ahora es `{created, enrollment (con cursos), waitlist, message}`.
Nuevos endpoints: `GET /students/waitlist` (filtro por salón, nombres resueltos) y
`DELETE /students/waitlist/{id}` (retirar de la cola). El listado de salones incluye
`occupancy` (cupo ocupado).

**Frontend (implementado):** Matrículas (Estudiantes) muestra el **resumen de cursos
inscritos** del plan tras matricular con salón, la ocupación en el selector
(`ocupados/capacidad`) y, si el salón está lleno, aviso de cola con posición;
nueva pestaña **Lista de espera** (filtro por salón, posición, estado, retirar).
Salones (Académico) muestra ocupación `ocupados/capacidad` con badge "Lleno".

**Verificación (implementado):** matrícula con cupo crea 2 cursos del plan
(2026-II); matrícula en salón lleno (cap. 1) encola en posición #1 sin matrícula y
sin error; reintento → 409; ocupación 1/1; retirar de la cola funciona; matrícula
sin salón conserva el flujo histórico (0 cursos); salón inactivo → 400; `tsc -b`
limpio; tablas y filas confirmadas en PostgreSQL.

---

### Fase E — Asignaciones docentes, horarios y sesiones ✅ *(implementada)*

**BD:** tablas nuevas `teacher_assignments` (`asignaciones_docentes`), `class_sessions`
(`sesiones_clase`) y `student_attendance` (`asistencias_estudiantes`). Alter a `schedules`
para agregar `assignment_id` (nullable, FK `ON DELETE SET NULL`).

**Backend:** al crear/editar un horario se resuelve (o crea) la **asignación**
docente+materia+grupo+salón (`find_or_create_assignment`) y el horario cuelga de ella.
Migración `backfill_asignaciones`: los horarios existentes quedan enlazados a su
asignación (reusando `teacher_user_id` → `teacher_id`; los demo quedan sin docente).
Reescritura del módulo Asistencia: registrar asistencia crea (upsert) la **sesión** de la
asignación en la fecha y una asistencia por estudiante de la matrícula, validando que el
estudiante pertenezca al salón de la sesión (misma regla que el trigger
`fn_validar_asistencia_estudiante`). Sin `assignment_id` se usa la **sesión genérica** del
(salón, fecha) — el flujo legacy de la UI se conserva; una sesión genérica sin salón
agrupa grupos que mezclan salones. Los docentes solo registran en **sus** asignaciones
(403 si intentan otra) o en grupos que cubren con alguna asignación activa. La asistencia
legacy se migra a una sesión genérica y queda visible (`backfill_sesiones`).

**Frontend:** la UI de asistencia **no cambia**; el módulo Horarios gana "Docente"
(seleccionado por asignación) y "Salón", y muestra docente/salón en cada clase.

**Verificación:** asistencia por fecha+sistema de grupo sigue funcionando (admin y
docente con asignación); un docente recibe 403 al registrar en asignación ajena, en un
grupo que no cubre y al eliminar registros de sesiones ajenas.

**Nota:** `period_id` en `teacher_assignments` es opcional porque los horarios semanales
son plantillas reutilizables entre períodos; el período real de cada sesión lo aporta la
matrícula del estudiante. El índice parcial `uq_session_generic_date`
(`WHERE assignment_id IS NULL`) garantiza una sesión genérica por (salón, fecha).

---

### Fase F — Subperiodos, evaluaciones y notas ponderadas ✅ *(implementada)*

**BD:** tablas nuevas `subperiods` (`subperiodos_academicos`), `evaluation_types`
(`tipos_evaluacion`), `evaluations` (`evaluaciones`) y `notas`. La tabla `grades`
queda marcada como legacy (sus filas se conservan; los endpoints individuales
`/grades/{id}` siguen leyéndola como histórico).

**Backend:** `backfill_evaluaciones` siembra los tipos por defecto (Parcial 1/2/3 y
Final, peso 25 c/u) y un subperíodo "Período completo" por período académico; luego
migra cada fila de `grades` a una evaluación del tipo correspondiente por (materia,
grupo/salón, período) y su nota. El promedio usa `fn_promedio_estudiante` (Python):
**la nota final fija el promedio**; si no existe, pondera los parciales presentes
re-normalizando por la suma de sus pesos — con los pesos por defecto (iguales)
coincide exactamente con el promedio simple legacy, así las notas migradas se ven
idénticas. `POST /grades/bulk` conserva su contrato pero escribe en `notas`. Nuevos
endpoints: CRUD de `evaluation-types` (cambiar un peso recalcula los promedios),
`evaluations` (find-or-create por curso/grupo/período + nota final fija si la hay)
con `POST /evaluations/{id}/notas` (validando pertenencia al salón, misma regla de
la tesis) y `subperiods` con cierre (`sp_cerrar_subperiodo`: congela sus notas —
escribir en un subperíodo cerrado devuelve 400).

**Frontend:** la página Notas mantiene la vista actual (parciales + final) y gana la
pestaña "⚖️ Evaluaciones y pesos": editar peso de cada tipo (recalcula promedios),
crear tipos y evaluaciones del curso seleccionado, y cerrar subperíodos (admin).

**Verificación:** la nota migrada (P1=9, P2=8) se ve idéntica (promedio 8.5);
cambiar el peso de una evaluación recalcula el promedio; un subperíodo cerrado
rechaza escrituras (400); el peso fuera de 0–100 se valida; borrar un tipo en uso
da 409.

---

### Fase G — Finanzas avanzadas (cuentas por cobrar y amortización) ✅
**BD:** tablas nuevas `cuentas_por_cobrar`, `pagos`, `pago_detalles`.

**Backend:** la generación masiva (`POST /payments/generate`) ahora crea `cuentas_por_cobrar`
(monto_original, vencimiento, estado PENDIENTE). Al registrar un pago se crea
`pagos` (cabecera: operación, medio, monto) + `pago_detalles` (abono), y el saldo y
estado de la cuenta se recalculan (equivalente Python a `fn_aplicar_pago_cuenta`;
sobrepago → 400). Migración (`backfill_cuentas`): cada `payments` actual pasa a una
cuenta + un pago de liquidación (si tenía abono), recalculando estado
(pagado/parcial/pendiente) desde su saldo. El campo `paid_amount`/`payment_method`
de `payments` deja de usarse (la tabla legacy se conserva). Los endpoints legacy
`/payments` leen/escriben en las tablas nuevas manteniendo su contrato, y se agrega
`GET /payments/records` (historial de operaciones con abonos por concepto).

**Frontend:** los estados visibles (pendiente/parcial/pagado/anulado) y el historial
de abonos por concepto se mantienen; nueva pestaña "Historial de operaciones"
(`GET /payments/records`).

**Verificación:** pagar parcial (150 de 350) → saldo 200, estado PARCIAL; recalcular
por duplicado sin doble cobro (solo crea cuentas para matrículas que no tenían);
sobrepago y eliminación de cobro con pagos → 409.

---

### Fase H — Becas, egreso, configuración y auditoría ✅
**BD:** tablas nuevas `becas_convenios` (Scholarship), `estudiante_beneficios`
(StudentBenefit), `expedientes_egreso` (GraduationRecord), `auditoria` (AuditLog)
y `configuracion_institucion` (InstitutionConfig). Las cinco se crean vía
`create_all`; la configuración se siembra al arranque (`ensure_institution_config`)
absorbiendo la escala de notas (nota_min=0, nota_max, nota_aprobatoria=min_pass).

**Backend:**
- **Módulo finanzas (payments):** `Scholarship` con tipo `PORCENTAJE|MONTO`;
  `StudentBenefit` por matrícula (estudiante + período) con `descuento` adicional
  y `aplicado`. `_calcular_descuento_cuenta` es el equivalente de
  `fn_calcular_descuento_cuenta`: suma % (valor + adicional) y montos fijos,
  tope 100%, y se aplica en `POST /payments` y `POST /payments/generate`
  (el `monto_original` de la cuenta queda con el descuento, como en el SQL de la
  tesis — la cuenta no guarda columna de descuento). Endpoints nuevos:
  `/payments/scholarships` (CRUD + DELETE con 409 si hay beneficios),
  `/payments/benefits` (asignar por estudiante+período, listar, `toggle aplicado`,
  eliminar).
- **Módulo egreso (nuevo `/graduations`):** `calcular_egreso` usa `calcular_promedio`
  (por materia) y los créditos de `enrollment_courses`; promedio final ponderado por
  créditos, `creditos_aprobados` = sumatoria de materias con promedio ≥ nota
  aprobatoria (desde `configuracion_institucion`, fallback escala → 10.5).
  `POST /graduations` registra el expediente (upsert por matrícula), marca la
  matrícula como `egresado` si el tipo es EGRESO, y devuelve el desglose por curso.
- **Módulo auditoría (nuevo `/audit`):** `registrar_auditoria` se cablea en:
  update de notas (`POST /grades/evaluations/{id}/notas`), emisión de cuentas
  (`cuentas_por_cobrar`), pagos (`pagos`), asignación/creación de becas y egreso.
  `GET /audit` filtra por tabla/operación (admin).
- **Configuración:** `GET/PUT /institutions/config` (`nota_min/max`,
  `nota_aprobatoria`, `tipo_periodo`, `moneda`).

**Frontend:** pestaña "🎓 Becas y convenios" en Pagos (registrar beca, asignar a
estudiante por período, pausar/aplicar); pestaña "🎓 Exp. egreso" en Estudiantes
(formulario + informe con promedio, créditos y desglose por curso); "⚙️ Configuración"
y "🛡️ Auditoría" en Instituciones (admin).

**Verificación (end-to-end):**
- Beca 50% asignada a María (per. 2026-I) → emitir cuenta 350 → `monto_original` 175,
  saldo 175; pagar 100 → saldo 75 PARCIAL (auditoría registra el descuento y el abono).
- Egreso de la matrícula de María: promedio ponderado 10.3, créditos aprobados 6/10,
  matrícula marcada egresada, desglose Programación I 8.5 (no aprob.) / Prog. II 11.5
  (aprob.).
- Docente (prof.juan) registra nota Final → auditoría `UPDATE notas` con su usuario.
- `configuracion_institucion` con nota_max 20 y nota_aprobatoria 10.5 (absorbida de
  la escala).

---

### Fase I — Convergencia e integridad en la BD (en curso)
- ✅ **Procedimientos PostgreSQL portados y en uso:** `sp_solicitar_matricula` (cupo/lista de
  espera), `fn_validar_asistencia_estudiante` + trigger `tg_validar_asistencia_estudiante`,
  `sp_registrar_asistencia` (upsert), `fn_aplicar_pago_cuenta` (abono y recálculo de
  saldo/estado), `sp_registrar_pago` (abono completo: pago + detalle + recálculo) y
  `sp_cerrar_subperiodo`. Se instalan de forma idempotente en cada arranque
  (`backend/app/core/procedures.py`) y los endpoints del backend los invocan: matrícula
  con salón, pago de cobros, asistencia y cierre de subperíodo.
- ✅ **Entregable:** `docs/ddl_final.sql` (DDL completo de los modelos + procedimientos) y
  `docs/diagrama_er.md` (diagrama ER en Mermaid), generados desde los modelos con
  `backend/scripts/generate_ddl.py` (43 tablas, 6 funciones, 1 trigger).
- ⏳ **Multi-institución funcional:** vista/servicio de "institución activa" para el
  superadmin y aislamiento real de datos por `institucion_id` (pendiente).
- ⏳ **Limpieza:** eliminar tablas legacy (`grades`, `sections`) y columnas sobrantes
  (`schedules.teacher_user_id`; `users.role` ya retirado en la Fase B) (pendiente).
- **Opcional:** renombrar tablas/columnas al español de la propuesta (ALTER TABLE
  RENAME, una sola vez) para que coincida 1:1 con el script de la tesis.

---

## 4. Decisiones tomadas (se pueden cambiar)

1. **No eliminar nada hasta la Fase I:** toda fase es aditiva; legacy se depura al final.
2. **Lógica primero en Python, portada a BD al final (Fase I):** mantiene la
   arquitectura actual (módulos independientes, fácil de depurar y de demostrar por
   API) y reserva los procedimientos almacenados como "módulo de integridad" de la tesis.
3. **Nombres en inglés** para tablas existentes/nuevas, con mapeo documentado (sección 2).
   Se puede renombrar todo al español en la Fase I si la tesis lo requiere.
4. **Mecánica de migración:** runner idempotente (`core/migrations.py`) porque
   `create_all` no altera tablas; los cambios siempre son `ADD COLUMN IF NOT EXISTS`,
   `CREATE ... IF NOT EXISTS`, seeds condicionales.

## 5. Orden y dependencias

```
A (RBAC) → B (personas/docentes) → C (plan/salones) → D (matrícula/cola)
                                                        ↓
E (asignaciones/sesiones) → F (evaluaciones) → G (finanzas) → H (becas/egreso/auditoría)
                                                        ↓
                                                    I (convergencia)
```

Cada fase termina con: API levantada, `tsc -b` limpio, y las pruebas manuales del
criterio de verificación pasando. Las fases A–H son incrementales y no requieren
borrar la base ni perder los datos demo.
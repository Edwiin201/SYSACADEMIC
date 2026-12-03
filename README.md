# 🎓 SYSACADEMIC

**Sistema de Información Académico** multi-institución, adaptable a **universidades y colegios**.

> Proyecto de tesis — Stack: **Python (FastAPI) + React (Vite/TypeScript) + PostgreSQL**.
> Arquitectura modular · RBAC (roles y permisos) · Multi-tenant · API REST documentada.

---

## 📋 Descripción general

SYSACADEMIC centraliza la gestión académica y administrativa de una institución educativa:

- **Multi-institución (multi-tenant):** una sola instalación administra varias instituciones
  (universidad y colegio) con los datos aislados por institución.
- **RBAC:** 5 roles y 21 permisos que controlan el acceso a módulos, endpoints y acciones.
- **13 módulos de backend** y **14 páginas de frontend** (incluye login y centro de ayuda).
- **Base de datos de 44 tablas** con procedimientos almacenados, funciones y triggers.
- **API REST** documentada automáticamente con OpenAPI/Swagger.
- **Despliegue en producción** con Nginx + Gunicorn + systemd sobre Ubuntu.

---

## 🛠️ Tecnologías y herramientas utilizadas

### Backend

| Tecnología | Versión | Uso |
|---|---|---|
| Python | 3.11+ (probado en 3.12) | Lenguaje del backend |
| FastAPI | 0.115.6 | Framework de la API REST |
| Uvicorn | 0.34.0 (`uvicorn[standard]`) | Servidor ASGI / worker de Gunicorn |
| Gunicorn | 27.x | Servidor de producción (workers) |
| SQLAlchemy | 2.0.36 | ORM y consultas |
| psycopg2-binary | 2.9.10 | Driver PostgreSQL |
| Pydantic | 2.10.4 | Validación y serialización de datos |
| pydantic-settings | 2.7.0 | Lectura de configuración desde `.env` |
| PyJWT | 2.10.1 | Tokens de autenticación (JWT HS256) |
| bcrypt | 4.2.1 | Hash de contraseñas |
| email-validator | 2.2.0 | Validación de correos |

### Frontend

| Tecnología | Versión | Uso |
|---|---|---|
| React | 18.3.1 | Interfaz de usuario (SPA) |
| TypeScript | 5.6.3 | Tipado estático |
| Vite | 6.0.7 | Build tool y servidor de desarrollo |
| React Router | 6.28.1 | Rutas y rutas protegidas |
| Axios | 1.7.9 | Cliente HTTP (`baseURL: /api`) |
| driver.js | 1.10.2 | Guía interactiva (tours con spotlight) |
| CSS propio | — | Temas visuales `colegio` / `universidad` |

### Base de datos

| Tecnología | Versión | Uso |
|---|---|---|
| PostgreSQL | 16 (producción) / 17 (desarrollo) | Base de datos relacional |
| SQL / PL-pgSQL | — | DDL, procedimientos, funciones y triggers |
| `pg_dump` / `psql` | — | Respaldos y restauración |

### Infraestructura y despliegue

| Tecnología | Uso |
|---|---|
| Ubuntu Server 24.04 LTS | Sistema operativo del servidor |
| Nginx | Sirve el SPA y hace *reverse proxy* de `/api` |
| systemd | Servicio del backend (reinicio automático y arranque) |
| Gunicorn + UvicornWorker | Ejecución del backend en producción |
| GitHub | Control de versiones y despliegue (`git pull`) |
| Certbot / Let's Encrypt | HTTPS (pendiente de dominio) |

### Herramientas de desarrollo y documentación

| Herramienta | Uso |
|---|---|
| Git + GitHub | Versionado del código |
| Node.js 22 / npm 10 | Dependencias y build del frontend |
| Python `venv` + `pip` | Entorno aislado del backend |
| Swagger UI / OpenAPI | Documentación interactiva (`/docs`, `/openapi.json`) |
| PowerShell | Script `levantar.ps1` (arranque local en Windows) |
| Scripts de datos | `seed_demo.py`, `seed_perfiles.py`, `scripts/seed_visual_demo.py`, `scripts/check_demo_scope.py` |
| Scripts de modelo | `scripts/generate_ddl.py` (genera el DDL consolidado) |

---

## 🏗️ Arquitectura

```
Navegador
  │  React SPA (Vite + TypeScript)
  │  HTTP/JSON  ·  Authorization: Bearer <JWT>
  ▼
Nginx  ──/api──▶  Gunicorn + Uvicorn  ──SQLAlchemy──▶  PostgreSQL
  │               (FastAPI, 4 workers)                 (44 tablas)
  └──/*──▶ frontend/dist (SPA, fallback a index.html)
```

- **Monorepo** con `backend/` (FastAPI modular) y `frontend/` (React SPA).
- **Módulos independientes:** cada dominio vive en `backend/app/modules/<módulo>/`
  (`routes.py`, `models.py`, `schemas.py`, `services.py`, `seed.py`).
- **Multi-tenant:** el frontend envía la cabecera `X-Institution-Id` con la institución
  activa; el backend valida que el usuario tenga acceso a ella.
  - El `SUPERADMIN` es global y puede cambiar de institución en caliente.
  - Los usuarios institucionales quedan restringidos a su institución (HTTP 403 si intentan otra).
- **Seguridad:** JWT firmado (HS256, expiración de 24 h) + contraseñas con `bcrypt`.
- **Arranque idempotente:** al iniciar, el backend ejecuta migraciones, instala
  procedimientos/triggers y siembra RBAC y datos base sin duplicar registros.

---

## 📁 Estructura del proyecto

```
SYSACADEMIC/
├── backend/                        # API en Python (FastAPI)
│   ├── app/
│   │   ├── core/                   # Configuración, BD, seguridad (JWT), migraciones/procedimientos
│   │   └── modules/                # ★ Módulos independientes
│   │       ├── auth/               #   Login, JWT, usuarios y RBAC
│   │       ├── institutions/       #   Instituciones, períodos, escalas y configuración
│   │       ├── academics/          #   Programas, grados, secciones, materias, mallas, aulas, salones
│   │       ├── people/             #   Personas, docentes y apoderados
│   │       ├── students/           #   Estudiantes y matrícula (cupos y lista de espera)
│   │       ├── grades/             #   Subperíodos, evaluaciones y notas (promedio ponderado)
│   │       ├── attendance/         #   Sesiones de clase y asistencia
│   │       ├── schedules/          #   Horarios y asignaciones docentes
│   │       ├── payments/           #   Conceptos, cuentas por cobrar, pagos, becas y beneficios
│   │       ├── tramites/           #   Solicitudes y tipos de trámite
│   │       ├── reports/            #   Reportes e indicadores por rol
│   │       ├── graduation/         #   Expedientes de egreso
│   │       └── audit/              #   Auditoría de acciones críticas
│   ├── scripts/                    # generate_ddl.py, seed_visual_demo.py, check_demo_scope.py
│   ├── seed_demo.py / seed_perfiles.py
│   ├── requirements.txt
│   └── .env                        # Configuración local (no versionar)
├── docs/
│   ├── ddl_final.sql               # DDL consolidado del modelo de tesis
│   ├── modelo_bd_propuesto.sql     # Modelo propuesto completo
│   ├── diagrama_er.md              # Diagrama entidad-relación
│   └── backups/                    # Respaldos de la BD (pg_dump, versionados)
├── frontend/                       # Aplicación web (Vite + React + TypeScript)
│   └── src/
│       ├── pages/                  # Una página por módulo (+ Login, Dashboard y Ayuda)
│       ├── components/             # Layout, rutas protegidas, modales, GuidedTour
│       ├── lib/                    # Registro de módulos, permisos, tours guiados
│       ├── context/                # Autenticación y sesión
│       └── services/               # Cliente HTTP (axios)
├── DATOS_DEMO.md                   # Credenciales y datos de demostración
├── PLAN_MIGRACION.md               # Plan de migración al modelo de tesis
├── levantar.ps1                    # Arranque local en Windows (idempotente)
└── README.md
```

---

## 🧩 Módulos del sistema

### Resumen de módulos

| # | Módulo | Backend (`/api/...`) | Página frontend | Permiso(s) principal(es) |
|---|---|---|---|---|
| 1 | Autenticación y usuarios | `/auth` | Login · `/usuarios` | — · `usuarios:gestionar` |
| 2 | Instituciones y configuración | `/institutions` | `/institucion` | `instituciones:editar` / `instituciones:supervisar` |
| 3 | Estructura académica | `/academic` | `/academico` | `periodos:gestionar`, `cursos:gestionar`, `salones:gestionar` |
| 4 | Personas, docentes y apoderados | `/people` | `/docentes` | `docentes:gestionar`, `apoderados:gestionar` |
| 5 | Estudiantes y matrícula | `/students` | `/estudiantes` | `estudiantes:gestionar`, `matriculas:gestionar` |
| 6 | Notas y evaluaciones | `/grades` | `/notas` | `notas:consultar`, `notas:registrar`, `evaluaciones:gestionar` |
| 7 | Asistencia | `/attendance` | `/asistencia` | `asistencia:consultar`, `asistencia:registrar` |
| 8 | Horarios | `/schedules` | `/horarios` | `horarios:gestionar` |
| 9 | Pagos y finanzas | `/payments` | `/pagos` | `finanzas:gestionar` |
| 10 | Solicitudes y trámites | `/solicitudes` | `/solicitudes` | `solicitudes:crear`, `solicitudes:gestionar` |
| 11 | Reportes | `/reports` | `/reportes` | `reportes:consultar` |
| 12 | Egreso | `/graduations` | — (solo API) | `reportes:consultar` (consulta) · registro solo administradores |
| 13 | Auditoría | `/audit` | — (solo API) | Solo administradores (SUPERADMIN / ADMIN_INSTITUCION) |
| 14 | Ayuda y guía interactiva | — | `/ayuda` | — (todos) |

> El menú lateral y la grilla del Dashboard se generan desde un **registro único**
> (`frontend/src/lib/modules.ts`), por lo que rutas, permisos, iconos y etiquetas
> nunca se desincronizan. Un módulo con `permissions: []` es visible para todos.

### 1. Autenticación y usuarios (`/api/auth`)

- `POST /auth/login` → token JWT (HS256, 24 h) y datos del usuario.
- `GET /auth/me` → usuario, rol efectivo (`role_code`) y matriz de permisos.
- `POST /auth/users`, `GET /auth/users`, `PUT /auth/users/{id}`, `DELETE /auth/users/{id}`.
- Contraseñas cifradas con **bcrypt**; protección de rutas en el frontend por permisos.

### 2. Instituciones y configuración (`/api/institutions`)

- `GET /institutions/current`, `/institutions/active`, `GET/POST /institutions`, `PUT /institutions/{id}`.
- Períodos académicos (`/academic-periods`), escalas de calificación (`/grading-scales`).
- Configuración institucional (`/institutions/config`): nota mínima/máxima/aprobatoria,
  tipo de período y moneda.
- La vista de **Institución** cambia según el rol (consola global del SUPERADMIN vs.
  configuración de la institución activa).

### 3. Estructura académica (`/api/academic`)

- Programas/carreras, grados, secciones, materias y **mallas curriculares**
  (planes de estudio + cursos con orden y obligatoriedad).
- Aulas (`classrooms`) y **salones** por período/grado con turno y cupo.
- CRUD completo para cada entidad.

### 4. Personas, docentes y apoderados (`/api/people`)

- Gestión de **docentes** (código, especialidad, usuario vinculado) y **apoderados**
  (ocupación, usuario vinculado).
- Vínculos **estudiante ↔ apoderado** (parentesco y contacto principal).
- `GET /people/my-wards` → pupilos del apoderado autenticado.

### 5. Estudiantes y matrícula (`/api/students`)

- Expediente del estudiante (datos personales, institución, usuario vinculado).
- **Matrícula por período**: programa, grado, salón, estado y cursos matriculados.
- **Cupos y lista de espera** (`salon_waitlist`): si el salón está lleno, el estudiante
  entra a la cola. Lógica en el procedimiento `sp_solicitar_matricula`.
- Actualización y baja de matrículas.

### 6. Notas y evaluaciones (`/api/grades`)

- **Subperíodos** por período académico (bimestres, etc.) y cierre
  (`sp_cerrar_subperiodo`).
- **Tipos de evaluación** configurables con **peso** (por ejemplo, Parcial 1/2/3, Final).
- **Evaluaciones** por período, materia y salón; registro de **notas** por estudiante.
- **Promedio ponderado** (`app/modules/grades/services.py`, equivalente a
  `fn_promedio_estudiante`): la nota final fija el promedio si existe; si no,
  re-normaliza los parciales presentes según sus pesos (con pesos iguales coincide
  con el promedio simple).
- El docente solo opera sobre sus materias/asignaciones.

### 7. Asistencia (`/api/attendance`)

- **Sesiones de clase** (`class_sessions`) generadas desde los horarios/asignaciones.
- Registro por estudiante: **presente, tardanza, ausente, justificado**.
- Validación automática con el trigger `tg_validar_asistencia_estudiante` y el
  procedimiento `sp_registrar_asistencia`.
- El docente solo ve/registra en sus propias asignaciones.

### 8. Horarios (`/api/schedules`)

- CRUD de horarios vinculados a la **asignación docente** (materia, grado, salón,
  día, hora de inicio/fin y aula).

### 9. Pagos y finanzas (`/api/payments`)

- **Conceptos de pago** (pensión, matrícula, etc.) por institución.
- **Cuentas por cobrar** (`cuentas_por_cobrar`) con monto, saldo, vencimiento y estado
  (pendiente/parcial/pagado).
- **Pagos con abonos**: cabecera (`pagos`) + detalle (`pago_detalles`); el saldo se
  recalcula con `fn_aplicar_pago_cuenta` y `sp_registrar_pago`.
- **Historial** de operaciones (`GET /payments/records`).
- **Becas y convenios** (`becas_convenios`) y **beneficios por estudiante**
  (`estudiante_beneficios`) con descuento por porcentaje o monto.

### 10. Solicitudes y trámites (`/api/solicitudes`)

- **Catálogo de tipos de trámite configurable por institución** (CRUD).
- Estudiantes crean y siguen sus solicitudes; pueden **cancelarlas** mientras estén
  pendientes. El administrador puede registrarlas en nombre del estudiante.
- Flujo de estados: `PENDIENTE → APROBADA → ENTREGADA` (o `RECHAZADA` / `CANCELADA`).
- **Constancia imprimible** con folio (impresión del navegador, sin dependencias).

### 11. Reportes (`/api/reports`)

| Reporte | Contenido |
|---|---|
| `resumen` | KPIs: matrículas activas, docentes, promedio general, asistencia, cobrado, saldo, solicitudes pendientes |
| `matriculas` | Matrículas por programa, grado y sección |
| `notas` | Promedio por estudiante/curso y alumnos en riesgo (scoping del docente a sus materias) |
| `asistencia` | Presentes, faltas, tardanzas y justificados por estudiante con rango de fechas |
| `cobros` | Cartera por concepto y mayores deudores |
| `solicitudes` | Solicitudes por tipo y estado |
| `instituciones` | Comparativo global (solo SUPERADMIN) |

- Impresión en ventana lista para papel y **exportación a CSV**.

### 12. Egreso (`/api/graduations`)

- **Expedientes de egreso** (`expedientes_egreso`): listado, registro y detalle.
- La consulta exige el permiso `reportes:consultar`; el registro está reservado a
  administradores de institución y SUPERADMIN.
- Actualmente expuesto por API (sin página propia en el frontend).

### 13. Auditoría (`/api/audit`)

- Registro de **acciones críticas** en la tabla `auditoria` (notas, pagos, egreso, etc.).
- Consulta del historial reservada a administradores (SUPERADMIN / ADMIN_INSTITUCION).
- Actualmente expuesto por API (sin página propia en el frontend).

### 14. Ayuda y guía interactiva (frontend)

- **Centro de ayuda** (`/ayuda`) con guías disponibles según el rol y glosario.
- **Tours guiados** con [driver.js](https://driverjs.com/) (MIT): spotlight que atenúa
  la pantalla e ilumina el elemento del paso actual.
- ~10 recorridos por rol (docentes, matrícula, notas, asistencia, pagos, solicitudes,
  reportes) y **bienvenida automática** en la primera sesión de cada usuario.

---

## 🔐 Roles y permisos (RBAC)

El rol efectivo se deriva del **RBAC** (tablas `roles`, `permissions`, `role_permissions`).
`GET /api/auth/me` devuelve `role_code` y la lista de permisos efectivos.

### Roles

| Código (`role_code`) | Nombre | Alcance | Permisos |
|---|---|---|---|
| `SUPERADMIN` | Superadministrador | Global, todas las instituciones | **21** |
| `ADMIN_INSTITUCION` | Administrador institucional | Su institución | **19** |
| `DOCENTE` | Docente | Sus asignaciones | **7** |
| `ESTUDIANTE` | Estudiante | Su información y trámites | **3** |
| `APODERADO` | Padre o apoderado | Seguimiento de su representado (solo colegio) | **2** |

### Matriz de permisos

**S** = SUPERADMIN · **A** = ADMIN_INSTITUCION · **D** = DOCENTE · **E** = ESTUDIANTE · **P** = APODERADO

| Permiso | Descripción | S | A | D | E | P |
|---|---|:-:|:-:|:-:|:-:|:-:|
| `apoderados:gestionar` | Gestionar apoderados | ✅ | ✅ | — | — | — |
| `asistencia:consultar` | Consultar asistencia | ✅ | ✅ | ✅ | ✅ | ✅ |
| `asistencia:registrar` | Registrar asistencia | ✅ | ✅ | ✅ | — | — |
| `cursos:gestionar` | Gestionar cursos | ✅ | ✅ | — | — | — |
| `docentes:gestionar` | Gestionar docentes | ✅ | ✅ | — | — | — |
| `estudiantes:gestionar` | Gestionar estudiantes | ✅ | ✅ | — | — | — |
| `evaluaciones:gestionar` | Gestionar evaluaciones | ✅ | ✅ | ✅ | — | — |
| `finanzas:gestionar` | Gestionar cobros y pagos | ✅ | ✅ | — | — | — |
| `horarios:gestionar` | Gestionar horarios | ✅ | ✅ | ✅ | — | — |
| `instituciones:crear` | Crear instituciones | ✅ | — | — | — | — |
| `instituciones:editar` | Editar instituciones | ✅ | ✅ | — | — | — |
| `instituciones:supervisar` | Supervisar instituciones | ✅ | — | — | — | — |
| `matriculas:gestionar` | Gestionar matrículas | ✅ | ✅ | — | — | — |
| `notas:consultar` | Consultar notas | ✅ | ✅ | ✅ | ✅ | ✅ |
| `notas:registrar` | Registrar notas | ✅ | ✅ | ✅ | — | — |
| `periodos:gestionar` | Gestionar períodos | ✅ | ✅ | — | — | — |
| `reportes:consultar` | Consultar reportes | ✅ | ✅ | ✅ | — | — |
| `salones:gestionar` | Gestionar salones | ✅ | ✅ | — | — | — |
| `solicitudes:crear` | Solicitar trámites académicos | ✅ | ✅ | — | ✅ | — |
| `solicitudes:gestionar` | Gestionar solicitudes de trámite | ✅ | ✅ | — | — | — |
| `usuarios:gestionar` | Gestionar usuarios | ✅ | ✅ | — | — | — |

### Vistas del frontend (rol × tipo de institución)

La interfaz cambia según **dos ejes**: el rol y el **tipo de institución**
(`colegio` / `universidad`), que define la etiqueta visible y el tema visual.

| Rol | Colegio | Universidad |
|---|---|---|
| **Superadministrador** | Consola global (todos los módulos) · etiqueta **COLEGIO** | Consola global · etiqueta **UNIVERSIDAD** |
| **Admin institucional** | Vista institucional · tema escolar | Vista institucional · tema universitario |
| **Docente** | Vista docente · etiqueta **COLEGIO** | Vista docente · etiqueta **UNIVERSIDAD** |
| **Estudiante** | Vista de estudiante · etiqueta **COLEGIO** | Vista de estudiante · etiqueta **UNIVERSIDAD** |
| **Apoderado** | Seguimiento familiar · etiqueta **COLEGIO** | ❌ No aplica (la universidad no maneja apoderados) |

- La etiqueta (`inst-chip`) aparece en la barra lateral, el topbar y el hero del dashboard.
- El SUPERADMIN incluye un **selector de institución** para cambiar en caliente.
- Fuente del tipo: `GET /api/institutions/current` → `institution.type`.

### Usuarios demo

> Detalle completo en [`DATOS_DEMO.md`](./DATOS_DEMO.md).

| Usuario | Contraseña | Rol | Institución |
|---|---|---|---|
| `admin` | `admin123` | SUPERADMIN | Global (todas) |
| `admin.uni` | `admin123` | ADMIN_INSTITUCION | Mi Institución Educativa |
| `admin.colegio` | `admin123` | ADMIN_INSTITUCION | Colegio Los Andes |
| `prof.juan` | `123456` | DOCENTE | Mi Institución Educativa |
| `dni.87654321` | `123456` | DOCENTE | Mi Institución Educativa |
| `prof.carla` / `prof.rosa` | `123456` | DOCENTE | Colegio Los Andes |
| `dni.12345678` | `123456` | ESTUDIANTE | Mi Institución Educativa |
| `dni.20251234` … `dni.20251237` | `123456` | ESTUDIANTE | Colegio Los Andes |
| `dni.11122233` | `123456` | APODERADO | Mi Institución Educativa |
| `dni.10105050` | `123456` | APODERADO | Colegio Los Andes |

---

## 🗄️ Base de datos

El esquema tiene **44 tablas** organizadas por dominio:

| Dominio | Tablas |
|---|---|
| **Núcleo y RBAC** (8) | `institutions`, `users`, `roles`, `permissions`, `role_permissions`, `persons`, `configuracion_institucion`, `auditoria` |
| **Académico** (13) | `academic_periods`, `academic_programs`, `grade_levels`, `sections`, `subjects`, `grading_scales`, `study_plans`, `study_plan_courses`, `classrooms`, `salons`, `schedules`, `teacher_assignments`, `class_sessions` |
| **Personas** (3) | `teachers`, `guardians`, `student_guardians` |
| **Estudiantes y matrícula** (4) | `students`, `enrollments`, `enrollment_courses`, `salon_waitlist` |
| **Notas** (4) | `subperiods`, `evaluation_types`, `evaluations`, `notas` |
| **Asistencia** (2) | `student_attendance`, `attendance` (legacy) |
| **Finanzas** (7) | `payment_concepts`, `cuentas_por_cobrar`, `pagos`, `pago_detalles`, `becas_convenios`, `estudiante_beneficios`, `payments` (legacy) |
| **Trámites** (2) | `tipos_solicitud`, `solicitudes` |
| **Egreso** (1) | `expedientes_egreso` |

**Procedimientos y funciones:**

| Objeto | Uso |
|---|---|
| `sp_solicitar_matricula` | Matrícula con control de cupo y lista de espera |
| `sp_registrar_asistencia` | Registro de asistencia por sesión |
| `sp_cerrar_subperiodo` | Cierre de subperíodo |
| `sp_registrar_pago` / `fn_aplicar_pago_cuenta` | Registro de pago y amortización del saldo |
| `fn_validar_asistencia_estudiante` | Validación de asistencia |
| `tg_validar_asistencia_estudiante` | Trigger de validación |

> Al iniciar, el backend aplica **migraciones idempotentes**, instala procedimientos y
> siembra RBAC, configuración y datos base (`run_migrations`, `install_procedures`,
> `seed_roles_permisos` y los `backfill_*`).

---

## 🔌 API REST

- **Base:** `http://127.0.0.1:8000/api`
- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **OpenAPI:** `http://127.0.0.1:8000/openapi.json`
- **Autenticación:** `Authorization: Bearer <token>`
- **Institución activa:** `X-Institution-Id: <id>`

```bash
# 1) Login
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin123"}'

# 2) Consulta autenticada (con institución activa)
curl http://127.0.0.1:8000/api/auth/me \
  -H "Authorization: Bearer <TOKEN>" \
  -H "X-Institution-Id: 2"
```

- Los errores de negocio se devuelven con `detail` y códigos HTTP estándar
  (`400`, `401`, `403`, `404`, `409`).
- El `SUPERADMIN` puede operar cualquier institución; el resto solo la propia.

---

## 🚀 Puesta en marcha (desarrollo)

### 1. Base de datos (PostgreSQL)

Requisito: PostgreSQL en `127.0.0.1:5432`.

```sql
CREATE USER sysacademic WITH PASSWORD 'SysAcademic2026';
CREATE DATABASE sysacademic_db OWNER sysacademic;
```

Configura la conexión en `backend/.env`:

```env
DATABASE_URL=postgresql+psycopg2://sysacademic:SysAcademic2026@127.0.0.1:5432/sysacademic_db
SECRET_KEY=cambia-esta-clave-en-produccion
```

### 2. Backend (API en `http://127.0.0.1:8000`)

```bash
cd backend
python -m venv .venv
# Windows:  .venv\Scripts\activate
# Linux:    source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

- Documentación: <http://127.0.0.1:8000/docs>
- El administrador inicial se crea automáticamente: **admin / admin123**.

### 3. Frontend (React en `http://localhost:5173`)

```bash
cd frontend
npm install
npm run dev
```

Abre **http://localhost:5173** e inicia sesión.

> **Arranque rápido (Windows):** `.\levantar.ps1` levanta PostgreSQL, backend y frontend
> de una vez. Es idempotente: no reinstala lo que ya existe.

---

## 🌐 Despliegue en producción (referencia)

Arquitectura recomendada: **Ubuntu 22.04/24.04 + PostgreSQL 16 + Nginx + Gunicorn + systemd**.

```bash
# Dependencias
sudo apt install -y python3-venv python3-pip build-essential libpq-dev \
  postgresql postgresql-contrib nginx curl git
# Node.js 22 (NodeSource) para compilar el frontend
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs
```

1. **Backend:** crear `venv`, instalar `requirements.txt` + `gunicorn`, configurar `.env`
   (`DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`) y el servicio systemd.
2. **Frontend:** `npm ci && npm run build` → publicar `frontend/dist`.
3. **Nginx:** servir el SPA con *fallback* a `index.html` y hacer *proxy* de `/api` a
   `127.0.0.1:8000`.
4. **HTTPS:** con dominio apuntando al servidor, emitir certificado con Certbot
   (renovación automática).

**Despliegue seguro (sin romper producción):** respaldar la BD → `git pull` → instalar
dependencias → compilar el frontend en una carpeta temporal → publicar → reiniciar el
backend → verificar salud (`/openapi.json` y el frontend). Si algo falla, restaurar la
versión anterior del frontend y el commit previo (rollback).

---

## 💾 Respaldos de la base de datos

Los respaldos se guardan en `docs/backups/` (SQL plano de `pg_dump`).

**Crear un respaldo (Linux):**

```bash
pg_dump -h 127.0.0.1 -U sysacademic -d sysacademic_db \
  --no-owner --no-privileges --encoding=UTF8 \
  -f docs/backups/sysacademic_db_$(date +%F_%H%M).sql
```

**Restaurar:**

```bash
dropdb -h 127.0.0.1 -U postgres sysacademic_db
createdb -h 127.0.0.1 -U postgres -O sysacademic sysacademic_db
psql -h 127.0.0.1 -U sysacademic -d sysacademic_db -f docs/backups/<archivo>.sql
```

> El respaldo incluido en `docs/backups/` deja el sistema con datos de demostración
> listos para usar (ver [`DATOS_DEMO.md`](./DATOS_DEMO.md)).

---

## ✅ Estado del proyecto

| Fase | Módulo | Estado |
|---|---|---|
| 1 | Backend base + Auth (login, roles, JWT) | ✅ Implementado |
| 2 | Frontend base (login + dashboard) | ✅ Implementado |
| 3 | Instituciones (configuración universidad/colegio) | ✅ Implementado |
| 4 | Académico (niveles, carreras, grados, materias) | ✅ Implementado |
| 5 | Estudiantes y Matrícula | ✅ Implementado |
| 6 | Notas y Calificaciones | ✅ Implementado |
| 7 | Asistencia | ✅ Implementado |
| 8 | Horarios | ✅ Implementado |
| 9 | Pagos y Cobros | ✅ Implementado |
| 10 | Usuarios y permisos desde la interfaz | ✅ Implementado |
| 11 | Solicitudes y Trámites | ✅ Implementado |
| 12 | Reportes e indicadores por rol | ✅ Implementado |
| 13 | Guía interactiva (ayuda, tours por rol) | ✅ Implementado |
| 14 | Documentación y manual de la tesis | 🟡 En progreso |
| 15 | Despliegue en producción (Nginx + Gunicorn + PostgreSQL 16) | ✅ Implementado |

### 🗺️ Migración al modelo de datos propuesto (tesis)

Plan completo en [`PLAN_MIGRACION.md`](./PLAN_MIGRACION.md) y modelo en
[`docs/modelo_bd_propuesto.sql`](./docs/modelo_bd_propuesto.sql).

| Fase | Alcance | Estado |
|---|---|---|
| A | RBAC: roles, permisos y matriz rol↔permiso + `/me` con permisos | ✅ |
| B | Personas, docentes y apoderados (`persons`, `teachers`, `guardians`, `student_guardians`) | ✅ |
| C | Malla curricular, salones y aulas (`study_plans`, `study_plan_courses`, `classrooms`, `salons`) | ✅ |
| D | Matrícula por cursos y lista de espera (`enrollment_courses`, `salon_waitlist`) | ✅ |
| E | Asignaciones docentes, sesiones y asistencia por sesión (`teacher_assignments`, `class_sessions`, `student_attendance`) | ✅ |
| F | Subperíodos, evaluaciones y notas ponderadas (`subperiods`, `evaluation_types`, `evaluations`, `notas`) | ✅ |
| G | Cuentas por cobrar, pagos y amortización (`cuentas_por_cobrar`, `pagos`, `pago_detalles`) | ✅ |
| H | Becas/beneficios, egreso, configuración institucional y auditoría | ✅ |
| I | Procedimientos PostgreSQL, DDL final y diagrama ER | ✅ |

---

## 📚 Documentación del repositorio

| Archivo | Contenido |
|---|---|
| [`DATOS_DEMO.md`](./DATOS_DEMO.md) | Credenciales demo y datos de demostración |
| [`PLAN_MIGRACION.md`](./PLAN_MIGRACION.md) | Plan de migración por fases al modelo de tesis |
| [`docs/ddl_final.sql`](./docs/ddl_final.sql) | DDL consolidado del modelo |
| [`docs/modelo_bd_propuesto.sql`](./docs/modelo_bd_propuesto.sql) | Modelo de base de datos propuesto |
| [`docs/diagrama_er.md`](./docs/diagrama_er.md) | Diagrama entidad-relación |
| [`docs/backups/`](./docs/backups/) | Respaldos de la base de datos |

---

## 👥 Créditos

Proyecto de tesis — repositorio: <https://github.com/Edwiin201/SYSACADEMIC>

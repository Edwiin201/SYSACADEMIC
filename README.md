# 🎓 SYSACADEMIC

**Sistema de Información Académico** adaptable a cualquier institución educativa: universidades y colegios.

> Proyecto de tesis — Stack: **Python (FastAPI) + React (Vite/TypeScript) + PostgreSQL**, arquitectura modular (cada módulo se desarrolla de forma independiente).

---

## 📁 Estructura del proyecto

```
SYSACADEMIC/
├── backend/                  # API en Python (FastAPI)
│   ├── app/
│   │   ├── core/             # Configuración, conexión a BD, seguridad (JWT)
│   │   ├── modules/          # ★ Módulos independientes
│   │   │   ├── auth/         #   Usuarios, roles, login (✓ implementado)
│   │   │   ├── institutions/ #   Configuración universidad/colegio (✓ implementado)
│   │   │   ├── academics/    #   Carreras, grados, materias (✓ implementado)
│   │   │   ├── students/     #   Estudiantes y matrícula (✓ implementado)
│   │   │   ├── grades/       #   Notas y calificaciones (✓ implementado)
│   │   │   ├── attendance/   #   Asistencia (✓ implementado)
│   │   │   ├── schedules/    #   Horarios (✓ implementado)
│   │   │   ├── payments/     #   Pagos y cobros (✓ implementado)
│   │   │   ├── tramites/     #   Solicitudes y tipos de trámite (✓ implementado)
│   │   │   └── reports/      #   Reportes e indicadores por rol (✓ implementado)
│   ├── requirements.txt
│   └── .env                  # Configuración local (no versionar)
├── docs/
│   ├── ddl_final.sql          # DDL consolidado del modelo de tesis
│   ├── modelo_bd_propuesto.sql
│   ├── diagrama_er.md
│   └── backups/               # Respaldos de la BD (pg_dump, versionados)
└── frontend/                 # Aplicación web en React (Vite + TypeScript)
    └── src/
        ├── pages/            # Una página por módulo (+ Ayuda)
        ├── components/       # Layout, rutas protegidas, modales, GuidedTour
        ├── lib/              # Registro de módulos, permisos, tours guiados
        ├── context/          # Estado de autenticación
        └── services/         # Cliente HTTP (axios)
```

---

## 🚀 Puesta en marcha (desarrollo)

### 1. Base de datos (PostgreSQL)

Requisito: PostgreSQL instalado y corriendo en `127.0.0.1:5432`.

```sql
CREATE USER sysacademic WITH PASSWORD 'SysAcademic2026';
CREATE DATABASE sysacademic_db OWNER sysacademic;
```

> Los datos de conexión se configuran en `backend/.env`.

### 2. Backend (API en `http://127.0.0.1:8000`)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload
```

- Documentación interactiva (Swagger): http://127.0.0.1:8000/docs
- El administrador inicial se crea automáticamente: **admin / admin123**

### 3. Frontend (React en `http://localhost:5173`)

```bash
cd frontend
npm install
npm run dev
```

Abre **http://localhost:5173** en Chrome e inicia sesión.

> **Arranque rápido (Windows):** `.\levantar.ps1` levanta PostgreSQL, el backend y el
> frontend de una sola vez (es idempotente: no reinstala lo que ya existe).

### 4. Respaldo y restauración de la base de datos

Los respaldos se guardan versionados en `docs/backups/` (formato SQL plano de `pg_dump`).

**Crear un respaldo:**

```powershell
$pg   = "$env:ProgramFiles\PostgreSQL\17\bin"
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$env:PGPASSWORD = 'SysAcademic2026'
& "$pg\pg_dump.exe" -h 127.0.0.1 -p 5432 -U sysacademic -d sysacademic_db `
  --no-owner --no-privileges --encoding=UTF8 -f "docs\backups\sysacademic_db_$stamp.sql"
```

**Restaurar un respaldo** (recrea la BD desde cero):

```powershell
& "$pg\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -c "DROP DATABASE IF EXISTS sysacademic_db;"
& "$pg\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -c "CREATE DATABASE sysacademic_db OWNER sysacademic;"
& "$pg\psql.exe" -h 127.0.0.1 -p 5432 -U sysacademic -d sysacademic_db -f "docs\backups\<archivo>.sql"
```

> El último respaldo incluido en el repositorio es la fuente más rápida para dejar
> el sistema con datos de demostración listos para usar (ver [`DATOS_DEMO.md`](./DATOS_DEMO.md)).

---

## ✅ Hoja de ruta

| Fase | Módulo | Estado |
|------|--------|--------|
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
| 11 | Solicitudes y Trámites (tipos configurables, flujo de estados, constancia imprimible) | ✅ Implementado |
| 12 | Reportes e indicadores por rol (pestañas, impresión y exportación CSV) | ✅ Implementado |
| 13 | Guía interactiva (centro de ayuda, tours guiados por rol, bienvenida de primera visita) | ✅ Implementado |
| 14 | Documentación y manual de la tesis | ⏳ Pendiente |

### 🔎 Detalle de los últimos módulos

**Solicitudes y Trámites** (`backend/app/modules/tramites/`)
- Catálogo de *tipos de solicitud* configurable por institución (CRUD).
- Flujo de estados: `PENDIENTE → APROBADA → ENTREGADA` (o `RECHAZADA` / `CANCELADA`).
- El administrador aprueba/rechaza y entrega; el estudiante puede cancelar mientras esté pendiente.
- Constancia imprimible con folio (`window.print()`, sin dependencias externas).

**Reportes** (`backend/app/modules/reports/`)
- Pestañas por reporte con *scoping* según rol (el docente solo ve sus cursos).
- Impresión en ventana lista para papel y exportación a CSV.
- Indicadores de resumen, matrículas, notas, asistencia, cobros y solicitudes.

**Guía interactiva** (`frontend/src/lib/tours.ts`, `GuidedTour.tsx`, `pages/Ayuda.tsx`)
- Spotlight con [driver.js](https://driverjs.com/) (MIT): atenúa la pantalla y solo ilumina
  el elemento del paso actual.
- ~10 tours guiados por rol (crear docentes, matricular, notas, asistencia, pagos,
  solicitudes, reportes) + recorrido de bienvenida automático en la primera sesión
  de cada usuario (se recuerda en `localStorage`).
- Centro de ayuda con las guías disponibles según el rol y un glosario de conceptos.

### 🗺️ Migración hacia el modelo de datos propuesto (tesis)

El sistema evoluciona por fases hacia la propuesta de base de datos de la tesis
(40+ tablas, RBAC, multi-tenant, procedimientos almacenados). El plan completo
está en [`PLAN_MIGRACION.md`](./PLAN_MIGRACION.md) y el modelo propuesto completo
en [`docs/modelo_bd_propuesto.sql`](./docs/modelo_bd_propuesto.sql).

| Fase | Alcance | Estado |
|------|---------|--------|
| A | RBAC: roles, permisos y matriz rol↔permiso (tablas `roles`, `permissions`, `role_permissions`) + `/me` con permisos | ✅ Implementado |
| B | Personas, docentes y apoderados (tablas `persons`, `teachers`, `guardians`, `student_guardians`; `users.role` → rol derivado del RBAC) | ✅ Implementado |
| C | Malla curricular, salones y aulas (tablas `study_plans`, `study_plan_courses`, `classrooms`, `salons`; `enrollments.salon_id`) | ✅ Implementado |
| D | Matrícula por cursos y lista de espera (tablas `enrollment_courses`, `salon_waitlist`; flujo `sp_solicitar_matricula` con cupo/cola) | ✅ Implementado |
| E | Asignaciones docentes, sesiones y asistencia por sesión (tablas `teacher_assignments`, `class_sessions`, `student_attendance`; `schedules.assignment_id`; docentes solo en sus asignaciones) | ✅ Implementado |
| F | Subperiodos, evaluaciones y notas ponderadas (tablas `subperiods`, `evaluation_types`, `evaluations`, `notas`; promedio ponderado `fn_promedio_estudiante`; `grades` queda legacy) | ✅ Implementado |
| G | Cuentas por cobrar, pagos y amortización (tablas `cuentas_por_cobrar`, `pagos`, `pago_detalles`; pago = cabecera + abono que recalcula saldo `fn_aplicar_pago_cuenta`; historial de operaciones) | ✅ Implementado |
| H | Becas y beneficios con descuento automático al emitir la cuenta (`becas_convenios`, `estudiante_beneficios`; `fn_calcular_descuento_cuenta`); expedientes de egreso con promedio ponderado y créditos (`expedientes_egreso`); configuración institucional (`configuracion_institucion`) y auditoría de acciones críticas (`auditoria`) | ✅ Implementado |
| I | Convergencia: procedimientos PostgreSQL portados y en uso (matrícula `sp_solicitar_matricula`, pago `sp_registrar_pago`/`fn_aplicar_pago_cuenta`, asistencia `sp_registrar_asistencia` + trigger, cierre `sp_cerrar_subperiodo`) + DDL final y diagrama ER generados | ✅ |

---

## 🔐 Roles del sistema

El rol efectivo se deriva del **RBAC** (tablas `roles`, `permissions`,
`role_permissions`). El código del rol se expone en `GET /api/auth/me` como
`role_code`.

| Código (`role_code`) | Alto nivel | Descripción |
|----------------------|-----------|-------------|
| `SUPERADMIN` | Superadministrador | Consola global (multi-institución): administra todas las instituciones |
| `ADMIN_INSTITUCION` | `admin` | Administra su institución: académico, estudiantes, notas, pagos, trámites, reportes |
| `DOCENTE` | `docente` | Registra notas y asistencia; ve reportes de sus cursos |
| `ESTUDIANTE` | `estudiante` | Consulta su información, notas, asistencia y sus trámites |
| `APODERADO` | `representante` | Representante legal del estudiante (solo colegio) |

### 🖥️ Vistas del frontend (rol × tipo de institución)

Cada sesión dibuja un dashboard según **dos ejes**: el rol del usuario (módulos y
contenido) y el **tipo de institución** (`colegio` / `universidad`), que define la
*etiqueta* visible en la plataforma y el tema visual del panel.

| Rol | `colegio` | `universidad` |
|-----|-----------|---------------|
| **Superadministrador** | Consola global propia (todos los módulos, sin restricciones) · etiqueta **COLEGIO** | Consola global propia · etiqueta **UNIVERSIDAD** |
| **Admin institucional** | Vista institucional · etiqueta **COLEGIO** (tema escolar) | Vista institucional · etiqueta **UNIVERSIDAD** (tema universitario) |
| **Docente** | Vista docente · etiqueta **COLEGIO** | Vista docente · etiqueta **UNIVERSIDAD** |
| **Apoderado** | Vista de seguimiento familiar · etiqueta **COLEGIO** | ❌ Vista omitida (no aplica) |
| **Estudiante** | Vista de estudiante · etiqueta **COLEGIO** | Vista de estudiante · etiqueta **UNIVERSIDAD** |

- La etiqueta (`inst-chip`) se muestra en la barra lateral, el topbar y el hero del
  dashboard, con su tema de color (`theme-colegio` / `theme-universidad`).
- El SUPERADMIN recibe un hero de **consola global** con estética propia
  (`is-global`), distinto al dashboard institucional del admin.
- La universidad **no maneja apoderados**: si un usuario `representante` accede en
  una institución tipo `universidad`, se muestra un aviso y no la vista de apoderado.
- Fuente del tipo: `GET /api/institutions/current` → `institution.type`
  (resuelto por el contexto multiinstitución `X-Institution-Id`).

---

## 🧩 Módulos y navegación

El menú lateral y la grilla de accesos del Dashboard se generan desde un
**registro único de módulos** (`frontend/src/lib/modules.ts`), de modo que rutas,
permisos, iconos y etiquetas nunca se desincronizan. Un módulo con
`permissions: []` es visible para todos los roles.

| Módulo | Ruta | Permiso requerido |
|--------|------|-------------------|
| Resumen | `/` | — (todos) |
| Institución | `/institucion` | `instituciones:editar` / `instituciones:supervisar` |
| Gestión académica | `/academico` | `periodos:gestionar` / `cursos:gestionar` / `salones:gestionar` |
| Docentes | `/docentes` | `docentes:gestionar` |
| Estudiantes | `/estudiantes` | `estudiantes:gestionar` / `matriculas:gestionar` |
| Notas | `/notas` | `notas:consultar` / `notas:registrar` |
| Asistencia | `/asistencia` | `asistencia:consultar` / `asistencia:registrar` |
| Horarios | `/horarios` | `horarios:gestionar` |
| Pagos y cobros | `/pagos` | `finanzas:gestionar` |
| Solicitudes | `/solicitudes` | `solicitudes:gestionar` / `solicitudes:crear` |
| Reportes | `/reportes` | `reportes:consultar` |
| Usuarios y roles | `/usuarios` | `usuarios:gestionar` |
| Ayuda | `/ayuda` | — (todos) |

> La comprobación de acceso usa `hasAnyPermission(user, [...])`: la matriz de
> permisos efectivos llega desde el backend en `/api/auth/me`.
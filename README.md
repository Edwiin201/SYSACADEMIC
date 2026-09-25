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
│   │   │   ├── institutions/ #   Configuración universidad/colegio (pendiente)
│   │   │   ├── academics/    #   Carreras, grados, materias (pendiente)
│   │   │   ├── students/     #   Estudiantes y matrícula (pendiente)
│   │   │   ├── grades/       #   Notas y calificaciones (pendiente)
│   │   │   ├── attendance/   #   Asistencia (pendiente)
│   │   │   ├── schedules/    #   Horarios (pendiente)
│   │   │   └── payments/     #   Pagos y cobros (pendiente)
│   ├── requirements.txt
│   └── .env                  # Configuración local (no versionar)
└── frontend/                 # Aplicación web en React (Vite + TypeScript)
    └── src/
        ├── pages/            # Una página por módulo
        ├── components/       # Layout, rutas protegidas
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
| 11 | Documentación y manual de la tesis | ⏳ Pendiente |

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

| Rol | Descripción |
|-----|-------------|
| `admin` | Administra toda la institución |
| `docente` | Registra notas y asistencia |
| `estudiante` | Consulta su información |
| `representante` | Representante legal del estudiante (colegio) |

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
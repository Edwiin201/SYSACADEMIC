# SYSACADEMIC — Datos demo (respaldo en Markdown)

_Generado el 2026-09-25 desde la base de datos local `sysacademic_db`. Documento de respaldo de **datos de prueba**; no contiene contraseñas hasheadas, solo las credenciales demo en texto plano._


## 1. Credenciales de acceso (perfiles demo)

| Usuario | Contraseña | Nombre | Rol (RBAC) | Institución |
|---|---|---|---|---|
| `admin` | `admin123` | Administrador del Sistema | SUPERADMIN | Global — todas |
| `prof.juan` | `123456` | Juan Pérez | DOCENTE | Mi Institución Educativa (universidad) |
| `dni.12345678` | `123456` | María Gómez | ESTUDIANTE | Mi Institución Educativa (universidad) |
| `dni.87654321` | `123456` | Ana Torres | DOCENTE | Mi Institución Educativa (universidad) |
| `dni.11122233` | `123456` | Carlos Gómez | APODERADO | Mi Institución Educativa (universidad) |
| `admin.uni` | `admin123` | Administrador de la Universidad | ADMIN_INSTITUCION | Mi Institución Educativa (universidad) |
| `admin.colegio` | `admin123` | Administrador del Colegio | ADMIN_INSTITUCION | Colegio Los Andes (colegio) |
| `prof.carla` | `123456` | Carla Mendoza | DOCENTE | Colegio Los Andes (colegio) |
| `prof.rosa` | `123456` | Rosa Quispe | DOCENTE | Colegio Los Andes (colegio) |
| `dni.20251234` | `123456` | Valentina Mendoza | ESTUDIANTE | Colegio Los Andes (colegio) |
| `dni.20251235` | `123456` | Mateo Rojas | ESTUDIANTE | Colegio Los Andes (colegio) |
| `dni.20251236` | `123456` | Lucía Torres | ESTUDIANTE | Colegio Los Andes (colegio) |
| `dni.20251237` | `123456` | Diego Ramos | ESTUDIANTE | Colegio Los Andes (colegio) |
| `dni.10105050` | `123456` | Doris Mendoza | APODERADO | Colegio Los Andes (colegio) |

*Los demás usuarios (`dni.DEMOxxx`) creados por `seed_demo.py` no tienen cuenta ingresable (solo ficha). La convención de contraseña para cuentas demo es `123456` (personas) y `admin123` (admin).*


## 2. Instituciones y configuración

| ID | Nombre | Tipo | Acrónimo | Dirección | Teléfono | Correo |
|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | universidad | MIE | — | — | — |
| 2 | Colegio Los Andes | colegio | CLA | Av. Los Andes 458 | 01-555-1234 | contacto@losandes.edu.pe |


| Institución | nota_min | nota_max | nota_aprobatoria | tipo_periodo | moneda |
|---|---|---|---|---|---|
| Mi Institución Educativa | 0.0 | 20.0 | 10.5 | universidad | PEN |
| Colegio Los Andes | 0.0 | 20.0 | 10.5 | anio | PEN |

| Institución | Escala | max | aprobatorio |
|---|---|---|---|
| Mi Institución Educativa | Escala 0-20 | 20.0 | 10.5 |
| Colegio Los Andes | Escala 0-20 | 20.0 | 10.5 |

### Operación multitenant (superadministrador)

El usuario `admin` (SUPERADMIN) es **global**: no pertenece a ninguna
institución y puede operar todas. El sistema mantiene **una institución activa
por sesión/petición** y la UI del superadmin incluye un **selector en la barra
superior** para cambiarla en caliente (tema, datos y períodos cambian al
instante). Rutas del flujo:

1. `admin / admin123` → el selector superior lista todas las instituciones.
2. Módulo **Institución → pestaña Instituciones** (solo superadmin): consola
   global con la lista completa, botón **Entrar** para activar una institución
   y formulario **Crear nueva institución** (colegio o universidad).
3. Para crear los usuarios de una institución nueva: entra en ella con
   **Entrar** y usa el módulo **Usuarios**; los usuarios creados quedan
   vinculados a la institución activa en ese momento (verificado:
   `institution_id` = institución activa del request `X-Institution-Id`).

Nota de seguridad: los usuarios institucionales (`admin.uni`, `admin.colegio`,
docentes, etc.) **no** pueden cambiar de institución; siempre operan en la
suya y el backend rechaza cualquier intento de apuntar a otra (HTTP 403).

### Períodos académicos

| ID | Institución | Período | Tipo | Inicio | Fin | Activo |
|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | 2026-I | semestre | 2026-04-01 | 2026-09-30 | True |
| 2 | Mi Institución Educativa | 2026-II | semestre | 2026-08-01 | 2026-12-31 | False |
| 3 | Colegio Los Andes | Año Escolar 2026 | anio | 2026-03-02 | 2026-12-18 | True |

*Total: 3 registros.*


### Programas académicos

| ID | Institución | Programa | Tipo | Código | Activo |
|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | Ingeniería de Sistemas | carrera | IS-01 | True |
| 2 | Mi Institución Educativa | Educación Secundaria | nivel | SEC | True |
| 3 | Colegio Los Andes | Secundaria | nivel | SEC | True |

*Total: 3 registros.*


### Grados

| ID | Programa | Grado | Orden |
|---|---|---|---|
| 1 | Ingeniería de Sistemas | Semestre I | 1 |
| 2 | Educación Secundaria | 1° Grado | 1 |
| 11 | Ingeniería de Sistemas | Semestre II | 2 |
| 12 | Ingeniería de Sistemas | Semestre III | 3 |
| 13 | Ingeniería de Sistemas | Semestre IV | 4 |
| 14 | Ingeniería de Sistemas | Semestre V | 5 |
| 15 | Secundaria | 1° Secundaria | 1 |
| 16 | Secundaria | 2° Secundaria | 2 |
| 17 | Secundaria | 3° Secundaria | 3 |

*Total: 9 registros.*


### Materias

| ID | Institución | Código | Materia | Créditos | Horas |
|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | PRO-101 | Programación I | 4 | 6.0 |
| 2 | Mi Institución Educativa | PRO2 | Programacion II | 4 | 4.0 |
| 11 | Mi Institución Educativa | BD | Base de Datos | 4 | 4.0 |
| 12 | Mi Institución Educativa | ISW | Ingeniería de Software | 3 | 3.0 |
| 13 | Mi Institución Educativa | RED | Redes y Comunicaciones | 3 | 3.0 |
| 14 | Mi Institución Educativa | MAT | Matemática Aplicada | 2 | 3.0 |
| 15 | Colegio Los Andes | MAT | Matemática | 0 | 5.0 |
| 16 | Colegio Los Andes | COM | Comunicación | 0 | 5.0 |
| 17 | Colegio Los Andes | CYT | Ciencias y Tecnología | 0 | 4.0 |
| 18 | Colegio Los Andes | ING | Inglés | 0 | 3.0 |

*Total: 10 registros.*


### Aulas

| ID | Institución | Aula | Capacidad |
|---|---|---|---|
| 1 | Mi Institución Educativa | Aula 101 | 40 |
| 2 | Colegio Los Andes | Aula A | 35 |
| 3 | Colegio Los Andes | Aula B | 35 |

*Total: 3 registros.*


### Salones (período / grado)

| ID | Institución | Período | Grado | Turno | Cupo | Aula |
|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | 2026-I | Semestre I | tarde | 35 | Aula 101 |
| 2 | Mi Institución Educativa | 2026-II | Semestre I | noche | 40 | — |
| 11 | Mi Institución Educativa | 2026-I | Semestre II | manana | 30 | Aula 101 |
| 12 | Mi Institución Educativa | 2026-I | Semestre III | manana | 30 | Aula 101 |
| 13 | Mi Institución Educativa | 2026-I | Semestre IV | manana | 30 | Aula 101 |
| 14 | Mi Institución Educativa | 2026-I | Semestre V | manana | 30 | Aula 101 |
| 15 | Colegio Los Andes | Año Escolar 2026 | 1° Secundaria | manana | 35 | Aula A |
| 16 | Colegio Los Andes | Año Escolar 2026 | 2° Secundaria | manana | 35 | Aula A |
| 17 | Colegio Los Andes | Año Escolar 2026 | 3° Secundaria | tarde | 35 | Aula B |

*Total: 9 registros.*


### Planes de estudio

| ID | Institución | Programa | Plan | Descripción |
|---|---|---|---|---|
| 1 | Mi Institución Educativa | Ingeniería de Sistemas | Malla Ing. Sistemas 2026 | Plan oficial |
| 2 | Colegio Los Andes | Secundaria | Plan Secundaria 2026 | Malla anual de Secundaria (demo) |

*Total: 2 registros.*


### Cursos del plan

| ID | Plan | Materia | Orden | Obligatorio |
|---|---|---|---|---|
| 1 | Malla Ing. Sistemas 2026 | Programación I | 1 | True |
| 3 | Malla Ing. Sistemas 2026 | Programacion II | 2 | True |
| 12 | Malla Ing. Sistemas 2026 | Base de Datos | 3 | True |
| 13 | Malla Ing. Sistemas 2026 | Ingeniería de Software | 4 | True |
| 14 | Malla Ing. Sistemas 2026 | Redes y Comunicaciones | 5 | True |
| 15 | Malla Ing. Sistemas 2026 | Matemática Aplicada | 6 | True |
| 16 | Plan Secundaria 2026 | Matemática | 1 | True |
| 17 | Plan Secundaria 2026 | Comunicación | 2 | True |
| 18 | Plan Secundaria 2026 | Ciencias y Tecnología | 3 | True |
| 19 | Plan Secundaria 2026 | Inglés | 4 | True |

*Total: 10 registros.*


### Personas

| ID | Doc. | N° doc. | Nombre | Apellidos | Género | Teléfono | Correo |
|---|---|---|---|---|---|---|---|
| 1 | dni | 12345678 | María | Gómez | — | — | maria@example.com |
| 2 | otros | AUTO-USER-2 | Juan | Pérez | — | — | juan@prof.edu |
| 3 | dni | 87654321 | Ana | Torres | — | — | ana.torres@prof.edu |
| 4 | dni | 11122233 | Carlos | Gómez | — | 999888777 | — |
| 5 | dni | 44445555 | Luisa | Gómez | — | 999111222 | — |
| 6 | dni | 99999999 | Lucia | Ramirez | femenino | — | — |
| 7 | dni | 88888888 | Sofia | Mendoza | femenino | — | — |
| 8 | dni | 20455678 | Carla | Mendoza | — | — | prof.carla@demo.edu.pe |
| 9 | dni | 30112233 | Rosa | Quispe | — | — | prof.rosa@demo.edu.pe |
| 10 | dni | 20251234 | Valentina | Mendoza | — | — | valentina.mendoza@demo.edu.pe |
| 11 | dni | 20251235 | Mateo | Rojas | — | — | mateo.rojas@demo.edu.pe |
| 12 | dni | 20251236 | Lucía | Torres | — | — | lucia.torres@demo.edu.pe |
| 13 | dni | 20251237 | Diego | Ramos | — | — | diego.ramos@demo.edu.pe |
| 14 | dni | 10105050 | Doris | Mendoza | — | — | dni.10105050@demo.edu.pe |
| 15 | dni | DEMO001 | Ana | García | masculino | — | demo1@tec.edu.pe |
| 16 | dni | DEMO002 | Luis | Pérez | femenino | — | demo2@tec.edu.pe |
| 17 | dni | DEMO003 | María | Fernández | masculino | — | demo3@tec.edu.pe |
| 18 | dni | DEMO004 | Carlos | Rodríguez | femenino | — | demo4@tec.edu.pe |
| 19 | dni | DEMO005 | Lucía | López | masculino | — | demo5@tec.edu.pe |
| 20 | dni | DEMO006 | Diego | Martínez | femenino | — | demo6@tec.edu.pe |
| 21 | dni | DEMO007 | Sofía | Sánchez | masculino | — | demo7@tec.edu.pe |
| 22 | dni | DEMO008 | Martín | Ramírez | femenino | — | demo8@tec.edu.pe |
| 23 | dni | DEMO009 | Valeria | Torres | masculino | — | demo9@tec.edu.pe |
| 24 | dni | DEMO010 | Andrés | Flores | femenino | — | demo10@tec.edu.pe |
| 25 | dni | DEMO011 | Camila | Rivera | masculino | — | demo11@tec.edu.pe |
| 26 | dni | DEMO012 | Jorge | Castillo | femenino | — | demo12@tec.edu.pe |

*Total: 26 registros.*


### Docentes

| ID | Institución | Nombre | Apellidos | Código | Especialidad | Usuario |
|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | Juan | Pérez | D002 | — | prof.juan |
| 2 | Mi Institución Educativa | Ana | Torres | D003 | Álgebra Lineal | dni.87654321 |
| 3 | Colegio Los Andes | Carla | Mendoza | D008 | Matemática | prof.carla |
| 4 | Colegio Los Andes | Rosa | Quispe | D009 | Comunicación | prof.rosa |

*Total: 4 registros.*


### Apoderados

| ID | Institución | Nombre | Apellidos | Ocupación | Usuario |
|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | Carlos | Gómez | Abogado | dni.11122233 |
| 2 | Mi Institución Educativa | Luisa | Gómez | Docente | — |
| 3 | Colegio Los Andes | Doris | Mendoza | Contadora | dni.10105050 |

*Total: 3 registros.*


### Vínculos estudiante-apoderado

| Est. ID | Estudiante | Ap. ID | Apoderado | Parentesco | Contacto ppal |
|---|---|---|---|---|---|
| 1 | María | Gómez | 1 | Carlos | Gómez | padre | True |
| 16 | Valentina | Mendoza | 3 | Doris | Mendoza | madre | True |

*Total: 2 registros.*


### Estudiantes

| ID | Institución | DNI | Nombre | Apellidos | Nacimiento | Correo | Usuario | Activo |
|---|---|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | 12345678 | María | Gómez | 2005-03-15 | maria@example.com | dni.12345678 | True |
| 2 | Mi Institución Educativa | 99999999 | Lucia | Ramirez | 2004-03-10 | — | — | True |
| 3 | Mi Institución Educativa | 88888888 | Sofia | Mendoza | 2005-06-15 | — | — | True |
| 4 | Mi Institución Educativa | DEMO001 | Ana | García | 2005-02-05 | demo1@tec.edu.pe | — | True |
| 5 | Mi Institución Educativa | DEMO002 | Luis | Pérez | 2006-03-05 | demo2@tec.edu.pe | — | True |
| 6 | Mi Institución Educativa | DEMO003 | María | Fernández | 2007-04-05 | demo3@tec.edu.pe | — | True |
| 7 | Mi Institución Educativa | DEMO004 | Carlos | Rodríguez | 2004-05-05 | demo4@tec.edu.pe | — | True |
| 8 | Mi Institución Educativa | DEMO005 | Lucía | López | 2005-06-05 | demo5@tec.edu.pe | — | True |
| 9 | Mi Institución Educativa | DEMO006 | Diego | Martínez | 2006-07-05 | demo6@tec.edu.pe | — | True |
| 10 | Mi Institución Educativa | DEMO007 | Sofía | Sánchez | 2007-08-05 | demo7@tec.edu.pe | — | True |
| 11 | Mi Institución Educativa | DEMO008 | Martín | Ramírez | 2004-09-05 | demo8@tec.edu.pe | — | True |
| 12 | Mi Institución Educativa | DEMO009 | Valeria | Torres | 2005-10-05 | demo9@tec.edu.pe | — | True |
| 13 | Mi Institución Educativa | DEMO010 | Andrés | Flores | 2006-11-05 | demo10@tec.edu.pe | — | True |
| 14 | Mi Institución Educativa | DEMO011 | Camila | Rivera | 2007-12-05 | demo11@tec.edu.pe | — | True |
| 15 | Mi Institución Educativa | DEMO012 | Jorge | Castillo | 2004-01-05 | demo12@tec.edu.pe | — | True |
| 16 | Colegio Los Andes | 20251234 | Valentina | Mendoza | 2011-05-10 | valentina.mendoza@demo.edu.pe | dni.20251234 | True |
| 17 | Colegio Los Andes | 20251235 | Mateo | Rojas | 2011-05-10 | mateo.rojas@demo.edu.pe | dni.20251235 | True |
| 18 | Colegio Los Andes | 20251236 | Lucía | Torres | 2011-05-10 | lucia.torres@demo.edu.pe | dni.20251236 | True |
| 19 | Colegio Los Andes | 20251237 | Diego | Ramos | 2011-05-10 | diego.ramos@demo.edu.pe | dni.20251237 | True |

*Total: 19 registros.*


### Matrículas

| ID | Estudiante | Período | Programa | Grado | Salón | Estado |
|---|---|---|---|---|---|---|
| 1 | María | Gómez | 2026-I | Ingeniería de Sistemas | Semestre I | — | egresado |
| 2 | Lucia | Ramirez | 2026-I | Ingeniería de Sistemas | Semestre I | Aula 101 | activo |
| 3 | María | Gómez | 2026-II | Ingeniería de Sistemas | Semestre I | — | activo |
| 4 | Sofia | Mendoza | 2026-I | Ingeniería de Sistemas | Semestre I | — | activo |
| 6 | Ana | García | 2026-I | Ingeniería de Sistemas | Semestre I | Aula 101 | activo |
| 7 | Luis | Pérez | 2026-I | Ingeniería de Sistemas | Semestre II | Aula 101 | activo |
| 8 | María | Fernández | 2026-I | Ingeniería de Sistemas | Semestre III | Aula 101 | activo |
| 9 | Carlos | Rodríguez | 2026-I | Ingeniería de Sistemas | Semestre IV | Aula 101 | activo |
| 10 | Lucía | López | 2026-I | Ingeniería de Sistemas | Semestre V | Aula 101 | activo |
| 11 | Diego | Martínez | 2026-I | Ingeniería de Sistemas | Semestre I | Aula 101 | activo |
| 12 | Sofía | Sánchez | 2026-I | Ingeniería de Sistemas | Semestre II | Aula 101 | activo |
| 13 | Martín | Ramírez | 2026-I | Ingeniería de Sistemas | Semestre III | Aula 101 | activo |
| 14 | Valeria | Torres | 2026-I | Ingeniería de Sistemas | Semestre IV | Aula 101 | activo |
| 15 | Andrés | Flores | 2026-I | Ingeniería de Sistemas | Semestre V | Aula 101 | activo |
| 16 | Camila | Rivera | 2026-I | Ingeniería de Sistemas | Semestre I | Aula 101 | activo |
| 17 | Jorge | Castillo | 2026-I | Ingeniería de Sistemas | Semestre II | Aula 101 | activo |
| 18 | Valentina | Mendoza | Año Escolar 2026 | Secundaria | 1° Secundaria | Aula A | activo |
| 19 | Mateo | Rojas | Año Escolar 2026 | Secundaria | 1° Secundaria | Aula A | activo |
| 20 | Lucía | Torres | Año Escolar 2026 | Secundaria | 1° Secundaria | Aula A | activo |
| 21 | Diego | Ramos | Año Escolar 2026 | Secundaria | 2° Secundaria | Aula A | activo |

*Total: 20 registros.*


### Cursos de matrícula

| ID | Estudiante | Materia | Obligatorio |
|---|---|---|---|
| 1 | María | Gómez | Programación I | True |
| 2 | María | Gómez | Programacion II | True |
| 3 | María | Gómez | Programación I | True |
| 4 | María | Gómez | Programacion II | True |
| 7 | Ana | García | Programación I | True |
| 8 | Ana | García | Programacion II | True |
| 9 | Ana | García | Base de Datos | True |
| 10 | Ana | García | Ingeniería de Software | True |
| 11 | Ana | García | Redes y Comunicaciones | True |
| 12 | Ana | García | Matemática Aplicada | True |
| 13 | Luis | Pérez | Programación I | True |
| 14 | Luis | Pérez | Programacion II | True |
| 15 | Luis | Pérez | Base de Datos | True |
| 16 | Luis | Pérez | Ingeniería de Software | True |
| 17 | Luis | Pérez | Redes y Comunicaciones | True |
| 18 | Luis | Pérez | Matemática Aplicada | True |
| 19 | María | Fernández | Programación I | True |
| 20 | María | Fernández | Programacion II | True |
| 21 | María | Fernández | Base de Datos | True |
| 22 | María | Fernández | Ingeniería de Software | True |
| 23 | María | Fernández | Redes y Comunicaciones | True |
| 24 | María | Fernández | Matemática Aplicada | True |
| 25 | Carlos | Rodríguez | Programación I | True |
| 26 | Carlos | Rodríguez | Programacion II | True |
| 27 | Carlos | Rodríguez | Base de Datos | True |
| 28 | Carlos | Rodríguez | Ingeniería de Software | True |
| 29 | Carlos | Rodríguez | Redes y Comunicaciones | True |
| 30 | Carlos | Rodríguez | Matemática Aplicada | True |
| 31 | Lucía | López | Programación I | True |
| 32 | Lucía | López | Programacion II | True |
| 33 | Lucía | López | Base de Datos | True |
| 34 | Lucía | López | Ingeniería de Software | True |
| 35 | Lucía | López | Redes y Comunicaciones | True |
| 36 | Lucía | López | Matemática Aplicada | True |
| 37 | Diego | Martínez | Programación I | True |
| 38 | Diego | Martínez | Programacion II | True |
| 39 | Diego | Martínez | Base de Datos | True |
| 40 | Diego | Martínez | Ingeniería de Software | True |
| 41 | Diego | Martínez | Redes y Comunicaciones | True |
| 42 | Diego | Martínez | Matemática Aplicada | True |
| 43 | Sofía | Sánchez | Programación I | True |
| 44 | Sofía | Sánchez | Programacion II | True |
| 45 | Sofía | Sánchez | Base de Datos | True |
| 46 | Sofía | Sánchez | Ingeniería de Software | True |
| 47 | Sofía | Sánchez | Redes y Comunicaciones | True |
| 48 | Sofía | Sánchez | Matemática Aplicada | True |
| 49 | Martín | Ramírez | Programación I | True |
| 50 | Martín | Ramírez | Programacion II | True |
| 51 | Martín | Ramírez | Base de Datos | True |
| 52 | Martín | Ramírez | Ingeniería de Software | True |
| 53 | Martín | Ramírez | Redes y Comunicaciones | True |
| 54 | Martín | Ramírez | Matemática Aplicada | True |
| 55 | Valeria | Torres | Programación I | True |
| 56 | Valeria | Torres | Programacion II | True |
| 57 | Valeria | Torres | Base de Datos | True |
| 58 | Valeria | Torres | Ingeniería de Software | True |
| 59 | Valeria | Torres | Redes y Comunicaciones | True |
| 60 | Valeria | Torres | Matemática Aplicada | True |
| 61 | Andrés | Flores | Programación I | True |
| 62 | Andrés | Flores | Programacion II | True |
| 63 | Andrés | Flores | Base de Datos | True |
| 64 | Andrés | Flores | Ingeniería de Software | True |
| 65 | Andrés | Flores | Redes y Comunicaciones | True |
| 66 | Andrés | Flores | Matemática Aplicada | True |
| 67 | Camila | Rivera | Programación I | True |
| 68 | Camila | Rivera | Programacion II | True |
| 69 | Camila | Rivera | Base de Datos | True |
| 70 | Camila | Rivera | Ingeniería de Software | True |
| 71 | Camila | Rivera | Redes y Comunicaciones | True |
| 72 | Camila | Rivera | Matemática Aplicada | True |
| 73 | Jorge | Castillo | Programación I | True |
| 74 | Jorge | Castillo | Programacion II | True |
| 75 | Jorge | Castillo | Base de Datos | True |
| 76 | Jorge | Castillo | Ingeniería de Software | True |
| 77 | Jorge | Castillo | Redes y Comunicaciones | True |
| 78 | Jorge | Castillo | Matemática Aplicada | True |
| 79 | Valentina | Mendoza | Matemática | True |
| 80 | Valentina | Mendoza | Comunicación | True |
| 81 | Valentina | Mendoza | Ciencias y Tecnología | True |
| 82 | Valentina | Mendoza | Inglés | True |
| 83 | Mateo | Rojas | Matemática | True |
| 84 | Mateo | Rojas | Comunicación | True |
| 85 | Mateo | Rojas | Ciencias y Tecnología | True |
| 86 | Mateo | Rojas | Inglés | True |
| 87 | Lucía | Torres | Matemática | True |
| 88 | Lucía | Torres | Comunicación | True |
| 89 | Lucía | Torres | Ciencias y Tecnología | True |
| 90 | Lucía | Torres | Inglés | True |
| 91 | Diego | Ramos | Matemática | True |
| 92 | Diego | Ramos | Comunicación | True |
| 93 | Diego | Ramos | Ciencias y Tecnología | True |
| 94 | Diego | Ramos | Inglés | True |

*Total: 92 registros.*


### Asignaciones docentes

| ID | Institución | Docente | Materia | Grado | Salón |
|---|---|---|---|---|---|
| 2 | Mi Institución Educativa | Juan | Pérez | Programacion II | Semestre I | Aula 101 |
| 3 | Mi Institución Educativa | Ana | Torres | Programación I | Semestre I | Aula 101 |
| 10 | Colegio Los Andes | Carla | Mendoza | Matemática | 1° Secundaria | Aula A |
| 11 | Colegio Los Andes | Rosa | Quispe | Comunicación | 1° Secundaria | Aula A |
| 12 | Colegio Los Andes | Carla | Mendoza | Ciencias y Tecnología | 2° Secundaria | Aula A |

*Total: 5 registros.*


### Horarios

| ID | Institución | Materia | Grado | Salón | Día | Inicio | Fin | Aula |
|---|---|---|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | Programación I | Semestre I | — | lunes | 07:00:00 | 07:45:00 | A-101 |
| 2 | Mi Institución Educativa | Programacion II | Semestre I | Aula 101 | miercoles | 07:45:00 | 08:30:00 | A-101 |
| 3 | Mi Institución Educativa | Programación I | Semestre I | Aula 101 | viernes | 07:45:00 | 08:30:00 | — |
| 4 | Mi Institución Educativa | Base de Datos | Semestre I | Aula 101 | martes | 08:00:00 | 09:30:00 | Aula 101 |
| 5 | Mi Institución Educativa | Ingeniería de Software | Semestre II | Aula 101 | miercoles | 10:00:00 | 11:30:00 | Aula 102 |
| 6 | Mi Institución Educativa | Programacion II | Semestre III | Aula 101 | jueves | 08:00:00 | 09:30:00 | Lab STEM |
| 7 | Mi Institución Educativa | Matemática Aplicada | Semestre IV | Aula 101 | viernes | 10:00:00 | 11:30:00 | Aula 101 |
| 8 | Mi Institución Educativa | Redes y Comunicaciones | Semestre V | Aula 101 | lunes | 08:00:00 | 09:30:00 | Aula 102 |
| 9 | Mi Institución Educativa | Programación I | Semestre I | Aula 101 | martes | 10:00:00 | 11:30:00 | Aula 101 |
| 10 | Colegio Los Andes | Matemática | 1° Secundaria | Aula A | lunes | 08:00:00 | 09:30:00 | Aula A |
| 11 | Colegio Los Andes | Comunicación | 1° Secundaria | Aula A | martes | 08:00:00 | 09:30:00 | Aula B |
| 12 | Colegio Los Andes | Ciencias y Tecnología | 2° Secundaria | Aula A | martes | 10:00:00 | 11:30:00 | Aula B |

*Total: 12 registros.*


### Sesiones de clase

| ID | Materia | Salón | Fecha | Hora | Estado |
|---|---|---|---|---|---|
| 4 | Base de Datos | Aula 101 | 2026-08-28 | 08:00:00 | dictada |
| 12 | Ingeniería de Software | Aula 101 | 2026-08-28 | 10:00:00 | dictada |
| 20 | Programacion II | Aula 101 | 2026-08-28 | 08:00:00 | dictada |
| 28 | Matemática Aplicada | Aula 101 | 2026-08-28 | 10:00:00 | dictada |
| 36 | Redes y Comunicaciones | Aula 101 | 2026-08-28 | 08:00:00 | dictada |
| 44 | Programación I | Aula 101 | 2026-08-28 | 10:00:00 | dictada |
| 52 | Matemática | Aula A | 2026-09-01 | 08:00:00 | dictada |
| 56 | Comunicación | Aula A | 2026-09-01 | 08:00:00 | dictada |
| 5 | Base de Datos | Aula 101 | 2026-09-04 | 08:00:00 | dictada |
| 13 | Ingeniería de Software | Aula 101 | 2026-09-04 | 10:00:00 | dictada |
| 21 | Programacion II | Aula 101 | 2026-09-04 | 08:00:00 | dictada |
| 29 | Matemática Aplicada | Aula 101 | 2026-09-04 | 10:00:00 | dictada |
| 37 | Redes y Comunicaciones | Aula 101 | 2026-09-04 | 08:00:00 | dictada |
| 45 | Programación I | Aula 101 | 2026-09-04 | 10:00:00 | dictada |
| 11 | Base de Datos | Aula 101 | 2026-09-07 | 08:00:00 | dictada |
| 19 | Ingeniería de Software | Aula 101 | 2026-09-07 | 10:00:00 | dictada |
| 27 | Programacion II | Aula 101 | 2026-09-07 | 08:00:00 | dictada |
| 35 | Matemática Aplicada | Aula 101 | 2026-09-07 | 10:00:00 | dictada |
| 43 | Redes y Comunicaciones | Aula 101 | 2026-09-07 | 08:00:00 | dictada |
| 51 | Programación I | Aula 101 | 2026-09-07 | 10:00:00 | dictada |
| 53 | Matemática | Aula A | 2026-09-08 | 08:00:00 | dictada |
| 57 | Comunicación | Aula A | 2026-09-08 | 08:00:00 | dictada |
| 6 | Base de Datos | Aula 101 | 2026-09-11 | 08:00:00 | dictada |
| 14 | Ingeniería de Software | Aula 101 | 2026-09-11 | 10:00:00 | dictada |
| 22 | Programacion II | Aula 101 | 2026-09-11 | 08:00:00 | dictada |
| 30 | Matemática Aplicada | Aula 101 | 2026-09-11 | 10:00:00 | dictada |
| 38 | Redes y Comunicaciones | Aula 101 | 2026-09-11 | 08:00:00 | dictada |
| 46 | Programación I | Aula 101 | 2026-09-11 | 10:00:00 | dictada |
| 10 | Base de Datos | Aula 101 | 2026-09-14 | 08:00:00 | dictada |
| 18 | Ingeniería de Software | Aula 101 | 2026-09-14 | 10:00:00 | dictada |
| 26 | Programacion II | Aula 101 | 2026-09-14 | 08:00:00 | dictada |
| 34 | Matemática Aplicada | Aula 101 | 2026-09-14 | 10:00:00 | dictada |
| 42 | Redes y Comunicaciones | Aula 101 | 2026-09-14 | 08:00:00 | dictada |
| 50 | Programación I | Aula 101 | 2026-09-14 | 10:00:00 | dictada |
| 54 | Matemática | Aula A | 2026-09-15 | 08:00:00 | dictada |
| 58 | Comunicación | Aula A | 2026-09-15 | 08:00:00 | dictada |
| 7 | Base de Datos | Aula 101 | 2026-09-18 | 08:00:00 | dictada |
| 15 | Ingeniería de Software | Aula 101 | 2026-09-18 | 10:00:00 | dictada |
| 23 | Programacion II | Aula 101 | 2026-09-18 | 08:00:00 | dictada |
| 31 | Matemática Aplicada | Aula 101 | 2026-09-18 | 10:00:00 | dictada |
| 39 | Redes y Comunicaciones | Aula 101 | 2026-09-18 | 08:00:00 | dictada |
| 47 | Programación I | Aula 101 | 2026-09-18 | 10:00:00 | dictada |
| 9 | Base de Datos | Aula 101 | 2026-09-21 | 08:00:00 | dictada |
| 17 | Ingeniería de Software | Aula 101 | 2026-09-21 | 10:00:00 | dictada |
| 25 | Programacion II | Aula 101 | 2026-09-21 | 08:00:00 | dictada |
| 33 | Matemática Aplicada | Aula 101 | 2026-09-21 | 10:00:00 | dictada |
| 41 | Redes y Comunicaciones | Aula 101 | 2026-09-21 | 08:00:00 | dictada |
| 49 | Programación I | Aula 101 | 2026-09-21 | 10:00:00 | dictada |
| 55 | Matemática | Aula A | 2026-09-22 | 08:00:00 | dictada |
| 59 | Comunicación | Aula A | 2026-09-22 | 08:00:00 | dictada |
| 2 | Programacion II | Aula 101 | 2026-09-23 | — | dictada |
| 8 | Base de Datos | Aula 101 | 2026-09-25 | 08:00:00 | dictada |
| 16 | Ingeniería de Software | Aula 101 | 2026-09-25 | 10:00:00 | dictada |
| 24 | Programacion II | Aula 101 | 2026-09-25 | 08:00:00 | dictada |
| 32 | Matemática Aplicada | Aula 101 | 2026-09-25 | 10:00:00 | dictada |
| 40 | Redes y Comunicaciones | Aula 101 | 2026-09-25 | 08:00:00 | dictada |
| 48 | Programación I | Aula 101 | 2026-09-25 | 10:00:00 | dictada |

*Total: 57 sesiones.*


### Asistencia por estudiante

| Estudiante | Total | Presentes | Tardanzas | Ausentes | Justificados |
|---|---|---|---|---|---|
| María | Gómez | 1 | 1 | 0 | 0 | 0 |
| Lucia | Ramirez | 3 | 2 | 1 | 0 | 0 |
| Ana | García | 16 | 16 | 0 | 0 | 0 |
| Luis | Pérez | 8 | 0 | 0 | 8 | 0 |
| María | Fernández | 8 | 8 | 0 | 0 | 0 |
| Carlos | Rodríguez | 8 | 8 | 0 | 0 | 0 |
| Lucía | López | 8 | 0 | 0 | 8 | 0 |
| Diego | Martínez | 16 | 16 | 0 | 0 | 0 |
| Sofía | Sánchez | 8 | 8 | 0 | 0 | 0 |
| Martín | Ramírez | 8 | 0 | 8 | 0 | 0 |
| Valeria | Torres | 8 | 8 | 0 | 0 | 0 |
| Andrés | Flores | 8 | 8 | 0 | 0 | 0 |
| Camila | Rivera | 16 | 8 | 8 | 0 | 0 |
| Jorge | Castillo | 8 | 8 | 0 | 0 | 0 |
| Valentina | Mendoza | 8 | 4 | 2 | 2 | 0 |
| Mateo | Rojas | 8 | 4 | 2 | 2 | 0 |
| Lucía | Torres | 8 | 6 | 0 | 2 | 0 |

### Subperíodos

| ID | Período | Subperíodo | Pos | Activo | Cerrado |
|---|---|---|---|---|---|
| 1 | 2026-I | Período completo | 1 | True | False |
| 2 | 2026-II | Período completo | 1 | False | False |
| 3 | 2026-I | Bimestre 1 | 2 | False | True |
| 5 | Año Escolar 2026 | Bimestre I | 1 | True | False |

*Total: 4 registros.*


### Tipos de evaluación

| ID | Institución | Código | Tipo | Peso |
|---|---|---|---|---|
| 1 | Mi Institución Educativa | parcial1 | Parcial 1 | 25.0 |
| 2 | Mi Institución Educativa | parcial2 | Parcial 2 | 25.0 |
| 3 | Mi Institución Educativa | parcial3 | Parcial 3 | 25.0 |
| 4 | Mi Institución Educativa | final | Final | 25.0 |
| 6 | Colegio Los Andes | parcial1 | Parcial 1 | 25.0 |
| 7 | Colegio Los Andes | parcial2 | Parcial 2 | 25.0 |
| 8 | Colegio Los Andes | parcial3 | Parcial 3 | 25.0 |

*Total: 7 registros.*


### Evaluaciones

| ID | Período | Materia | Salón | Tipo | Nombre |
|---|---|---|---|---|---|
| 3 | 2026-I | Programación I | — | parcial1 | Parcial 1 |
| 4 | 2026-I | Programación I | — | parcial2 | Parcial 2 |
| 9 | 2026-I | Programacion II | — | parcial1 | Parcial 1 - Prog II |
| 10 | 2026-I | Programacion II | — | parcial2 | Parcial 2 - Prog II |
| 11 | 2026-I | Programación I | Aula 101 | final | Final |
| 12 | 2026-I | Base de Datos | Aula 101 | parcial1 | Parcial 1 - Base de Datos |
| 13 | 2026-I | Base de Datos | Aula 101 | parcial2 | Parcial 2 - Base de Datos |
| 14 | 2026-I | Base de Datos | Aula 101 | parcial3 | Parcial 3 - Base de Datos |
| 15 | 2026-I | Ingeniería de Software | Aula 101 | parcial1 | Parcial 1 - Ingeniería de Software |
| 16 | 2026-I | Ingeniería de Software | Aula 101 | parcial2 | Parcial 2 - Ingeniería de Software |
| 17 | 2026-I | Ingeniería de Software | Aula 101 | parcial3 | Parcial 3 - Ingeniería de Software |
| 18 | 2026-I | Programacion II | Aula 101 | parcial1 | Parcial 1 - Programacion II |
| 19 | 2026-I | Programacion II | Aula 101 | parcial2 | Parcial 2 - Programacion II |
| 20 | 2026-I | Programacion II | Aula 101 | parcial3 | Parcial 3 - Programacion II |
| 21 | 2026-I | Matemática Aplicada | Aula 101 | parcial1 | Parcial 1 - Matemática Aplicada |
| 22 | 2026-I | Matemática Aplicada | Aula 101 | parcial2 | Parcial 2 - Matemática Aplicada |
| 23 | 2026-I | Matemática Aplicada | Aula 101 | parcial3 | Parcial 3 - Matemática Aplicada |
| 24 | 2026-I | Redes y Comunicaciones | Aula 101 | parcial1 | Parcial 1 - Redes y Comunicaciones |
| 25 | 2026-I | Redes y Comunicaciones | Aula 101 | parcial2 | Parcial 2 - Redes y Comunicaciones |
| 26 | 2026-I | Redes y Comunicaciones | Aula 101 | parcial3 | Parcial 3 - Redes y Comunicaciones |
| 27 | 2026-I | Programación I | Aula 101 | parcial1 | Parcial 1 - Programación I |
| 28 | 2026-I | Programación I | Aula 101 | parcial2 | Parcial 2 - Programación I |
| 29 | 2026-I | Programación I | Aula 101 | parcial3 | Parcial 3 - Programación I |
| 30 | Año Escolar 2026 | Matemática | Aula A | parcial1 | Parcial 1 - Matemática |
| 31 | Año Escolar 2026 | Matemática | Aula A | parcial2 | Parcial 2 - Matemática |
| 32 | Año Escolar 2026 | Matemática | Aula A | parcial3 | Parcial 3 - Matemática |
| 33 | Año Escolar 2026 | Comunicación | Aula A | parcial1 | Parcial 1 - Comunicación |
| 34 | Año Escolar 2026 | Comunicación | Aula A | parcial2 | Parcial 2 - Comunicación |
| 35 | Año Escolar 2026 | Comunicación | Aula A | parcial3 | Parcial 3 - Comunicación |

*Total: 29 registros.*


### Notas y promedios

| Matrícula | Estudiante | Materia | P1 | P2 | P3 | Final | Promedio | Resultado |
|---|---|---|---|---|---|---|---|---|
| 1 | María Gómez | Programación I | 9.0 | 8.0 | — | — | 8.5 | Desaprobado |
| 1 | María Gómez | Programacion II | 11.0 | 12.0 | — | — | 11.5 | Aprobado |
| 2 | Lucia Ramirez | Programación I | — | — | — | 13.0 | 13.0 | Aprobado |
| 6 | Ana García | Programación I | 14.0 | 15.0 | 16.0 | — | 15.0 | Aprobado |
| 6 | Ana García | Base de Datos | 14.0 | 15.0 | 16.0 | — | 15.0 | Aprobado |
| 7 | Luis Pérez | Ingeniería de Software | 17.0 | 10.0 | 11.0 | — | 12.67 | Aprobado |
| 8 | María Fernández | Programacion II | 12.0 | 13.0 | 14.0 | — | 13.0 | Aprobado |
| 9 | Carlos Rodríguez | Matemática Aplicada | 15.0 | 16.0 | 17.0 | — | 16.0 | Aprobado |
| 10 | Lucía López | Redes y Comunicaciones | 10.0 | 11.0 | 12.0 | — | 11.0 | Aprobado |
| 11 | Diego Martínez | Programación I | 13.0 | 14.0 | 15.0 | — | 14.0 | Aprobado |
| 11 | Diego Martínez | Base de Datos | 13.0 | 14.0 | 15.0 | — | 14.0 | Aprobado |
| 12 | Sofía Sánchez | Ingeniería de Software | 16.0 | 17.0 | 10.0 | — | 14.33 | Aprobado |
| 13 | Martín Ramírez | Programacion II | 11.0 | 12.0 | 13.0 | — | 12.0 | Aprobado |
| 14 | Valeria Torres | Matemática Aplicada | 14.0 | 15.0 | 16.0 | — | 15.0 | Aprobado |
| 15 | Andrés Flores | Redes y Comunicaciones | 17.0 | 10.0 | 11.0 | — | 12.67 | Aprobado |
| 16 | Camila Rivera | Programación I | 12.0 | 13.0 | 14.0 | — | 13.0 | Aprobado |
| 16 | Camila Rivera | Base de Datos | 12.0 | 13.0 | 14.0 | — | 13.0 | Aprobado |
| 17 | Jorge Castillo | Ingeniería de Software | 15.0 | 16.0 | 17.0 | — | 16.0 | Aprobado |
| 18 | Valentina Mendoza | Matemática | 16.0 | 16.0 | 16.0 | — | 16.0 | Aprobado |
| 18 | Valentina Mendoza | Comunicación | 17.0 | 17.0 | 17.0 | — | 17.0 | Aprobado |
| 19 | Mateo Rojas | Matemática | 11.0 | 11.0 | 11.0 | — | 11.0 | Aprobado |
| 19 | Mateo Rojas | Comunicación | 12.0 | 12.0 | 12.0 | — | 12.0 | Aprobado |
| 20 | Lucía Torres | Matemática | 14.0 | 14.0 | 14.0 | — | 14.0 | Aprobado |
| 20 | Lucía Torres | Comunicación | 15.0 | 15.0 | 15.0 | — | 15.0 | Aprobado |

*Total: 24 pares matrícula-materia con notas.*


### Conceptos de pago

| ID | Institución | Código | Concepto | Monto | Activo |
|---|---|---|---|---|---|
| 1 | Mi Institución Educativa | PENSION | Pensión mensual | 350.0 | True |
| 2 | Mi Institución Educativa | PENS2 | Pension period-2 | 0.0 | True |
| 3 | Mi Institución Educativa | MATRICULA | Matrícula | 180.0 | True |
| 4 | Colegio Los Andes | PENSION | Pensión | 450.0 | True |
| 5 | Colegio Los Andes | MATRICULA | Matrícula | 200.0 | True |

*Total: 5 registros.*


### Cuentas por cobrar

| ID | Estudiante | Concepto | Monto | Saldo | Vence | Estado |
|---|---|---|---|---|---|---|
| 1 | María | Gómez | Pensión mensual | 350.0 | 0.0 | 2026-10-10 | pagado |
| 2 | Lucia | Ramirez | Pensión mensual | 350.0 | 200.0 | — | parcial |
| 3 | Sofia | Mendoza | Pensión mensual | 350.0 | 350.0 | — | pendiente |
| 4 | María | Gómez | Pension period-2 | 175.0 | 0.0 | — | pagado |
| 5 | Ana | García | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 6 | Ana | García | Matrícula | 180.0 | 0.0 | 2026-10-15 | pagado |
| 7 | Luis | Pérez | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 8 | Luis | Pérez | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 9 | María | Fernández | Pensión mensual | 350.0 | 175.0 | 2026-10-15 | parcial |
| 10 | María | Fernández | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 11 | Carlos | Rodríguez | Pensión mensual | 350.0 | 350.0 | 2026-10-15 | pendiente |
| 12 | Carlos | Rodríguez | Matrícula | 180.0 | 180.0 | 2026-10-15 | pendiente |
| 13 | Lucía | López | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 14 | Lucía | López | Matrícula | 180.0 | 0.0 | 2026-10-15 | pagado |
| 15 | Diego | Martínez | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 16 | Diego | Martínez | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 17 | Sofía | Sánchez | Pensión mensual | 350.0 | 175.0 | 2026-10-15 | parcial |
| 18 | Sofía | Sánchez | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 19 | Martín | Ramírez | Pensión mensual | 350.0 | 350.0 | 2026-10-15 | pendiente |
| 20 | Martín | Ramírez | Matrícula | 180.0 | 180.0 | 2026-10-15 | pendiente |
| 21 | Valeria | Torres | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 22 | Valeria | Torres | Matrícula | 180.0 | 0.0 | 2026-10-15 | pagado |
| 23 | Andrés | Flores | Pensión mensual | 350.0 | 0.0 | 2026-10-15 | pagado |
| 24 | Andrés | Flores | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 25 | Camila | Rivera | Pensión mensual | 350.0 | 175.0 | 2026-10-15 | parcial |
| 26 | Camila | Rivera | Matrícula | 180.0 | 90.0 | 2026-10-15 | parcial |
| 27 | Jorge | Castillo | Pensión mensual | 350.0 | 350.0 | 2026-10-15 | pendiente |
| 28 | Jorge | Castillo | Matrícula | 180.0 | 180.0 | 2026-10-15 | pendiente |
| 29 | Valentina | Mendoza | Pensión | 450.0 | 225.0 | 2026-10-15 | parcial |
| 30 | Valentina | Mendoza | Matrícula | 200.0 | 200.0 | 2026-10-15 | pendiente |
| 31 | Diego | Ramos | Pensión | 450.0 | 0.0 | 2026-10-15 | pagado |
| 32 | Diego | Ramos | Matrícula | 200.0 | 100.0 | 2026-10-15 | parcial |

*Total: 32 registros.*


### Pagos - cabeceras (`pagos`)

| ID | Estudiante | N° operación | Medio | Monto | Estado | Fecha |
|---|---|---|---|---|---|---|
| 1 | María | Gómez | — | transferencia | 350.0 | realizado | 2026-09-23 12:32:42.203355-05:00 |
| 2 | Lucia | Ramirez | OP-1001 | efectivo | 150.0 | realizado | 2026-09-23 14:57:56.876373-05:00 |
| 3 | María | Gómez | OP-2001 | efectivo | 100.0 | realizado | 2026-09-23 15:11:13.909083-05:00 |
| 6 | María | Gómez | OP-2002 | efectivo | 75.0 | realizado | 2026-09-23 15:26:32.529381-05:00 |
| 7 | Ana | García | OP-001-1 | transferencia | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 8 | Ana | García | OP-001-3 | transferencia | 180.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 9 | Luis | Pérez | OP-002-1 | efectivo | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 10 | Luis | Pérez | OP-002-3 | efectivo | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 11 | María | Fernández | OP-003-1 | transferencia | 175.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 12 | María | Fernández | OP-003-3 | transferencia | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 13 | Lucía | López | OP-005-1 | transferencia | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 14 | Lucía | López | OP-005-3 | transferencia | 180.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 15 | Diego | Martínez | OP-006-1 | efectivo | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 16 | Diego | Martínez | OP-006-3 | efectivo | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 17 | Sofía | Sánchez | OP-007-1 | transferencia | 175.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 18 | Sofía | Sánchez | OP-007-3 | transferencia | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 19 | Valeria | Torres | OP-009-1 | transferencia | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 20 | Valeria | Torres | OP-009-3 | transferencia | 180.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 21 | Andrés | Flores | OP-010-1 | efectivo | 350.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 22 | Andrés | Flores | OP-010-3 | efectivo | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 23 | Camila | Rivera | OP-011-1 | transferencia | 175.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 24 | Camila | Rivera | OP-011-3 | transferencia | 90.0 | realizado | 2026-09-20 10:00:00-05:00 |
| 25 | Valentina | Mendoza | CL-20251234-PENSION | efectivo | 225.0 | realizado | 2026-09-05 09:30:00-05:00 |
| 26 | Diego | Ramos | CL-20251237-PENSION | transferencia | 450.0 | realizado | 2026-09-05 09:30:00-05:00 |
| 27 | Diego | Ramos | CL-20251237-MATRICULA | transferencia | 100.0 | realizado | 2026-09-05 09:30:00-05:00 |

*Total: 25 registros.*


### Pagos legacy (`payments`)

| ID | Estudiante | Concepto | Monto | Abonado | Estado | Método | Pagado en |
|---|---|---|---|---|---|---|---|
| 1 | María | Gómez | Pensión mensual | 350.0 | 350.0 | pagado | transferencia | 2026-09-23 12:32:42.203355-05:00 |

*Total: 1 registros.*


### Detalle de pagos (abonos por cuenta)

| ID | Pago | Cuenta | Abono |
|---|---|---|---|
| 1 | — | 1 | 350.0 |
| 2 | OP-1001 | 2 | 150.0 |
| 3 | OP-2001 | 4 | 100.0 |
| 6 | OP-2002 | 4 | 75.0 |
| 7 | OP-001-1 | 5 | 350.0 |
| 8 | OP-001-3 | 6 | 180.0 |
| 9 | OP-002-1 | 7 | 350.0 |
| 10 | OP-002-3 | 8 | 90.0 |
| 11 | OP-003-1 | 9 | 175.0 |
| 12 | OP-003-3 | 10 | 90.0 |
| 13 | OP-005-1 | 13 | 350.0 |
| 14 | OP-005-3 | 14 | 180.0 |
| 15 | OP-006-1 | 15 | 350.0 |
| 16 | OP-006-3 | 16 | 90.0 |
| 17 | OP-007-1 | 17 | 175.0 |
| 18 | OP-007-3 | 18 | 90.0 |
| 19 | OP-009-1 | 21 | 350.0 |
| 20 | OP-009-3 | 22 | 180.0 |
| 21 | OP-010-1 | 23 | 350.0 |
| 22 | OP-010-3 | 24 | 90.0 |
| 23 | OP-011-1 | 25 | 175.0 |
| 24 | OP-011-3 | 26 | 90.0 |
| 25 | CL-20251234-PENSION | 29 | 225.0 |
| 26 | CL-20251237-PENSION | 31 | 450.0 |
| 27 | CL-20251237-MATRICULA | 32 | 100.0 |

*Total: 25 registros.*


### Beneficios / becas de estudiantes

| Est. ID | Estudiante | Beneficio | Tipo | Valor | % extra | Aplicado |
|---|---|---|---|---|---|---|
| 1 | María | Gómez | Beca Excelencia 50 | PORCENTAJE | 50.0 | 0.0 | True |
| 4 | Ana | García | Beca Excelencia 50 | PORCENTAJE | 50.0 | 0.0 | True |

*Total: 2 registros.*


## 9. Roles y permisos (RBAC)


### Roles

| ID | Código | Nombre | Descripción |
|---|---|---|---|
| 1 | SUPERADMIN | Superadministrador | Acceso total al sistema y a todas las instituciones |
| 2 | ADMIN_INSTITUCION | Administrador institucional | Administra la informacion de su institucion |
| 3 | DOCENTE | Docente | Registra notas, asistencia, evaluaciones y horarios |
| 4 | ESTUDIANTE | Estudiante | Consulta sus notas y asistencia |
| 5 | APODERADO | Padre o apoderado | Consulta notas y asistencia de su representado |

*Total: 5 registros.*


### Matriz rol → permisos

| Rol | Permisos |
|---|---|
| ADMIN_INSTITUCION | `apoderados:gestionar`, `asistencia:consultar`, `asistencia:registrar`, `cursos:gestionar`, `docentes:gestionar`, `estudiantes:gestionar`, `evaluaciones:gestionar`, `finanzas:gestionar`, `horarios:gestionar`, `instituciones:editar`, `matriculas:gestionar`, `notas:consultar`, `notas:registrar`, `periodos:gestionar`, `reportes:consultar`, `salones:gestionar`, `solicitudes:crear`, `solicitudes:gestionar`, `usuarios:gestionar` |
| APODERADO | `asistencia:consultar`, `notas:consultar` |
| DOCENTE | `asistencia:consultar`, `asistencia:registrar`, `evaluaciones:gestionar`, `horarios:gestionar`, `notas:consultar`, `notas:registrar`, `reportes:consultar` |
| ESTUDIANTE | `asistencia:consultar`, `notas:consultar`, `solicitudes:crear` |
| SUPERADMIN | `apoderados:gestionar`, `asistencia:consultar`, `asistencia:registrar`, `cursos:gestionar`, `docentes:gestionar`, `estudiantes:gestionar`, `evaluaciones:gestionar`, `finanzas:gestionar`, `horarios:gestionar`, `instituciones:crear`, `instituciones:editar`, `instituciones:supervisar`, `matriculas:gestionar`, `notas:consultar`, `notas:registrar`, `periodos:gestionar`, `reportes:consultar`, `salones:gestionar`, `solicitudes:crear`, `solicitudes:gestionar`, `usuarios:gestionar` |

## 10. Solicitudes de trámite (módulo nuevo)

Módulo multitenant: los **estudiantes** crean y siguen sus solicitudes (y las
cancelan mientras estén pendientes); los **administradores** aprueban,
rechazan, entregan y pueden registrarlas en nombre del estudiante.

Flujo de estado: `PENDIENTE → APROBADA → ENTREGADA` (o `RECHAZADA` /
`CANCELADA`). Al aprobar/entregar, el botón **Constancia** abre una vista
imprimible formateada.

### Catálogo de tipos (configurable por institución)

| Institución | Tipos (código) |
|---|---|
| Mi Institución Educativa (universidad) | `constancia-estudios`, `constancia-matricula`, `certificado-estudios`, `carnet-universitario`, `duplicado-carnet`, `constancia-egresado`, `solicitud-bachiller`, `solicitud-titulo`, `transferencia`, `egreso`, `retiro-programa`, `convalidacion` |
| Colegio Los Andes (colegio) | `constancia-estudios`, `constancia-matricula`, `certificado-estudios`, `constancia-no-adeudo`, `traslado`, `retiro-colegio`, `duplicado-boletas` |

El admin los crea, edita o desactiva en **Solicitudes → pestaña Tipos de
trámite**. Los estudiantes solo ven los tipos activos.

### Solicitudes demo

| # | Institución | Estudiante | Trámite | Estado |
|---|---|---|---|---|
| 1 | Universidad | María Gómez | Constancia de estudios | APROBADA |
| 2 | Universidad | María Gómez | Solicitud de grado de bachiller | PENDIENTE |
| 3 | Universidad | María Gómez | Duplicado de carné universitario | APROBADA |
| 4 | Universidad | María Gómez | Constancia de matrícula | CANCELADA (prueba de QA) |
| 5 | Colegio | Valentina Mendoza | Documento de traslado | PENDIENTE |
| 6 | Colegio | Mateo Rojas | Constancia de estudios | APROBADA |

*(Los IDs varían según la base; el seed `semilla_solicitudes` los crea de forma
idempotente por estudiante+tipo al ejecutar `seed_perfiles.py`.)*

## 11. Reportes (módulo nuevo)

Página **Reportes** (permiso `reportes:consultar`): cada pestaña genera un
reporte con filtros (período, programa, grado y fechas) y botones **Imprimir**
(ventana con hoja lista para papel) y **Exportar CSV**.

| Reporte | Quién lo ve | Contenido |
|---|---|---|
| Resumen | Admin / Superadmin | KPIs: matrículas activas, docentes, promedio general, asistencia 30 días, cobrado, saldo por cobrar, solicitudes pendientes |
| Matrículas | Admin / Superadmin | Matrículas por programa, grado y sección (activos/retirados/egresados) |
| Notas | Admin / Superadmin / Docente | Promedio por estudiante y curso, alumnos en riesgo (filtro "solo en riesgo"). El docente solo ve sus materias asignadas |
| Asistencia | Admin / Superadmin / Docente | Presentes/faltas/tardanzas/justificados por estudiante con rango de fechas. El docente solo ve sus sesiones/salones |
| Cobros | Admin / Superadmin | Cartera por concepto (monto/cobrado/saldo) y mayores deudores |
| Solicitudes | Admin / Superadmin | Solicitudes de trámite por tipo y estado |
| Instituciones | Solo SUPERADMIN | Comparativo global: estudiantes, docentes, matrículas, cobrado y saldo por institución |

Endpoints (`GET /api/reports/...`): `resumen`, `matriculas`, `notas`,
`asistencia`, `cobros`, `solicitudes`, `instituciones`. El scoping es por rol:
el admin solo consulta su institución activa (`X-Institution-Id`), el docente
solo sus clases, y `instituciones` devuelve 403 a cualquier rol distinto de
SUPERADMIN.

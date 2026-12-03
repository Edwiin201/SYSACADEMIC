# Frontend-Academico

Frontend independiente para la API de SYSACADEMIC. Incluye autenticación JWT,
control visual por roles y los módulos de institución, gestión académica,
docentes, estudiantes, notas, asistencia, horarios, pagos y usuarios.

## Vistas por rol

- `SUPERADMIN`: alcance global, instituciones, usuarios y todos los módulos.
- `ADMIN_INSTITUCION`: gestión completa limitada a su institución.
- `DOCENTE`: evaluaciones, notas, asistencia y horarios asignados.
- `APODERADO`: consulta de notas y asistencia de sus representados.
- `ESTUDIANTE`: consulta de sus propias notas y asistencia.

La navegación y las rutas se autorizan con `role_code` y `permisos` recibidos
desde `/api/auth/me`; ocultar el menú no es la única barrera de acceso.

Cada rol dispone de un panel adaptado con indicadores y gráficas:

- Administración: matrícula por grado, ocupación, carga semanal y filtros.
- Docente: cursos, grupos, agenda y accesos para notas y asistencia.
- Estudiante: promedio, asistencia, carga académica y horario.
- Apoderado: selector de representado y seguimiento académico individual.

## Desarrollo

```bash
npm install
npm run dev
```

Vite abre la aplicación en `http://localhost:5173` y redirige `/api` a
`http://127.0.0.1:8000`.

## Conectar con una API desplegada

Copie `.env.example` a `.env` y configure:

```env
VITE_API_URL=https://api.sudominio.com/api
```

Luego genere la versión de producción:

```bash
npm run build
```

El resultado queda en `dist/`. El backend debe permitir en CORS el dominio en
el que se publique este frontend.

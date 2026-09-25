import { useEffect, useState, type ReactNode } from 'react'
import type React from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, hasAnyPermission, ROLE_META } from '../lib/access'
import { getInstitutionType, INSTITUCION_META, themeFor, type InstitutionInfo } from '../lib/institution'
import Icon from '../components/Icon'
import AcademicCalendar from '../components/AcademicCalendar'

interface Period { id: number; name: string; start_date: string; end_date: string; is_active: boolean }
interface Program { id: number; name: string }
interface GradeLevel { id: number; program_id: number; name: string; order_index: number }
interface Student { id: number; user_id: number | null; first_name: string; last_name: string }
interface Enrollment { id: number; student_id: number; period_id: number; program_id: number; grade_id: number; section_id: number | null; salon_id: number | null; status: string }
interface Teacher { id: number; first_name: string; last_name: string; specialty: string; username: string | null }
interface Subject { id: number; name: string; code: string | null }
interface Salon { id: number; period_id: number; grade_id: number; capacity: number; occupancy: number; grade_name: string; section_name: string | null }
interface Schedule { id: number; program_id: number; grade_id: number; section_id: number | null; subject_id: number; teacher_id: number | null; teacher_name: string | null; salon_id: number | null; day_of_week: string; start_time: string; end_time: string; classroom: string | null }
interface GradeNote { enrollment_id: number; subject_id: number; average: number | null; passed: boolean | null }
interface Attendance { enrollment_id: number; status: string; date: string }
interface Ward { id: number; first_name: string; last_name: string; relationship: string }

interface DashboardData {
  periods: Period[]; programs: Program[]; grades: GradeLevel[]; students: Student[];
  enrollments: Enrollment[]; teachers: Teacher[]; subjects: Subject[]; salons: Salon[];
  schedules: Schedule[]; notes: GradeNote[]; attendance: Attendance[]; wards: Ward[];
  institution: InstitutionInfo | null; scaleMax: number;
}

const emptyData: DashboardData = { periods: [], programs: [], grades: [], students: [], enrollments: [], teachers: [], subjects: [], salons: [], schedules: [], notes: [], attendance: [], wards: [], institution: null, scaleMax: 20 }
const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes']
const MODULES = [
  { to: '/institucion', icon: 'building' as const, title: 'Institución', desc: 'Periodos, escalas y configuración.', tone: 'violet', permissions: ['instituciones:editar', 'instituciones:supervisar'] },
  { to: '/academico', icon: 'book' as const, title: 'Gestión académica', desc: 'Programas, grados y materias.', tone: 'blue', permissions: ['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar'] },
  { to: '/estudiantes', icon: 'students' as const, title: 'Estudiantes', desc: 'Matrículas y expedientes.', tone: 'cyan', permissions: ['estudiantes:gestionar', 'matriculas:gestionar'] },
  { to: '/notas', icon: 'grades' as const, title: 'Notas', desc: 'Evaluaciones y promedios.', tone: 'amber', permissions: ['notas:consultar', 'notas:registrar'] },
  { to: '/asistencia', icon: 'attendance' as const, title: 'Asistencia', desc: 'Control diario por clase.', tone: 'green', permissions: ['asistencia:consultar', 'asistencia:registrar'] },
  { to: '/horarios', icon: 'calendar' as const, title: 'Horarios', desc: 'Clases, aulas y docentes.', tone: 'pink', permissions: ['horarios:gestionar'] },
  { to: '/pagos', icon: 'payments' as const, title: 'Pagos y cobros', desc: 'Cartera y movimientos.', tone: 'indigo', permissions: ['finanzas:gestionar'] },
  { to: '/usuarios', icon: 'users' as const, title: 'Usuarios y roles', desc: 'Accesos y permisos.', tone: 'slate', permissions: ['usuarios:gestionar'] },
]

async function safeGet<T>(path: string): Promise<T[]> {
  try { return (await api.get<T[]>(path)).data } catch { return [] }
}

export default function Dashboard() {
  const { user } = useAuth()
  const roleCode = getRoleCode(user)
  const [data, setData] = useState<DashboardData>(emptyData)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      safeGet<Period>('/academic-periods'), safeGet<Program>('/academic/programs'), safeGet<GradeLevel>('/academic/grades'),
      safeGet<Student>('/students'), safeGet<Enrollment>('/students/enrollments/list'), safeGet<Teacher>('/people/docentes'),
      safeGet<Subject>('/academic/subjects'), safeGet<Salon>('/academic/salons'), safeGet<Schedule>('/schedules'),
      safeGet<GradeNote>('/grades'), safeGet<Attendance>('/attendance'), safeGet<Ward>('/people/my-wards'),
      api.get<InstitutionInfo>('/institutions/current').then((res) => res.data).catch(() => null),
      api.get<{ nota_max: number }>('/institutions/config').then((res) => res.data.nota_max).catch(() => 20),
    ]).then(([periods, programs, grades, students, enrollments, teachers, subjects, salons, schedules, notes, attendance, wards, institution, scaleMax]) => {
      setData({ periods, programs, grades, students, enrollments, teachers, subjects, salons, schedules, notes, attendance, wards, institution, scaleMax })
    }).finally(() => setLoading(false))
  }, [])

  if (loading) return <DashboardSkeleton />
  if (roleCode === 'SUPERADMIN') return <SuperAdminView data={data} />
  if (roleCode === 'ADMIN_INSTITUCION') return <AdminView data={data} />
  if (roleCode === 'DOCENTE') return <TeacherView data={data} username={user?.username ?? ''} />
  if (roleCode === 'APODERADO') {
    if (getInstitutionType(data.institution) === 'universidad') return <GuardianNotApplicable />
    return <LearnerView data={data} guardian />
  }
  return <LearnerView data={data} userId={user?.id} />
}

function PageHero({ title, subtitle, badge, institution, global = false }: { title: string; subtitle: string; badge: string; institution: InstitutionInfo | null; global?: boolean }) {
  const tipo = getInstitutionType(institution)
  const tipoMeta = tipo ? INSTITUCION_META[tipo] : null
  return <section className={global ? 'welcome-banner is-global' : 'welcome-banner'}>
    <div><span className="eyebrow">{new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span><h1>{title}</h1><p>{subtitle}</p></div>
    <div className="welcome-role">
      <Icon name="shield" size={22}/><span><small>{global ? 'Acceso global' : 'Perfil activo'}</small><strong>{badge}</strong></span>
      {tipoMeta && institution && <span className={`inst-chip tipo-${tipo}`}><Icon name="building" size={15}/>{tipoMeta.label}<em>{institution.acronym || institution.name}</em></span>}
    </div>
  </section>
}

function AdminView({ data }: { data: DashboardData }) {
  const { user } = useAuth()
  const tipo = getInstitutionType(data.institution) ?? 'colegio'
  const [periodId, setPeriodId] = useState(() => data.periods.find((period) => period.is_active)?.id ?? data.periods[0]?.id ?? 0)
  const [programId, setProgramId] = useState(0)
  const [gradeId, setGradeId] = useState(0)
  const programGrades = data.grades.filter((grade) => !programId || grade.program_id === programId)
  const filteredEnrollments = data.enrollments.filter((enrollment) => enrollment.status === 'activo' && (!periodId || enrollment.period_id === periodId) && (!programId || enrollment.program_id === programId) && (!gradeId || enrollment.grade_id === gradeId))
  const enrollmentIds = new Set(filteredEnrollments.map((item) => item.id))
  const distribution = programGrades.filter((grade) => !gradeId || grade.id === gradeId).map((grade) => ({ label: grade.name, value: filteredEnrollments.filter((enrollment) => enrollment.grade_id === grade.id).length }))
  const visibleSalons = data.salons.filter((salon) => (!periodId || salon.period_id === periodId) && (!gradeId || salon.grade_id === gradeId) && (!programId || data.grades.some((grade) => grade.id === salon.grade_id && grade.program_id === programId)))
  const totalCapacity = visibleSalons.reduce((sum, salon) => sum + salon.capacity, 0)
  const occupancy = visibleSalons.reduce((sum, salon) => sum + salon.occupancy, 0)
  const occupancyRate = totalCapacity ? Math.round(occupancy / totalCapacity * 100) : 0
  const visibleSchedules = data.schedules.filter((schedule) => (!programId || schedule.program_id === programId) && (!gradeId || schedule.grade_id === gradeId))
  const visibleAttendance = data.attendance.filter((item) => enrollmentIds.has(item.enrollment_id))
  const visibleNotes = data.notes.filter((item) => enrollmentIds.has(item.enrollment_id))
  const graded = visibleNotes.filter((item) => item.average !== null)
  const passRate = graded.length ? Math.round(graded.filter((item) => item.passed).length / graded.length * 100) : 0
  const visibleModules = MODULES.filter((module) => hasAnyPermission(user, module.permissions))

  return <div className={`dashboard-page theme-${tipo}`}>
    <PageHero title="Resumen de tu institución" subtitle="Indicadores académicos actualizados desde los registros de esta institución." badge="Administrador institucional" institution={data.institution} />
    <section className="dashboard-filters"><div><Icon name="search" size={18}/><span><strong>Explorar información</strong><small>Los indicadores responden a estos filtros</small></span></div><label>Período<select value={periodId} onChange={(event) => setPeriodId(Number(event.target.value))}>{data.periods.map((period) => <option key={period.id} value={period.id}>{period.name}</option>)}</select></label><label>Programa<select value={programId} onChange={(event) => { setProgramId(Number(event.target.value)); setGradeId(0) }}><option value={0}>Todos los programas</option>{data.programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label><label>Grado<select value={gradeId} onChange={(event) => setGradeId(Number(event.target.value))}><option value={0}>Todos los grados</option>{programGrades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}</select></label></section>
    <section className="stats-grid">
      <Metric icon="students" tone="blue" label="Estudiantes matriculados" value={new Set(filteredEnrollments.map((item) => item.student_id)).size} detail="Matrículas activas" />
      <Metric icon="teacher" tone="violet" label="Equipo docente" value={data.teachers.length} detail="Docentes registrados" />
      <Metric icon="book" tone="green" label="Oferta académica" value={data.subjects.length} detail={`${data.grades.length} grados configurados`} />
      <Metric icon="calendar" tone="amber" label="Clases semanales" value={visibleSchedules.length} detail="Horario habitual" />
    </section>
    <section className="analytics-grid">
      <article className="analytics-card analytics-wide"><CardTitle title="Matrículas por grado" subtitle="Distribución de estudiantes en el periodo activo"/><HorizontalBars data={distribution} /></article>
      <article className="analytics-card"><CardTitle title="Ocupación de salones" subtitle="Capacidad utilizada"/><div className="donut-wrap"><div className="donut" style={{ '--progress': `${occupancyRate * 3.6}deg` } as React.CSSProperties}><span><strong>{occupancyRate}%</strong><small>ocupación</small></span></div><div className="donut-legend"><span><i className="legend-primary"/> {occupancy} vacantes ocupadas</span><span><i/> {Math.max(totalCapacity - occupancy, 0)} disponibles</span></div></div></article>
      <article className="analytics-card"><CardTitle title="Carga semanal" subtitle="Clases por día"/><MiniColumns data={DAYS.map((day) => ({ label: day.slice(0, 3), value: visibleSchedules.filter((schedule) => schedule.day_of_week === day).length }))}/></article>
    </section>
    <section className="insight-grid"><article className="analytics-card"><CardTitle title="Asistencia registrada" subtitle="Estados del período y grupo seleccionados"/><StatusBars attendance={visibleAttendance}/></article><article className="analytics-card"><CardTitle title="Rendimiento académico" subtitle="Cursos con promedio registrado"/><div className="insight-number"><strong>{graded.length ? `${passRate}%` : '—'}</strong><span>{graded.length ? `${graded.filter((item) => item.passed).length} de ${graded.length} promedios aprobados` : 'Aún no hay notas para este filtro'}</span></div><div className="insight-track"><i style={{ width: `${passRate}%` }}/></div></article></section>
    <AcademicCalendar schedules={visibleSchedules} attendance={visibleAttendance} subjects={data.subjects} title="Calendario institucional" periodStart={data.periods.find((item) => item.id === periodId)?.start_date} periodEnd={data.periods.find((item) => item.id === periodId)?.end_date} />
    <div className="section-heading"><div><span className="eyebrow">Gestión diaria</span><h2>Módulos del sistema</h2></div><span className="section-hint">Accesos según tus permisos</span></div>
    <ModuleGrid modules={visibleModules}/>
    <ScheduleTable schedules={visibleSchedules.slice(0, 6)} subjects={data.subjects} grades={data.grades}/>
  </div>
}

function SuperAdminView({ data }: { data: DashboardData }) {
  const { user } = useAuth()
  const activeEnrollments = data.enrollments.filter((enrollment) => enrollment.status === 'activo')
  const activePeriod = data.periods.find((period) => period.is_active)
  const allModules = MODULES.filter((module) => hasAnyPermission(user, module.permissions))

  return <div className="dashboard-page theme-superadmin">
    <PageHero title="Consola global de superadministración" subtitle="Control total de la plataforma: todos los módulos disponibles sin restricciones de rol." badge="Superadministrador" institution={data.institution} global />
    <section className="superadmin-strip"><span><Icon name="building" size={18}/><strong>Institución activa</strong>{data.institution?.name ?? '—'}</span><span><Icon name="calendar" size={18}/><strong>Período vigente</strong>{activePeriod?.name ?? '—'}</span><span><Icon name="shield" size={18}/><strong>Alcance</strong>Multiinstitución</span></section>
    <section className="stats-grid">
      <Metric icon="students" tone="blue" label="Estudiantes matriculados" value={new Set(activeEnrollments.map((item) => item.student_id)).size} detail="Matrículas activas" />
      <Metric icon="teacher" tone="violet" label="Equipo docente" value={data.teachers.length} detail="Docentes registrados" />
      <Metric icon="book" tone="green" label="Oferta académica" value={data.subjects.length} detail={`${data.grades.length} grados configurados`} />
      <Metric icon="calendar" tone="amber" label="Períodos configurados" value={data.periods.length} detail="En esta institución" />
    </section>
    <div className="section-heading"><div><span className="eyebrow">Acceso completo</span><h2>Módulos del sistema</h2></div><span className="section-hint">Sin restricciones · Supervisión global</span></div>
    <ModuleGrid modules={allModules}/>
    <ScheduleTable schedules={data.schedules.slice(0, 6)} subjects={data.subjects} grades={data.grades}/>
  </div>
}

function TeacherView({ data, username }: { data: DashboardData; username: string }) {
  const tipo = getInstitutionType(data.institution) ?? 'colegio'
  const teacher = data.teachers.find((item) => item.username === username)
  const schedules = teacher ? data.schedules.filter((item) => item.teacher_id === teacher.id) : []
  const gradeIds = new Set(schedules.map((item) => item.grade_id))
  const salonIds = new Set(schedules.map((item) => item.salon_id).filter(Boolean))
  const students = new Set(data.enrollments.filter((item) => item.salon_id && salonIds.has(item.salon_id)).map((item) => item.student_id)).size
  const graded = data.notes.filter((item) => item.average !== null)
  return <div className={`dashboard-page theme-${tipo}`}>
    <PageHero title={`Hola, ${teacher?.first_name ?? 'docente'}`} subtitle="Organiza tus clases, registra evidencias y sigue el avance de tus estudiantes." badge="Docente" institution={data.institution} />
    <section className="stats-grid teacher-stats"><Metric icon="book" tone="blue" label="Cursos asignados" value={new Set(schedules.map((item) => item.subject_id)).size} detail={teacher?.specialty || 'Área académica'} /><Metric icon="students" tone="violet" label="Estudiantes" value={students} detail="En tus grupos asignados"/><Metric icon="calendar" tone="green" label="Clases semanales" value={schedules.length} detail={`${gradeIds.size} grados atendidos`}/><Metric icon="grades" tone="amber" label="Promedios registrados" value={graded.length} detail="En tus clases"/></section>
    <section className="analytics-grid"><article className="analytics-card analytics-wide"><CardTitle title="Mi semana académica" subtitle="Distribución de sesiones programadas"/><MiniColumns data={DAYS.map((day) => ({ label: day.slice(0, 3), value: schedules.filter((item) => item.day_of_week === day).length }))}/></article><article className="analytics-card teacher-actions"><CardTitle title="Acciones rápidas" subtitle="Herramientas para tu clase"/><Link to="/asistencia"><Icon name="attendance"/>Registrar asistencia<Icon name="arrow"/></Link><Link to="/notas"><Icon name="grades"/>Registrar calificaciones<Icon name="arrow"/></Link><Link to="/horarios"><Icon name="calendar"/>Consultar horario<Icon name="arrow"/></Link></article></section>
    <section className="insight-grid"><article className="analytics-card"><CardTitle title="Asistencia en mis clases" subtitle="Registros disponibles de mis estudiantes"/><StatusBars attendance={data.attendance}/></article><article className="analytics-card"><CardTitle title="Promedios por materia" subtitle="Solo cursos con calificaciones registradas"/><SubjectBars notes={graded} subjects={data.subjects} maxScore={data.scaleMax}/></article></section>
    <AcademicCalendar schedules={schedules} attendance={data.attendance} subjects={data.subjects} title="Calendario de mis clases" periodStart={data.periods.find((item) => item.is_active)?.start_date} periodEnd={data.periods.find((item) => item.is_active)?.end_date} />
    <ScheduleTable schedules={schedules} subjects={data.subjects} grades={data.grades}/>
  </div>
}

function LearnerView({ data, userId, guardian = false }: { data: DashboardData; userId?: number; guardian?: boolean }) {
  const tipo = guardian ? 'colegio' : (getInstitutionType(data.institution) ?? 'colegio')
  const [wardId, setWardId] = useState(data.wards[0]?.id ?? 0)
  useEffect(() => { if (guardian && data.wards.length && !data.wards.some((item) => item.id === wardId)) setWardId(data.wards[0].id) }, [data.wards, guardian, wardId])
  const student = guardian ? data.students.find((item) => item.id === wardId) : data.students.find((item) => item.user_id === userId)
  const activePeriod = data.periods.find((item) => item.is_active)
  const enrollment = data.enrollments.find((item) => item.student_id === student?.id && item.period_id === activePeriod?.id && item.status === 'activo') ?? data.enrollments.find((item) => item.student_id === student?.id && item.status === 'activo')
  const notes = data.notes.filter((item) => item.enrollment_id === enrollment?.id)
  const attendance = data.attendance.filter((item) => item.enrollment_id === enrollment?.id)
  const schedules = data.schedules.filter((item) => item.grade_id === enrollment?.grade_id && (enrollment?.salon_id ? item.salon_id === enrollment.salon_id : item.section_id === enrollment?.section_id))
  const averages = notes.map((item) => item.average).filter((value): value is number => value !== null)
  const average = averages.length ? (averages.reduce((sum, value) => sum + value, 0) / averages.length).toFixed(1) : '—'
  const present = attendance.filter((item) => item.status === 'presente' || item.status === 'justificado').length
  const attendanceRate = attendance.length ? Math.round(present / attendance.length * 100) : 0
  const grade = data.grades.find((item) => item.id === enrollment?.grade_id)
  const role = guardian ? ROLE_META.APODERADO : ROLE_META.ESTUDIANTE
  return <div className={`dashboard-page theme-${themeFor(tipo)}`}>
    <PageHero title={guardian ? 'Seguimiento familiar' : `Hola, ${student?.first_name ?? 'estudiante'}`} subtitle={role.description} badge={role.label} institution={data.institution}/>
    {guardian && data.wards.length > 0 && <section className="dashboard-filters ward-filter"><div><Icon name="students"/><span><strong>Estudiante representado</strong><small>Selecciona para consultar su progreso</small></span></div><label>Representado<select value={wardId || data.wards[0].id} onChange={(event) => setWardId(Number(event.target.value))}>{data.wards.map((ward) => <option key={ward.id} value={ward.id}>{ward.first_name} {ward.last_name}</option>)}</select></label></section>}
    {!student ? <EmptyState title="Perfil académico pendiente" text="La cuenta aún no está vinculada a un estudiante. Solicita ayuda al administrador."/> : <>
      <section className="student-profile-strip"><span className="avatar student-avatar">{student.first_name[0]}{student.last_name[0]}</span><div><small>Estudiante</small><strong>{student.first_name} {student.last_name}</strong><span>{grade?.name ?? 'Grado pendiente'} · {data.periods.find((item) => item.id === enrollment?.period_id)?.name ?? 'Sin periodo'}</span></div><span className="status-chip"><i/> Matrícula {enrollment?.status ?? 'pendiente'}</span></section>
      <section className="stats-grid learner-stats"><Metric icon="grades" tone="blue" label="Promedio general" value={average} detail={notes.length ? `${notes.length} cursos evaluados` : 'Aún sin evaluaciones'}/><Metric icon="attendance" tone="green" label="Asistencia" value={`${attendanceRate}%`} detail={attendance.length ? `${present} de ${attendance.length} registros` : 'Aún sin registros'}/><Metric icon="book" tone="violet" label="Cursos del horario" value={new Set(schedules.map((item) => item.subject_id)).size} detail="Carga académica actual"/><Metric icon="calendar" tone="amber" label="Clases semanales" value={schedules.length} detail="Sesiones programadas"/></section>
      <section className="analytics-grid"><article className="analytics-card analytics-wide"><CardTitle title="Mi horario semanal" subtitle="Clases programadas para mi grupo"/><MiniColumns data={DAYS.map((day) => ({ label: day.slice(0, 3), value: schedules.filter((item) => item.day_of_week === day).length }))}/></article><article className="analytics-card progress-card"><CardTitle title="Progreso académico" subtitle="Estado de evaluaciones"/><div className="progress-ring" style={{ '--progress': `${Math.min((Number(average) || 0) / data.scaleMax, 1) * 360}deg` } as React.CSSProperties}><span><strong>{average}</strong><small>promedio</small></span></div><Link to="/notas">Ver detalle de notas <Icon name="arrow"/></Link></article></section>
      <section className="insight-grid"><article className="analytics-card"><CardTitle title="Mis calificaciones por materia" subtitle="Promedios de la matrícula activa"/><SubjectBars notes={notes} subjects={data.subjects} maxScore={data.scaleMax}/></article><article className="analytics-card"><CardTitle title="Mi asistencia" subtitle="Estados registrados en el período"/><StatusBars attendance={attendance}/></article></section>
      <AcademicCalendar schedules={schedules} attendance={attendance} subjects={data.subjects} title={guardian ? 'Calendario del estudiante' : 'Mi calendario académico'} periodStart={data.periods.find((item) => item.id === enrollment?.period_id)?.start_date} periodEnd={data.periods.find((item) => item.id === enrollment?.period_id)?.end_date} />
      <ScheduleTable schedules={schedules} subjects={data.subjects} grades={data.grades}/>
    </>}
  </div>
}

function GuardianNotApplicable() {
  return <div className="dashboard-page">
    <section className="access-denied"><span><Icon name="users" size={30}/></span><h1>Apoderados no aplican en universidades</h1><p>Las instituciones universitarias manejan únicamente los roles de administrador, docentes y estudiantes. Contacta al administrador si necesitas ayuda.</p></section>
  </div>
}

function Metric({ icon, tone, label, value, detail }: { icon: 'students'|'teacher'|'book'|'calendar'|'grades'|'attendance'; tone: string; label: string; value: ReactNode; detail: string }) { return <article className="stat-card"><span className={`stat-icon tone-${tone}`}><Icon name={icon}/></span><div><small>{label}</small><strong>{value}</strong><span>{detail}</span></div></article> }
function CardTitle({ title, subtitle }: { title: string; subtitle: string }) { return <header className="card-title"><div><h3>{title}</h3><p>{subtitle}</p></div></header> }
function StatusBars({ attendance }: { attendance: Attendance[] }) {
  const statuses = [
    { code: 'presente', label: 'Presente', tone: 'green' },
    { code: 'tardanza', label: 'Tardanza', tone: 'amber' },
    { code: 'ausente', label: 'Ausente', tone: 'red' },
    { code: 'justificado', label: 'Justificada', tone: 'blue' },
  ]
  if (!attendance.length) return <EmptyInline />
  return <div className="status-bars">{statuses.map(({ code, label, tone }) => { const count = attendance.filter((item) => item.status === code || (code === 'tardanza' && item.status === 'tarde')).length; return <div key={code}><span>{label}</span><div className={`status-bar tone-${tone}`}><i style={{ width: `${count / attendance.length * 100}%` }} /></div><strong>{count}</strong></div> })}<small>{attendance.length} registros en total</small></div>
}
function SubjectBars({ notes, subjects, maxScore }: { notes: GradeNote[]; subjects: Subject[]; maxScore: number }) {
  const groups = new Map<number, number[]>()
  notes.forEach((note) => { if (note.average !== null) groups.set(note.subject_id, [...(groups.get(note.subject_id) ?? []), note.average]) })
  if (!groups.size) return <EmptyInline />
  return <div className="subject-bars">{Array.from(groups).map(([subjectId, values]) => { const average = values.reduce((sum, value) => sum + value, 0) / values.length; return <div key={subjectId}><span>{subjects.find((subject) => subject.id === subjectId)?.name ?? 'Materia'}</span><div><i style={{ width: `${Math.min(average / Math.max(maxScore, 1) * 100, 100)}%` }} /></div><strong>{average.toFixed(1)}</strong></div> })}<small>Promedio en escala de 0 a {maxScore}.</small></div>
}
function HorizontalBars({ data }: { data: { label: string; value: number }[] }) { const max = Math.max(...data.map((item) => item.value), 1); return <div className="horizontal-bars">{data.length ? data.map((item) => <div key={item.label}><span>{item.label}</span><div><i style={{ width: `${item.value / max * 100}%` }}/></div><strong>{item.value}</strong></div>) : <EmptyInline/>}</div> }
function MiniColumns({ data }: { data: { label: string; value: number }[] }) { const max = Math.max(...data.map((item) => item.value), 1); return <div className="mini-columns">{data.map((item) => <div key={item.label}><strong>{item.value}</strong><span><i style={{ height: `${item.value ? Math.max(item.value / max * 100, 7) : 0}%` }}/></span><small>{item.label}</small></div>)}</div> }
function ModuleGrid({ modules }: { modules: typeof MODULES }) { return <section className="module-grid">{modules.map((module) => <Link key={module.to} to={module.to} className="module-card"><span className={`module-icon tone-${module.tone}`}><Icon name={module.icon} size={23}/></span><div><h3>{module.title}</h3><p>{module.desc}</p></div><span className="module-arrow"><Icon name="arrow" size={17}/></span></Link>)}</section> }
function ScheduleTable({ schedules, subjects, grades }: { schedules: Schedule[]; subjects: Subject[]; grades: GradeLevel[] }) { return <section className="analytics-card schedule-panel"><CardTitle title="Horario habitual" subtitle="Días, franjas y espacios asignados"/>{schedules.length ? <div className="responsive-table"><table><thead><tr><th>Día</th><th>Hora</th><th>Curso</th><th>Grado</th><th>Docente</th><th>Aula</th></tr></thead><tbody>{schedules.map((schedule) => <tr key={schedule.id}><td><span className="day-pill">{schedule.day_of_week}</span></td><td>{schedule.start_time.slice(0,5)} – {schedule.end_time.slice(0,5)}</td><td><strong>{subjects.find((item) => item.id === schedule.subject_id)?.name ?? 'Curso'}</strong></td><td>{grades.find((item) => item.id === schedule.grade_id)?.name ?? '—'}</td><td>{schedule.teacher_name ?? 'Por asignar'}</td><td>{schedule.classroom ?? '—'}</td></tr>)}</tbody></table></div> : <EmptyInline/>}</section> }
function EmptyInline() { return <div className="empty-inline"><Icon name="sparkles"/><span>Aún no hay información para mostrar.</span></div> }
function EmptyState({ title, text }: { title: string; text: string }) { return <section className="access-denied"><span><Icon name="students" size={30}/></span><h1>{title}</h1><p>{text}</p></section> }
function DashboardSkeleton() { return <div className="dashboard-skeleton"><i/><i/><section><i/><i/><i/><i/></section><div><i/><i/></div></div> }
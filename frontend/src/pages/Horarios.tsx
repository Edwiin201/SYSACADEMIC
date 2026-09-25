import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { hasAdminRole } from '../lib/access'

interface Program { id: number; name: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface Subject { id: number; name: string; code: string | null }
interface Teacher { id: number; code: string; first_name: string; last_name: string }
interface Salon {
  id: number
  period_name: string
  grade_name: string
  section_name: string | null
}
interface Schedule {
  id: number
  program_id: number
  grade_id: number
  section_id: number | null
  subject_id: number
  teacher_user_id: number | null
  teacher_id: number | null
  teacher_name: string | null
  assignment_id: number | null
  salon_id: number | null
  salon_name: string | null
  day_of_week: string
  start_time: string
  end_time: string
  classroom: string | null
}

const DAYS = [
  { value: 'lunes', label: 'Lunes' },
  { value: 'martes', label: 'Martes' },
  { value: 'miercoles', label: 'Miércoles' },
  { value: 'jueves', label: 'Jueves' },
  { value: 'viernes', label: 'Viernes' },
  { value: 'sabado', label: 'Sábado' },
]

export default function Horarios() {
  const { user } = useAuth()
  const isAdmin = hasAdminRole(user)

  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [salons, setSalons] = useState<Salon[]>([])
  const [schedules, setSchedules] = useState<Schedule[]>([])

  const [filters, setFilters] = useState({
    program_id: '',
    grade_id: '',
    section_id: '',
  })
  const [form, setForm] = useState({
    subject_id: '',
    teacher_id: '',
    salon_id: '',
    day_of_week: 'lunes',
    start_time: '07:00',
    end_time: '07:45',
    classroom: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setFilters((f) => ({ ...f, program_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
  }, [])

  useEffect(() => {
    if (!filters.program_id) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: filters.program_id } }).then((res) => {
      setGrades(res.data)
      setFilters((f) => ({ ...f, grade_id: res.data[0] ? String(res.data[0].id) : '', section_id: '' }))
    })
    api.get<Subject[]>('/academic/subjects', { params: { program_id: filters.program_id } }).then((res) => {
      setSubjects(res.data)
      setForm((f) => ({ ...f, subject_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
  }, [filters.program_id])

  useEffect(() => {
    if (!filters.grade_id) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: filters.grade_id } }).then((res) => {
      setSections(res.data)
      setFilters((f) => ({ ...f, section_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
    api.get<Salon[]>('/academic/salons', { params: { grade_id: filters.grade_id } }).then((res) => {
      setSalons(res.data)
    })
  }, [filters.grade_id])

  useEffect(() => {
    api.get<Teacher[]>('/people/docentes').then((res) => setTeachers(res.data))
  }, [])

  useEffect(() => {
    if (!filters.program_id || !filters.grade_id) return
    api
      .get<Schedule[]>('/schedules', {
        params: {
          program_id: filters.program_id,
          grade_id: filters.grade_id,
          section_id: filters.section_id || undefined,
        },
      })
      .then((res) => setSchedules(res.data))
  }, [filters.program_id, filters.grade_id, filters.section_id])

  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? '—'
  const salonLabel = (s: Salon) =>
    [s.period_name, s.grade_name, s.section_name].filter(Boolean).join(' · ')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await api.post('/schedules', {
        program_id: Number(filters.program_id),
        grade_id: Number(filters.grade_id),
        section_id: filters.section_id ? Number(filters.section_id) : null,
        subject_id: Number(form.subject_id),
        teacher_id: form.teacher_id ? Number(form.teacher_id) : null,
        salon_id: form.salon_id ? Number(form.salon_id) : null,
        day_of_week: form.day_of_week,
        start_time: form.start_time,
        end_time: form.end_time,
        classroom: form.classroom || null,
      })
      setMessage('Clase agregada al horario.')
      const res = await api.get<Schedule[]>('/schedules', {
        params: {
          program_id: filters.program_id,
          grade_id: filters.grade_id,
          section_id: filters.section_id || undefined,
        },
      })
      setSchedules(res.data)
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al crear la clase')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta clase del horario?')) return
    await api.delete(`/schedules/${id}`)
    const res = await api.get<Schedule[]>('/schedules', {
      params: {
        program_id: filters.program_id,
        grade_id: filters.grade_id,
        section_id: filters.section_id || undefined,
      },
    })
    setSchedules(res.data)
  }

  const entriesByDay = (day: string) =>
    schedules
      .filter((s) => s.day_of_week === day)
      .sort((a, b) => (a.start_time < b.start_time ? -1 : 1))

  return (
    <div className="module-page">
      <PageHeader
        icon="calendar"
        eyebrow="Planificación académica"
        title="Horarios"
        description="Organiza la jornada semanal por curso, materia, docente y aula."
      />

      <div className="card form-grid">
        <label>
          Programa
          <select
            value={filters.program_id}
            onChange={(e) => setFilters({ ...filters, program_id: e.target.value })}
          >
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label>
          Grado
          <select
            value={filters.grade_id}
            onChange={(e) => setFilters({ ...filters, grade_id: e.target.value })}
          >
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        <label className="full">
          Sección
          <select
            value={filters.section_id}
            onChange={(e) => setFilters({ ...filters, section_id: e.target.value })}
          >
            <option value="">— Sin sección —</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      </div>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva clase</h2>
          <label>
            Materia *
            <select
              value={form.subject_id}
              onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
              required
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Docente (asignación)
            <select
              value={form.teacher_id}
              onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
            >
              <option value="">— Sin docente —</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.first_name} {t.last_name} ({t.code})
                </option>
              ))}
            </select>
          </label>
          <label>
            Salón
            <select
              value={form.salon_id}
              onChange={(e) => setForm({ ...form, salon_id: e.target.value })}
            >
              <option value="">— Sin salón —</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>
                  {salonLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Día *
            <select
              value={form.day_of_week}
              onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}
            >
              {DAYS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label>
            Hora inicio *
            <input
              type="time"
              value={form.start_time}
              onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              required
            />
          </label>
          <label>
            Hora fin *
            <input
              type="time"
              value={form.end_time}
              onChange={(e) => setForm({ ...form, end_time: e.target.value })}
              required
            />
          </label>
          <label>
            Aula
            <input
              placeholder="Ej.: A-101"
              value={form.classroom}
              onChange={(e) => setForm({ ...form, classroom: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          {message && <p className="ok full">{message}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Agregando…' : 'Agregar clase'}
          </button>
        </form>
      )}

      <h3>
        Horario de{' '}
        {grades.find((g) => String(g.id) === filters.grade_id)?.name ?? '…'}
        {filters.section_id
          ? ` — ${sections.find((s) => String(s.id) === filters.section_id)?.name ?? ''}`
          : ''}
      </h3>

      {schedules.length === 0 ? (
        <p className="muted">Aún no hay clases en este horario.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {DAYS.map((d) => (
                <th key={d.value}>{d.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {DAYS.map((d) => (
                <td key={d.value}>
                  {entriesByDay(d.value).map((s) => (
                    <div key={s.id} className="schedule-chip">
                      <strong>{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}</strong>
                      <div>{subjectName(s.subject_id)}</div>
                      {s.teacher_name && <small>Docente: {s.teacher_name}</small>}
                      {s.salon_name && <small>🏫 {s.salon_name}</small>}
                      {s.classroom && <small>📌 {s.classroom}</small>}
                      {isAdmin && (
                        <button
                          className="btn btn-ghost small-btn"
                          onClick={() => remove(s.id)}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

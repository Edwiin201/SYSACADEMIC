import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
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

/** Campos del formulario de clase (idénticos al crear y al editar). */
interface ScheduleForm {
  subject_id: string
  teacher_id: string
  salon_id: string
  day_of_week: string
  start_time: string
  end_time: string
  classroom: string
}

const EMPTY_FORM: ScheduleForm = {
  subject_id: '',
  teacher_id: '',
  salon_id: '',
  day_of_week: 'lunes',
  start_time: '07:00',
  end_time: '07:45',
  classroom: '',
}

type ModalState = { mode: 'create' } | { mode: 'edit'; row: Schedule } | null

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
  const [modal, setModal] = useState<ModalState>(null)
  const [form, setForm] = useState<ScheduleForm>(EMPTY_FORM)
  const [editForm, setEditForm] = useState<ScheduleForm>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Schedule | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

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

  function load() {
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
  }

  useEffect(() => {
    load()
  }, [filters.program_id, filters.grade_id, filters.section_id])

  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? '—'
  const salonLabel = (s: Salon) =>
    [s.period_name, s.grade_name, s.section_name].filter(Boolean).join(' · ')
  const dayLabel = (value: string) => DAYS.find((d) => d.value === value)?.label ?? value
  const teacherLabel = (t: Teacher) => `${t.first_name} ${t.last_name} (${t.code})`
  const clock = (value: string) => value.slice(0, 5)

  const gradeName = grades.find((g) => String(g.id) === filters.grade_id)?.name ?? '…'
  const sectionName = filters.section_id
    ? sections.find((s) => String(s.id) === filters.section_id)?.name ?? ''
    : ''
  const targetLabel = sectionName ? `${gradeName} — ${sectionName}` : gradeName

  const sortedSchedules = [...schedules].sort((a, b) => {
    const byDay = DAYS.findIndex((d) => d.value === a.day_of_week) -
      DAYS.findIndex((d) => d.value === b.day_of_week)
    if (byDay !== 0) return byDay
    return clock(a.start_time) < clock(b.start_time) ? -1 : clock(a.start_time) > clock(b.start_time) ? 1 : 0
  })

  /** Formulario visible: el de edición si el modal está en modo editar. */
  function currentForm(): ScheduleForm {
    return modal?.mode === 'edit' ? editForm : form
  }

  function update(field: keyof ScheduleForm, value: string) {
    if (modal?.mode === 'edit') setEditForm((f) => ({ ...f, [field]: value }))
    else setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm({ ...EMPTY_FORM, subject_id: subjects[0] ? String(subjects[0].id) : '' })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Schedule) {
    setEditForm({
      subject_id: String(row.subject_id),
      teacher_id: row.teacher_id ? String(row.teacher_id) : '',
      salon_id: row.salon_id ? String(row.salon_id) : '',
      day_of_week: DAYS.some((d) => d.value === row.day_of_week) ? row.day_of_week : 'lunes',
      start_time: clock(row.start_time),
      end_time: clock(row.end_time),
      classroom: row.classroom ?? '',
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!modal) return
    const data = currentForm()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const payload = {
        program_id: Number(filters.program_id),
        grade_id: Number(filters.grade_id),
        section_id: filters.section_id ? Number(filters.section_id) : null,
        subject_id: Number(data.subject_id),
        teacher_id: data.teacher_id ? Number(data.teacher_id) : null,
        salon_id: data.salon_id ? Number(data.salon_id) : null,
        day_of_week: data.day_of_week,
        start_time: data.start_time,
        end_time: data.end_time,
        classroom: data.classroom || null,
      }
      if (modal.mode === 'edit') {
        await api.put(`/schedules/${modal.row.id}`, payload)
        setNotice(`Clase de ${subjectName(payload.subject_id)} actualizada.`)
      } else {
        await api.post('/schedules', payload)
        setNotice('Clase agregada al horario.')
      }
      setModal(null)
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al guardar la clase del horario')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/schedules/${pendingDelete.id}`)
      setNotice(
        `Clase de ${subjectName(pendingDelete.subject_id)} el ${dayLabel(pendingDelete.day_of_week)} eliminada.`,
      )
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        ex.response?.data?.detail ??
          'No se pudo eliminar la clase. Verifica que no tenga datos relacionados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  const active = currentForm()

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

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Horario de {targetLabel}</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear horario
          </button>
        )}
      </div>

      {schedules.length === 0 ? (
        <p className="muted">Aún no hay clases en este horario.</p>
      ) : (
        <div className="card panel">
          <table>
            <thead>
              <tr>
                <th>Día</th>
                <th>Hora</th>
                <th>Materia</th>
                <th>Docente</th>
                <th>Salón</th>
                <th>Aula</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {sortedSchedules.map((s) => (
                <tr key={s.id}>
                  <td><strong>{dayLabel(s.day_of_week)}</strong></td>
                  <td>{clock(s.start_time)}–{clock(s.end_time)}</td>
                  <td>{subjectName(s.subject_id)}</td>
                  <td>{s.teacher_name ?? '—'}</td>
                  <td>{s.salon_name ?? '—'}</td>
                  <td>{s.classroom ?? '—'}</td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(s)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => {
                            setDeleteError('')
                            setPendingDelete(s)
                          }}
                          title="Eliminar"
                        >
                          <Icon name="trash" size={14} /> Eliminar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal crear / editar */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'edit' ? 'Editar clase' : 'Nueva clase'}
        description={
          modal?.mode === 'edit'
            ? `${subjectName(modal.row.subject_id)} · ${dayLabel(modal.row.day_of_week)} ${clock(modal.row.start_time)}`
            : `Se agregará al horario de ${targetLabel}.`
        }
        onClose={() => setModal(null)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Materia *
            <select
              value={active.subject_id}
              onChange={(e) => update('subject_id', e.target.value)}
              required
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Docente (asignación)
            <select value={active.teacher_id} onChange={(e) => update('teacher_id', e.target.value)}>
              <option value="">— Sin docente —</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{teacherLabel(t)}</option>
              ))}
            </select>
          </label>
          <label>
            Salón
            <select value={active.salon_id} onChange={(e) => update('salon_id', e.target.value)}>
              <option value="">— Sin salón —</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>{salonLabel(s)}</option>
              ))}
            </select>
          </label>
          <label>
            Día *
            <select value={active.day_of_week} onChange={(e) => update('day_of_week', e.target.value)}>
              {DAYS.map((d) => (
                <option key={d.value} value={d.value}>{d.label}</option>
              ))}
            </select>
          </label>
          <label>
            Hora inicio *
            <input
              type="time"
              value={active.start_time}
              onChange={(e) => update('start_time', e.target.value)}
              required
            />
          </label>
          <label>
            Hora fin *
            <input
              type="time"
              value={active.end_time}
              onChange={(e) => update('end_time', e.target.value)}
              required
            />
          </label>
          <label>
            Aula
            <input
              placeholder="Ej.: A-101"
              value={active.classroom}
              onChange={(e) => update('classroom', e.target.value)}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy
              ? 'Guardando…'
              : modal?.mode === 'edit'
                ? 'Guardar cambios'
                : 'Agregar clase'}
          </button>
        </form>
      </Modal>

      {/* Confirmación de borrado */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar clase"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar la clase de <strong>{subjectName(pendingDelete.subject_id)}</strong>{' '}
              ({dayLabel(pendingDelete.day_of_week)}, {clock(pendingDelete.start_time)}–
              {clock(pendingDelete.end_time)})? No se eliminará si tiene asistencia registrada o
              clases vinculadas.
            </>
          ) : null
        }
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          setPendingDelete(null)
          setDeleteError('')
        }}
        onConfirm={confirmDelete}
      />
    </div>
  )
}

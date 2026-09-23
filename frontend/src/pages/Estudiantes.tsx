import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

interface Student {
  id: number
  institution_id: number
  user_id: number | null
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  birth_date: string | null
  gender: string | null
  address: string | null
  phone: string | null
  email: string | null
  representative_name: string | null
  representative_phone: string | null
  representative_email: string | null
  is_active: boolean
}

interface Enrollment {
  id: number
  student_id: number
  period_id: number
  program_id: number
  grade_id: number
  section_id: number | null
  status: string
}

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string; kind: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }

type Tab = 'estudiantes' | 'matriculas'

const ESTADOS = ['activo', 'retirado', 'egresado', 'suspendido']
const TIPO_DOC = ['dni', 'carnet', 'pasaporte', 'otros']

export default function Estudiantes() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [tab, setTab] = useState<Tab>('estudiantes')

  return (
    <div>
      <h1>👩‍🎓 Estudiantes y Matrícula</h1>
      <p className="muted">
        Registra a los estudiantes y matrícalos en el período académico
        correspondiente.
      </p>

      <div className="tabs">
        <button className={tab === 'estudiantes' ? 'active' : ''} onClick={() => setTab('estudiantes')}>
          📋 Estudiantes
        </button>
        <button className={tab === 'matriculas' ? 'active' : ''} onClick={() => setTab('matriculas')}>
          🎫 Matrículas
        </button>
      </div>

      {tab === 'estudiantes' && <EstudiantesTab isAdmin={isAdmin} />}
      {tab === 'matriculas' && <MatriculasTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Estudiantes ────────────────────────────────────────────────── */
function EstudiantesTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Student[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    document_type: 'dni',
    document_number: '',
    birth_date: '',
    gender: 'masculino',
    address: '',
    phone: '',
    email: '',
    representative_name: '',
    representative_phone: '',
    representative_email: '',
    create_account: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function load(searchTerm = search) {
    api
      .get<Student[]>('/students', { params: searchTerm ? { search: searchTerm } : {} })
      .then((res) => setItems(res.data))
  }

  useEffect(() => {
    load('')
  }, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/students', {
        ...form,
        birth_date: form.birth_date || null,
        email: form.email || null,
        gender: form.gender || null,
        address: form.address || null,
        phone: form.phone || null,
        representative_name: form.representative_name || null,
        representative_phone: form.representative_phone || null,
        representative_email: form.representative_email || null,
      })
      setSuccess(`Estudiante ${form.first_name} ${form.last_name} registrado correctamente.`)
      setForm({
        first_name: '', last_name: '', document_type: 'dni', document_number: '',
        birth_date: '', gender: 'masculino', address: '', phone: '', email: '',
        representative_name: '', representative_phone: '', representative_email: '',
        create_account: true,
      })
      load('')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar el estudiante')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este estudiante?')) return
    await api.delete(`/students/${id}`)
    load('')
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo estudiante</h2>
          <label>
            Nombres *
            <input value={form.first_name} onChange={(e) => update('first_name', e.target.value)} required />
          </label>
          <label>
            Apellidos *
            <input value={form.last_name} onChange={(e) => update('last_name', e.target.value)} required />
          </label>
          <label>
            Tipo de documento
            <select value={form.document_type} onChange={(e) => update('document_type', e.target.value)}>
              {TIPO_DOC.map((d) => (
                <option key={d} value={d}>{d.toUpperCase()}</option>
              ))}
            </select>
          </label>
          <label>
            N° de documento *
            <input value={form.document_number} onChange={(e) => update('document_number', e.target.value)} required />
          </label>
          <label>
            Fecha de nacimiento
            <input type="date" value={form.birth_date} onChange={(e) => update('birth_date', e.target.value)} />
          </label>
          <label>
            Género
            <select value={form.gender} onChange={(e) => update('gender', e.target.value)}>
              <option value="masculino">Masculino</option>
              <option value="femenino">Femenino</option>
              <option value="otros">Otro</option>
            </select>
          </label>
          <label>
            Teléfono
            <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
          </label>
          <label>
            Correo
            <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
          </label>
          <label className="full">
            Dirección
            <input value={form.address} onChange={(e) => update('address', e.target.value)} />
          </label>

          <h3 className="full">Representante (colegio)</h3>
          <label className="full">
            Nombre del representante
            <input value={form.representative_name} onChange={(e) => update('representative_name', e.target.value)} />
          </label>
          <label>
            Teléfono del representante
            <input value={form.representative_phone} onChange={(e) => update('representative_phone', e.target.value)} />
          </label>
          <label>
            Correo del representante
            <input type="email" value={form.representative_email} onChange={(e) => update('representative_email', e.target.value)} />
          </label>

          <label className="check full">
            <input
              type="checkbox"
              checked={form.create_account}
              onChange={(e) => update('create_account', e.target.checked)}
            />
            Crear cuenta de usuario automáticamente (usuario: documento, clave: 123456)
          </label>

          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : 'Registrar estudiante'}
          </button>
        </form>
      )}

      <div className="row space-between">
        <h3>Estudiantes registrados</h3>
        <input
          className="search-input"
          placeholder="Buscar por nombre o documento…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            load(e.target.value)
          }}
        />
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay estudiantes registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Documento</th>
              <th>Teléfono</th>
              <th>Correo</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.last_name}, {s.first_name}</strong>
                  {s.is_active ? null : <span className="badge badge-warn"> Inactivo</span>}
                </td>
                <td>{s.document_type.toUpperCase()}: {s.document_number}</td>
                <td>{s.phone ?? '—'}</td>
                <td>{s.email ?? '—'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(s.id)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Matrículas ─────────────────────────────────────────────────── */
function MatriculasTab({ isAdmin }: { isAdmin: boolean }) {
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])

  const [form, setForm] = useState({
    student_id: '',
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    status: 'activo',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      if (active) setForm((f) => ({ ...f, period_id: String(active.id) }))
    })
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data[0]) setForm((f) => ({ ...f, program_id: String(res.data[0].id) }))
    })
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
  }, [])

  useEffect(() => {
    if (!form.program_id) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: form.program_id } }).then((res) => {
      setGrades(res.data)
      if (res.data[0]) {
        setForm((f) => ({ ...f, grade_id: String(res.data[0].id), section_id: '' }))
        setSections([])
      } else {
        setForm((f) => ({ ...f, grade_id: '', section_id: '' }))
      }
    })
  }, [form.program_id])

  useEffect(() => {
    if (!form.grade_id) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: form.grade_id } }).then((res) => {
      setSections(res.data)
      setForm((f) => ({
        ...f,
        section_id: res.data[0] ? String(res.data[0].id) : '',
      }))
    })
  }, [form.grade_id])

  function loadEnrollments() {
    api.get<Enrollment[]>('/students/enrollments/list').then((res) => setEnrollments(res.data))
  }
  useEffect(loadEnrollments, [])

  const studentName = (id: number) => {
    const s = students.find((x) => x.id === id)
    return s ? `${s.last_name}, ${s.first_name}` : `#${id}`
  }
  const resourceName = (list: { id: number; name: string }[], id: number | null) =>
    list.find((x) => x.id === id)?.name ?? '—'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/students/enrollments', {
        student_id: Number(form.student_id),
        period_id: Number(form.period_id),
        program_id: Number(form.program_id),
        grade_id: Number(form.grade_id),
        section_id: form.section_id ? Number(form.section_id) : null,
        status: form.status,
      })
      setSuccess('Matrícula creada correctamente.')
      loadEnrollments()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear la matrícula')
    } finally {
      setBusy(false)
    }
  }

  async function removeEnrollment(id: number) {
    if (!confirm('¿Eliminar esta matrícula?')) return
    await api.delete(`/students/enrollments/${id}`)
    loadEnrollments()
  }

  async function changeStatus(id: number, status: string) {
    const e = enrollments.find((x) => x.id === id)
    if (!e) return
    await api.put(`/students/enrollments/${id}`, { ...e, status })
    loadEnrollments()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva matrícula</h2>
          <label>
            Estudiante *
            <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.last_name}, {s.first_name} — {s.document_number}
                </option>
              ))}
            </select>
          </label>
          <label>
            Período * 
            <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })} required>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.is_active ? ' (activo)' : ''}</option>
              ))}
            </select>
          </label>
          <label>
            Programa *
            <select value={form.program_id} onChange={(e) => setForm({ ...form, program_id: e.target.value })} required>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Grado *
            <select value={form.grade_id} onChange={(e) => setForm({ ...form, grade_id: e.target.value })} required>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <label>
            Sección
            <select value={form.section_id} onChange={(e) => setForm({ ...form, section_id: e.target.value })}>
              <option value="">— Sin sección —</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Estado
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {ESTADOS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Matriculando…' : 'Registrar matrícula'}
          </button>
        </form>
      )}

      <h3>Matrículas registradas</h3>
      {enrollments.length === 0 ? (
        <p className="muted">Aún no hay matrículas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Período</th>
              <th>Programa</th>
              <th>Grado</th>
              <th>Sección</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {enrollments.map((e) => (
              <tr key={e.id}>
                <td>{studentName(e.student_id)}</td>
                <td>{resourceName(periods, e.period_id)}</td>
                <td>{resourceName(programs, e.program_id)}</td>
                <td>{resourceName(grades, e.grade_id)}</td>
                <td>{resourceName(sections, e.section_id)}</td>
                <td>
                  {isAdmin ? (
                    <select value={e.status} onChange={(ev) => changeStatus(e.id, ev.target.value)}>
                      {ESTADOS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    e.status
                  )}
                </td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => removeEnrollment(e.id)}>
                      Eliminar
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
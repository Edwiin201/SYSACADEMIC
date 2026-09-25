import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { hasAnyPermission } from '../lib/access'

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
  salon_id: number | null
  status: string
}

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string; kind: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface SalonOpt {
  id: number
  period_name: string
  grade_name: string
  section_name: string | null
  classroom_name: string | null
  shift: string | null
  capacity: number
  occupancy: number
}
interface EnrollmentCourseView {
  id: number
  subject_id: number
  subject_name: string
  credits: number
  is_required: boolean
}
interface EnrollmentDetail extends Enrollment {
  courses: EnrollmentCourseView[]
}
interface EnrollResponse {
  created: boolean
  message: string
  enrollment: EnrollmentDetail | null
  waitlist: { id: number; salon_id: number; student_id: number; position: number; status: string } | null
}
interface WaitlistEntry {
  id: number
  salon_id: number
  salon_name: string
  student_id: number
  student_name: string
  position: number
  status: string
  requested_at: string
}

type Tab = 'estudiantes' | 'matriculas' | 'apoderados' | 'espera' | 'egresos'

const ESTADOS = ['activo', 'retirado', 'egresado', 'suspendido']
const TIPO_DOC = ['dni', 'carnet', 'pasaporte', 'otros']

const TIPOS_EGRESO = [
  { value: 'EGRESO', label: 'Egreso' },
  { value: 'TRASLADO', label: 'Traslado' },
  { value: 'RETIRO', label: 'Retiro' },
]

interface Graduation {
  id: number
  enrollment_id: number
  estudiante: string | null
  period_id: number | null
  tipo: string
  fecha: string
  promedio_final: number | null
  creditos_aprobados: number
  motivo: string | null
  creado_en?: string
  creditos_totales?: number
  detalle_cursos?: Array<{
    subject_id: number
    subject_name?: string
    promedio: number | null
    creditos: number
    aprobado: boolean
  }>
  matricula_marcada_egresada?: boolean
}

export default function Estudiantes() {
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['estudiantes:gestionar', 'matriculas:gestionar', 'apoderados:gestionar'])
  const [tab, setTab] = useState<Tab>('estudiantes')

  return (
    <div className="module-page">
      <PageHeader
        icon="students"
        eyebrow="Comunidad educativa"
        title="Estudiantes y matrícula"
        description="Gestiona expedientes, matrículas, apoderados y el seguimiento de egresos."
      />

      <div className="tabs">
        <button className={tab === 'estudiantes' ? 'active' : ''} onClick={() => setTab('estudiantes')}>
          Estudiantes
        </button>
        <button className={tab === 'matriculas' ? 'active' : ''} onClick={() => setTab('matriculas')}>
          Matrículas
        </button>
        <button className={tab === 'apoderados' ? 'active' : ''} onClick={() => setTab('apoderados')}>
          Apoderados
        </button>
        <button className={tab === 'espera' ? 'active' : ''} onClick={() => setTab('espera')}>
          Lista de espera
        </button>
        <button className={tab === 'egresos' ? 'active' : ''} onClick={() => setTab('egresos')}>
          Expedientes de egreso
        </button>
      </div>

      {tab === 'estudiantes' && <EstudiantesTab isAdmin={isAdmin} />}
      {tab === 'matriculas' && <MatriculasTab isAdmin={isAdmin} />}
      {tab === 'apoderados' && <ApoderadosTab isAdmin={isAdmin} />}
      {tab === 'espera' && <WaitlistTab isAdmin={isAdmin} />}
      {tab === 'egresos' && <EgresoTab isAdmin={isAdmin} />}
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
  const [salons, setSalons] = useState<SalonOpt[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])

  const [form, setForm] = useState({
    student_id: '',
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    salon_id: '',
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
        setForm((f) => ({ ...f, grade_id: String(res.data[0].id), section_id: '', salon_id: '' }))
        setSections([])
        setSalons([])
      } else {
        setForm((f) => ({ ...f, grade_id: '', section_id: '', salon_id: '' }))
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
        salon_id: '',
      }))
    })
  }, [form.grade_id])

  useEffect(() => {
    if (!form.period_id || !form.grade_id) {
      setSalons([])
      return
    }
    const params: Record<string, string> = {
      period_id: form.period_id,
      grade_id: form.grade_id,
    }
    if (form.section_id) params.section_id = form.section_id
    api.get<SalonOpt[]>('/academic/salons', { params }).then((res) => {
      setSalons(res.data)
      setForm((f) =>
        f.salon_id && res.data.some((s) => s.id === Number(f.salon_id))
          ? f
          : { ...f, salon_id: '' }
      )
    })
  }, [form.period_id, form.grade_id, form.section_id])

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

  const [lastEnrollment, setLastEnrollment] = useState<EnrollmentDetail | null>(null)
  const [notice, setNotice] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    setNotice('')
    try {
      const res = await api.post<EnrollResponse>('/students/enrollments', {
        student_id: Number(form.student_id),
        period_id: Number(form.period_id),
        program_id: Number(form.program_id),
        grade_id: Number(form.grade_id),
        section_id: form.section_id ? Number(form.section_id) : null,
        salon_id: form.salon_id ? Number(form.salon_id) : null,
        status: form.status,
      })
      if (res.data.created && res.data.enrollment) {
        setLastEnrollment(res.data.enrollment)
        const n = res.data.enrollment.courses?.length ?? 0
        setSuccess(
          n > 0
            ? `Matrícula creada con ${n} curso${n === 1 ? '' : 's'} del plan de estudios.`
            : 'Matrícula creada correctamente.'
        )
      } else if (res.data.created) {
        setLastEnrollment(null)
        setSuccess('Matrícula creada correctamente.')
      } else {
        setLastEnrollment(null)
        setNotice(res.data.message)
      }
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
            Salón (opcional)
            <select value={form.salon_id} onChange={(e) => setForm({ ...form, salon_id: e.target.value })}>
              <option value="">— Sin salón —</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.period_name} · {s.grade_name}
                  {s.section_name ? ` · ${s.section_name}` : ''} ({s.occupancy}/{s.capacity} cupos)
                </option>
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
          {notice && <p className="warn full">{notice}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Matriculando…' : 'Registrar matrícula'}
          </button>
        </form>
      )}

      {lastEnrollment && lastEnrollment.courses.length > 0 && (
        <div className="card">
          <h4>Cursos inscritos ({lastEnrollment.courses.length})</h4>
          <table>
            <thead>
              <tr>
                <th>Curso</th>
                <th>Créditos</th>
                <th>Tipo</th>
              </tr>
            </thead>
            <tbody>
              {lastEnrollment.courses.map((c) => (
                <tr key={c.id}>
                  <td>{c.subject_name}</td>
                  <td>{c.credits}</td>
                  <td>{c.is_required ? 'Obligatorio' : 'Electivo'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
              <th>Salón</th>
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
                  {(() => {
                    const s = salons.find((x) => x.id === e.salon_id)
                    return s
                      ? `${s.grade_name}${s.section_name ? ` · ${s.section_name}` : ''}`
                      : e.salon_id
                        ? `#${e.salon_id}`
                        : '—'
                  })()}
                </td>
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

/* ── Apoderados ─────────────────────────────────────────────────── */
interface Apoderado {
  id: number
  occupation: string | null
  is_active: boolean
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string | null
  email: string | null
  username: string | null
}

interface Vinculo {
  id: number
  relationship: string
  is_primary_contact: boolean
  authorized_pickup: boolean
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string | null
  email: string | null
  username: string | null
}

function ApoderadosTab({ isAdmin }: { isAdmin: boolean }) {
  const [students, setStudents] = useState<Student[]>([])
  const [guardians, setGuardians] = useState<Apoderado[]>([])
  const [links, setLinks] = useState<Vinculo[]>([])
  const [studentId, setStudentId] = useState('')

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    document_type: 'dni',
    document_number: '',
    phone: '',
    email: '',
    occupation: '',
    create_account: true,
    link_to_student: true,
  })
  const [linkForm, setLinkForm] = useState({
    guardian_id: '',
    relationship: 'representante',
    is_primary_contact: true,
    authorized_pickup: false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function loadLinks(id = studentId) {
    if (!id) {
      setLinks([])
      return
    }
    api.get<Vinculo[]>(`/people/students/${id}/guardians`).then((res) => setLinks(res.data))
  }

  useEffect(() => {
    api.get<Student[]>('/students').then((res) => {
      setStudents(res.data)
      if (res.data[0]) setStudentId(String(res.data[0].id))
    })
    api.get<Apoderado[]>('/people/guardians').then((res) => setGuardians(res.data))
  }, [])

  useEffect(() => {
    loadLinks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleNew(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/people/guardians', {
        ...form,
        email: form.email || null,
        phone: form.phone || null,
        occupation: form.occupation || null,
        student_id: form.link_to_student && studentId ? Number(studentId) : null,
      })
      setSuccess(`Apoderado ${form.first_name} ${form.last_name} registrado.`)
      setForm({
        first_name: '', last_name: '', document_type: 'dni', document_number: '',
        phone: '', email: '', occupation: '', create_account: true, link_to_student: true,
      })
      const res = await api.get<Apoderado[]>('/people/guardians')
      setGuardians(res.data)
      loadLinks()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar el apoderado')
    } finally {
      setBusy(false)
    }
  }

  async function handleLink(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post(`/people/students/${studentId}/guardians`, {
        guardian_id: Number(linkForm.guardian_id),
        relationship: linkForm.relationship,
        is_primary_contact: linkForm.is_primary_contact,
        authorized_pickup: linkForm.authorized_pickup,
      })
      setSuccess('Apoderado vinculado al estudiante.')
      loadLinks()
      setLinkForm({ guardian_id: '', relationship: 'representante', is_primary_contact: true, authorized_pickup: false })
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al vincular el apoderado')
    } finally {
      setBusy(false)
    }
  }

  async function unlink(guardianId: number) {
    if (!confirm('¿Desvincular este apoderado del estudiante?')) return
    await api.delete(`/people/students/${studentId}/guardians/${guardianId}`)
    loadLinks()
  }

  return (
    <div className="panel">
      <div className="row space-between">
        <h3>Apoderados del estudiante</h3>
        <label>
          Estudiante
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">Seleccionar…</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
            ))}
          </select>
        </label>
      </div>

      {links.length === 0 ? (
        <p className="muted">Este estudiante aún no tiene apoderados vinculados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Apoderado</th>
              <th>Parentesco</th>
              <th>Contacto principal</th>
              <th>Autorizado a recoger</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.id}>
                <td>
                  <strong>{l.last_name}, {l.first_name}</strong>
                  <div className="muted">{l.username ? `cuenta: ${l.username}` : 'sin cuenta'}</div>
                </td>
                <td>{l.relationship}</td>
                <td>{l.is_primary_contact ? <span className="badge">Sí</span> : '—'}</td>
                <td>{l.authorized_pickup ? <span className="badge">Sí</span> : '—'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => unlink(l.id)}>Desvincular</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isAdmin && (
        <>
          <form onSubmit={handleLink} className="form-grid card">
            <h2 className="full">Vincular apoderado existente</h2>
            <label className="full">
              Apoderado *
              <select
                value={linkForm.guardian_id}
                onChange={(e) => setLinkForm({ ...linkForm, guardian_id: e.target.value })}
                required
              >
                <option value="">Seleccionar…</option>
                {guardians
                  .filter((g) => !links.some((l) => l.id === g.id))
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.last_name}, {g.first_name} — {g.document_number}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Parentesco
              <input
                value={linkForm.relationship}
                onChange={(e) => setLinkForm({ ...linkForm, relationship: e.target.value })}
              />
            </label>
            <label className="check full">
              <input
                type="checkbox"
                checked={linkForm.is_primary_contact}
                onChange={(e) => setLinkForm({ ...linkForm, is_primary_contact: e.target.checked })}
              />
              Contacto principal
            </label>
            <label className="check full">
              <input
                type="checkbox"
                checked={linkForm.authorized_pickup}
                onChange={(e) => setLinkForm({ ...linkForm, authorized_pickup: e.target.checked })}
              />
              Autorizado a recoger al estudiante
            </label>
            <button className="btn btn-primary full" disabled={busy}>Vincular apoderado</button>
          </form>

          <form onSubmit={handleNew} className="form-grid card">
            <h2 className="full">Nuevo apoderado</h2>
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
              Teléfono
              <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
            </label>
            <label>
              Correo
              <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
            </label>
            <label className="full">
              Ocupación
              <input value={form.occupation} onChange={(e) => update('occupation', e.target.value)} />
            </label>
            <label className="check full">
              <input
                type="checkbox"
                checked={form.link_to_student}
                onChange={(e) => update('link_to_student', e.target.checked)}
              />
              Vincular al estudiante seleccionado
            </label>
            <label className="check full">
              <input
                type="checkbox"
                checked={form.create_account}
                onChange={(e) => update('create_account', e.target.checked)}
              />
              Crear cuenta de usuario (usuario: documento, clave: 123456)
            </label>
            {error && <p className="error full">{error}</p>}
            {success && <p className="ok full">{success}</p>}
            <button className="btn btn-primary full" disabled={busy}>
              {busy ? 'Guardando…' : 'Registrar apoderado'}
            </button>
          </form>
        </>
      )}

      <div className="row space-between">
        <h3>Apoderados registrados</h3>
        <span className="muted">{guardians.length} registros</span>
      </div>
      {guardians.length === 0 ? (
        <p className="muted">Aún no hay apoderados registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Apoderado</th>
              <th>Documento</th>
              <th>Ocupación</th>
              <th>Contacto</th>
              <th>Cuenta</th>
            </tr>
          </thead>
          <tbody>
            {guardians.map((g) => (
              <tr key={g.id}>
                <td><strong>{g.last_name}, {g.first_name}</strong></td>
                <td>{g.document_type.toUpperCase()}: {g.document_number}</td>
                <td>{g.occupation ?? '—'}</td>
                <td>{g.email ?? g.phone ?? '—'}</td>
                <td>{g.username ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>
  )
}

/* ── Lista de espera (Fase D) ───────────────────────────────────── */
function WaitlistTab({ isAdmin }: { isAdmin: boolean }) {
  const [salons, setSalons] = useState<SalonOpt[]>([])
  const [salonId, setSalonId] = useState('')
  const [items, setItems] = useState<WaitlistEntry[]>([])

  useEffect(() => {
    api.get<SalonOpt[]>('/academic/salons').then((res) => {
      setSalons(res.data)
      if (res.data[0] && !salonId) setSalonId(String(res.data[0].id))
    })
  }, [])

  function load(sid: string) {
    api
      .get<WaitlistEntry[]>('/students/waitlist', {
        params: sid ? { salon_id: sid } : {},
      })
      .then((res) => setItems(res.data))
  }

  useEffect(() => {
    load(salonId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salonId])

  async function withdraw(id: number) {
    if (!confirm('¿Retirar al estudiante de la lista de espera?')) return
    await api.delete(`/students/waitlist/${id}`)
    load(salonId)
  }

  const statusLabel = (s: string) =>
    s === 'esperando' ? 'Esperando cupo' : s === 'admitido' ? 'Admitido' : 'Retirado'

  return (
    <div className="panel">
      <p className="muted">
        Cuando un salón está lleno, la matrícula se registra aquí con su posición en
        la cola. Al liberarse un cupo (matrícula retirada o finalizada), el primer
        estudiante de la lista puede ser admitido.
      </p>
      <label className="select-filter">
        Salón
        <select value={salonId} onChange={(e) => setSalonId(e.target.value)}>
          <option value="">— Todos los salones —</option>
          {salons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.period_name} · {s.grade_name}
              {s.section_name ? ` · ${s.section_name}` : ''} ({s.occupancy}/{s.capacity})
            </option>
          ))}
        </select>
      </label>

      <h3>Lista de espera</h3>
      {items.length === 0 ? (
        <p className="muted">No hay estudiantes en lista de espera para la selección.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Posición</th>
              <th>Estudiante</th>
              <th>Salón</th>
              <th>Estado</th>
              <th>Solicitado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((w) => (
              <tr key={w.id}>
                <td><strong>#{w.position}</strong></td>
                <td>{w.student_name}</td>
                <td>{w.salon_name}</td>
                <td>{statusLabel(w.status)}</td>
                <td>{new Date(w.requested_at).toLocaleString()}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => withdraw(w.id)}>
                      Retirar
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

/* ── Expedientes de egreso (Fase H) ─────────────────────────────── */
function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function EgresoTab({ isAdmin }: { isAdmin: boolean }) {
  const [graduations, setGraduations] = useState<Graduation[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([])
  const [form, setForm] = useState({
    student_id: '',
    period_id: '',
    tipo: 'EGRESO',
    fecha: todayISO(),
    motivo: '',
  })
  const [result, setResult] = useState<Graduation | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function load() {
    api.get<Graduation[]>('/graduations').then((res) => setGraduations(res.data))
  }
  useEffect(() => {
    load()
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
    api
      .get<Array<{ id: number; name: string }>>('/academic/subjects')
      .then((res) => setSubjects(res.data))
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      setForm((f) => ({ ...f, period_id: active ? String(active.id) : '' }))
    })
  }, [])

  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? `Curso #${id}`
  const periodName = (id: number | null) => periods.find((p) => p.id === id)?.name ?? '—'

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage(''); setResult(null)
    try {
      const enrs = await api.get<Enrollment[]>('/students/enrollments/list', {
        params: { student_id: Number(form.student_id) },
      })
      const enr = enrs.data.find((en) => en.period_id === Number(form.period_id))
      if (!enr) {
        setError('El estudiante no tiene matrícula en el período seleccionado')
        return
      }
      const out = await api.post('/graduations', {
        enrollment_id: enr.id,
        tipo: form.tipo,
        fecha: form.fecha || todayISO(),
        motivo: form.motivo || null,
      })
      setResult(out.data)
      setMessage('Expediente registrado y promedio calculado.')
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al registrar el egreso')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Registrar expediente de egreso</h2>
          <label>
            Estudiante *
            <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
              ))}
            </select>
          </label>
          <label>
            Período *
            <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })}>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo *
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_EGRESO.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>
          <label>
            Fecha *
            <input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} required />
          </label>
          <label className="full">
            Motivo
            <input value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
          </label>
          {error && <p className="error full">{error}</p>}
          {message && <p className="ok full">{message}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Calculando…' : 'Calcular y registrar egreso'}
          </button>
        </form>
      )}

      {result && (
        <div className="card">
          <h3 className="full">📄 Informe de egreso — {result.estudiante}</h3>
          <p className="muted full">Período {periodName(result.period_id)} · {result.fecha} · {result.tipo}</p>
          <div className="row full">
            <div className="stat">
              <strong>{result.promedio_final ?? '—'}</strong>
              <span>Promedio ponderado</span>
            </div>
            <div className="stat">
              <strong>{result.creditos_aprobados}</strong>
              <span>Créditos aprobados</span>
            </div>
            <div className="stat">
              <strong>{result.creditos_totales ?? '—'}</strong>
              <span>Créditos del plan</span>
            </div>
            <div className="stat">
              <strong>{result.matricula_marcada_egresada ? 'Sí' : 'No'}</strong>
              <span>Matrícula marcada egresada</span>
            </div>
          </div>
          {result.detalle_cursos && result.detalle_cursos.length > 0 ? (
            <table className="full">
              <thead>
                <tr>
                  <th>Curso</th>
                  <th>Promedio</th>
                  <th>Créditos</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.detalle_cursos.map((d) => (
                  <tr key={d.subject_id}>
                    <td>{subjectName(d.subject_id)}</td>
                    <td>{d.promedio ?? '—'}</td>
                    <td>{d.creditos}</td>
                    <td>{d.aprobado ? <span className="badge">Aprobado</span> : 'No aprobado'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted full">El estudiante no tiene cursos inscritos o notas registradas.</p>
          )}
        </div>
      )}

      <h3>Expedientes registrados</h3>
      {graduations.length === 0 ? (
        <p className="muted">Aún no hay expedientes de egreso.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Período</th>
              <th>Tipo</th>
              <th>Fecha</th>
              <th>Promedio</th>
              <th>Créditos aprob.</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {graduations.map((g) => (
              <tr key={g.id}>
                <td>{g.estudiante ?? `#${g.enrollment_id}`}</td>
                <td>{periodName(g.period_id)}</td>
                <td>{g.tipo}</td>
                <td>{g.fecha}</td>
                <td><strong>{g.promedio_final ?? '—'}</strong></td>
                <td>{g.creditos_aprobados}</td>
                <td>{g.motivo ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { hasAnyPermission } from '../lib/access'

interface Institution {
  id: number
  name: string
  type: string
}

interface Program {
  id: number
  institution_id: number
  name: string
  kind: string
  code: string | null
  is_active: boolean
}

interface Period {
  id: number
  name: string
  is_active: boolean
}

interface Grade {
  id: number
  program_id: number
  name: string
  order_index: number
  is_active: boolean
}

interface Section {
  id: number
  grade_id: number
  name: string
  is_active: boolean
}

interface Subject {
  id: number
  institution_id: number
  name: string
  code: string | null
  program_id: number | null
  grade_id: number | null
  credits: number
  weekly_hours: number
  is_active: boolean
}

interface PlanCourse {
  id: number
  subject_id: number
  subject_name: string
  credits: number
  is_required: boolean
  order_index: number
}

interface Plan {
  id: number
  program_id: number
  name: string
  description: string | null
  total_credits: number
  is_active: boolean
  courses: PlanCourse[]
}

interface Classroom {
  id: number
  name: string
  capacity: number
  notes: string | null
  is_active: boolean
}

interface Salon {
  id: number
  period_id: number
  period_name: string
  program_id: number | null
  program_name: string
  grade_id: number
  grade_name: string
  section_id: number | null
  section_name: string | null
  classroom_id: number | null
  classroom_name: string | null
  shift: string | null
  capacity: number
  occupancy: number
  is_active: boolean
}

type Tab =
  | 'programas'
  | 'grados'
  | 'secciones'
  | 'materias'
  | 'planes'
  | 'salones'
  | 'aulas'

function useInstitution() {
  const [institution, setInstitution] = useState<Institution | null>(null)
  useEffect(() => {
    api
      .get<Institution>('/institutions/current')
      .then((res) => setInstitution(res.data))
      .catch(() => setInstitution(null))
  }, [])
  return institution
}

export default function Academico() {
  const institution = useInstitution()
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar'])
  const [tab, setTab] = useState<Tab>('programas')

  const esUniversidad = institution?.type === 'universidad'

  const tabLabels: Record<Tab, string> = {
    programas: esUniversidad ? 'Carreras' : 'Niveles',
    grados: esUniversidad ? 'Semestres / Ciclos' : 'Grados',
    secciones: 'Secciones',
    materias: 'Materias',
    planes: 'Planes de estudio',
    salones: 'Salones',
    aulas: 'Aulas',
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="book"
        eyebrow="Administración académica"
        title="Estructura académica"
        description={esUniversidad
          ? 'Organiza las carreras, sus ciclos y las materias con créditos.'
          : 'Organiza los niveles, grados, secciones y las materias del colegio.'}
      />

      <div className="tabs">
        {(Object.keys(tabLabels) as Tab[]).map((t) => (
          <button
            key={t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {tabLabels[t]}
          </button>
        ))}
      </div>

      {tab === 'programas' && <ProgramasTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'grados' && <GradosTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'secciones' && <SeccionesTab isAdmin={isAdmin} />}
      {tab === 'materias' && <MateriasTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'planes' && <PlanesTab isAdmin={isAdmin} />}
      {tab === 'salones' && <SalonesTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'aulas' && <AulasTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Programas (carreras o niveles) ─────────────────────────────── */
function ProgramasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [items, setItems] = useState<Program[]>([])
  const [form, setForm] = useState({ name: '', kind: esUniversidad ? 'carrera' : 'nivel', code: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<Program[]>('/academic/programs').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/programs', { ...form, code: form.code || null })
      setForm({ name: '', kind: esUniversidad ? 'carrera' : 'nivel', code: '' })
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este programa académico?')) return
    await api.delete(`/academic/programs/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo {(esUniversidad ? 'programa' : 'nivel')}</h2>
          <label>
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Ingeniería de Sistemas' : 'Ej.: Educación Primaria'}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: IS-01"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear'}
          </button>
        </form>
      )}

      <h3>Registrados</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay programas académicos.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Código</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.code ?? '—'}</td>
                <td>{p.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(p.id)}>Eliminar</button>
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

/* ── Grados (semestres/ciclos o grados escolares) ───────────────── */
function GradosTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Grade[]>([])
  const [programId, setProgramId] = useState('')
  const [form, setForm] = useState({ name: '', order_index: '1' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api
      .get<Grade[]>('/academic/grades', { params: { program_id: programId } })
      .then((res) => setItems(res.data))
  }, [programId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/grades', {
        program_id: Number(programId),
        name: form.name,
        order_index: Number(form.order_index),
      })
      setForm({ name: '', order_index: '1' })
      if (programId) {
        const res = await api.get<Grade[]>('/academic/grades', { params: { program_id: programId } })
        setItems(res.data)
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este grado?')) return
    await api.delete(`/academic/grades/${id}`)
    if (programId) {
      const res = await api.get<Grade[]>('/academic/grades', { params: { program_id: programId } })
      setItems(res.data)
    }
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo grado</h2>
          <label>
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Semestre I' : 'Ej.: 1° Grado'}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Orden
            <input
              type="number"
              min="1"
              value={form.order_index}
              onChange={(e) => setForm({ ...form, order_index: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear grado'}
          </button>
        </form>
      )}

      <h3>Grados de {programs.find((p) => String(p.id) === programId)?.name ?? '…'}</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay grados para este programa.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Nombre</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((g) => (
              <tr key={g.id}>
                <td>{g.order_index}</td>
                <td>{g.name}</td>
                <td>{g.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(g.id)}>Eliminar</button>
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

/* ── Secciones ──────────────────────────────────────────────────── */
function SeccionesTab({ isAdmin }: { isAdmin: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [items, setItems] = useState<Section[]>([])
  const [programId, setProgramId] = useState('')
  const [gradeId, setGradeId] = useState('')
  const [form, setForm] = useState({ name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: programId } }).then((res) => {
      setGrades(res.data)
      if (res.data.length > 0) setGradeId(String(res.data[0].id))
    })
  }, [programId])

  useEffect(() => {
    if (!gradeId) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } }).then((res) => setItems(res.data))
  }, [gradeId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/sections', { grade_id: Number(gradeId), name: form.name })
      setForm({ name: '' })
      const res = await api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } })
      setItems(res.data)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta sección?')) return
    await api.delete(`/academic/sections/${id}`)
    const res = await api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } })
    setItems(res.data)
  }

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Nivel
          <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          Grado
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
      </div>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva sección</h2>
          <label>
            Nombre (letra o paralelo) *
            <input
              placeholder="Ej.: A, B, C, Única"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear sección'}
          </button>
        </form>
      )}

      <h3>Secciones</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay secciones para este grado.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Sección</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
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

/* ── Materias ───────────────────────────────────────────────────── */
function MateriasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Subject[]>([])
  const [programId, setProgramId] = useState('')
  const [form, setForm] = useState({ name: '', code: '', credits: '0', weekly_hours: '0' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } }).then((res) => setItems(res.data))
  }, [programId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/subjects', {
        name: form.name,
        code: form.code || null,
        program_id: Number(programId),
        credits: Number(form.credits),
        weekly_hours: Number(form.weekly_hours),
      })
      setForm({ name: '', code: '', credits: '0', weekly_hours: '0' })
      const res = await api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } })
      setItems(res.data)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta materia?')) return
    await api.delete(`/academic/subjects/${id}`)
    const res = await api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } })
    setItems(res.data)
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva materia</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Matemática II"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: MAT-102"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </label>
          {esUniversidad ? (
            <>
              <label>
                Créditos
                <input
                  type="number"
                  min="0"
                  value={form.credits}
                  onChange={(e) => setForm({ ...form, credits: e.target.value })}
                />
              </label>
              <label>
                Horas semanales
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.weekly_hours}
                  onChange={(e) => setForm({ ...form, weekly_hours: e.target.value })}
                />
              </label>
            </>
          ) : (
            <label>
              Horas semanales
              <input
                type="number"
                min="0"
                step="0.5"
                value={form.weekly_hours}
                onChange={(e) => setForm({ ...form, weekly_hours: e.target.value })}
              />
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear materia'}
          </button>
        </form>
      )}

      <h3>Materias de {programs.find((p) => String(p.id) === programId)?.name ?? '…'}</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay materias para este programa.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Materia</th>
              <th>Código</th>
              {esUniversidad && <th>Créditos</th>}
              <th>Horas</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{s.code ?? '—'}</td>
                {esUniversidad && <td>{s.credits}</td>}
                <td>{s.weekly_hours}</td>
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

/* ── Planes de estudio (malla curricular) ───────────────────────── */
function PlanCourseForm({
  plan,
  subjects,
  onAdded,
}: {
  plan: Plan
  subjects: Subject[]
  onAdded: () => void
}) {
  const [f, setF] = useState({ subject_id: '', credits: '', is_required: true })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post(`/academic/plans/${plan.id}/courses`, {
        subject_id: Number(f.subject_id),
        credits: f.credits ? Number(f.credits) : null,
        is_required: f.is_required,
      })
      setF({ subject_id: '', credits: '', is_required: true })
      onAdded()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al agregar el curso')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-grid">
      <label>
        Materia *
        <select
          value={f.subject_id}
          onChange={(e) => setF({ ...f, subject_id: e.target.value })}
          required
        >
          <option value="">Seleccionar…</option>
          {subjects
            .filter((s) => !plan.courses.some((c) => c.subject_id === s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.credits} cr)</option>
            ))}
        </select>
      </label>
      <label>
        Créditos (opcional)
        <input
          type="number"
          min="0"
          placeholder="Usa los de la materia"
          value={f.credits}
          onChange={(e) => setF({ ...f, credits: e.target.value })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={f.is_required}
          onChange={(e) => setF({ ...f, is_required: e.target.checked })}
        />
        Obligatorio
      </label>
      <div className="full">
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Agregando…' : 'Agregar curso al plan'}
        </button>
      </div>
    </form>
  )
}

function PlanesTab({ isAdmin }: { isAdmin: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [items, setItems] = useState<Plan[]>([])
  const [programId, setProgramId] = useState('')
  const [form, setForm] = useState({ name: '', description: '', total_credits: '0' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function loadPlans(pid = programId) {
    if (!pid) {
      setItems([])
      return
    }
    api.get<Plan[]>('/academic/plans', { params: { program_id: pid } }).then((res) => setItems(res.data))
  }

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } }).then((res) => setSubjects(res.data))
    loadPlans(programId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId])

  async function handleNewPlan(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/academic/plans', {
        program_id: Number(programId),
        name: form.name,
        description: form.description || null,
        total_credits: Number(form.total_credits),
      })
      setSuccess(`Plan "${form.name}" creado.`)
      setForm({ name: '', description: '', total_credits: '0' })
      loadPlans()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear el plan')
    } finally {
      setBusy(false)
    }
  }

  async function removeCourse(planId: number, courseId: number) {
    if (!confirm('¿Quitar esta materia del plan?')) return
    await api.delete(`/academic/plans/${planId}/courses/${courseId}`)
    loadPlans()
  }

  async function removePlan(id: number) {
    if (!confirm('¿Eliminar este plan de estudios?')) return
    await api.delete(`/academic/plans/${id}`)
    loadPlans()
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {programs.find((p) => String(p.id) === programId)?.kind === 'nivel' ? 'Nivel' : 'Programa'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {isAdmin && (
        <form onSubmit={handleNewPlan} className="form-grid card">
          <h2 className="full">Nuevo plan de estudios</h2>
          <label>
            Nombre del plan *
            <input
              placeholder="Ej.: Malla Ingeniería de Sistemas 2026"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Descripción
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </label>
          <label>
            Créditos totales
            <input
              type="number"
              min="0"
              value={form.total_credits}
              onChange={(e) => setForm({ ...form, total_credits: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear plan'}
          </button>
        </form>
      )}

      <h3>Planes de estudio</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay planes para este programa.</p>
      ) : (
        items.map((plan) => (
          <div key={plan.id} className="card">
            <div className="row space-between">
              <h4>
                {plan.name}{' '}
                <span className="badge">{plan.total_credits} créditos</span>
              </h4>
              {isAdmin && (
                <button className="btn btn-ghost small-btn" onClick={() => removePlan(plan.id)}>Eliminar plan</button>
              )}
            </div>
            {plan.description && <p className="muted">{plan.description}</p>}
            {plan.courses.length === 0 ? (
              <p className="muted">Este plan aún no tiene cursos.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Materia</th>
                    <th>Créditos</th>
                    <th>Tipo</th>
                    {isAdmin && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {plan.courses.map((c) => (
                    <tr key={c.id}>
                      <td>{c.order_index}</td>
                      <td>{c.subject_name}</td>
                      <td>{c.credits}</td>
                      <td>{c.is_required ? 'Obligatorio' : 'Electivo'}</td>
                      {isAdmin && (
                        <td>
                          <button className="btn btn-ghost small-btn" onClick={() => removeCourse(plan.id, c.id)}>Quitar</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {isAdmin && (
              <PlanCourseForm plan={plan} subjects={subjects} onAdded={() => loadPlans()} />
            )}
          </div>
        ))
      )}
    </div>
  )
}

/* ── Salones ─────────────────────────────────────────────────────── */
function SalonesTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [items, setItems] = useState<Salon[]>([])
  const [form, setForm] = useState({
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    classroom_id: '',
    shift: '',
    capacity: '30',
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
    api.get<Classroom[]>('/academic/classrooms').then((res) => setClassrooms(res.data))
  }, [])

  useEffect(() => {
    if (!form.program_id) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: form.program_id } }).then((res) => {
      setGrades(res.data)
      if (res.data[0]) {
        setForm((f) => ({ ...f, grade_id: String(res.data[0].id), section_id: '' }))
      } else {
        setForm((f) => ({ ...f, grade_id: '', section_id: '' }))
      }
    })
  }, [form.program_id])

  useEffect(() => {
    if (!form.grade_id) {
      setSections([])
      return
    }
    api.get<Section[]>('/academic/sections', { params: { grade_id: form.grade_id } }).then((res) => {
      setSections(res.data)
      setForm((f) => ({ ...f, section_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
  }, [form.grade_id])

  useEffect(() => {
    const params: Record<string, string> = { period_id: form.period_id, grade_id: form.grade_id }
    if (form.section_id) params.section_id = form.section_id
    api.get<Salon[]>('/academic/salons', { params }).then((res) => setItems(res.data))
  }, [form.period_id, form.grade_id, form.section_id])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/academic/salons', {
        period_id: Number(form.period_id),
        grade_id: Number(form.grade_id),
        section_id: form.section_id ? Number(form.section_id) : null,
        classroom_id: form.classroom_id ? Number(form.classroom_id) : null,
        shift: form.shift || null,
        capacity: Number(form.capacity),
      })
      setSuccess('Salón creado correctamente.')
      const params: Record<string, string> = { period_id: form.period_id, grade_id: form.grade_id }
      if (form.section_id) params.section_id = form.section_id
      const res = await api.get<Salon[]>('/academic/salons', { params })
      setItems(res.data)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear el salón')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este salón?')) return
    await api.delete(`/academic/salons/${id}`)
    const params: Record<string, string> = { period_id: form.period_id, grade_id: form.grade_id }
    if (form.section_id) params.section_id = form.section_id
    const res = await api.get<Salon[]>('/academic/salons', { params })
    setItems(res.data)
  }

  const shiftLabel = (s: string | null) =>
    s === 'manana' ? 'Mañana' : s === 'tarde' ? 'Tarde' : s === 'noche' ? 'Noche' : '—'

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Período
          <select value={form.period_id} onChange={(e) => setForm({ ...form, period_id: e.target.value })}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          {esUniversidad ? 'Carrera' : 'Nivel'}
          <select value={form.program_id} onChange={(e) => setForm({ ...form, program_id: e.target.value })}>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          {esUniversidad ? 'Semestre/Ciclo' : 'Grado'}
          <select value={form.grade_id} onChange={(e) => setForm({ ...form, grade_id: e.target.value })}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        {sections.length > 0 && (
          <label className="select-filter">
            Sección
            <select value={form.section_id} onChange={(e) => setForm({ ...form, section_id: e.target.value })}>
              <option value="">— Sin sección —</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo salón</h2>
          <label>
            Turno
            <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })}>
              <option value="">— Sin turno —</option>
              <option value="manana">Mañana</option>
              <option value="tarde">Tarde</option>
              <option value="noche">Noche</option>
            </select>
          </label>
          <label>
            Capacidad
            <input
              type="number"
              min="1"
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
          </label>
          <label className="full">
            Aula (opcional)
            <select value={form.classroom_id} onChange={(e) => setForm({ ...form, classroom_id: e.target.value })}>
              <option value="">— Sin aula —</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>{c.name} (cupo {c.capacity})</option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear salón'}
          </button>
        </form>
      )}

      <h3>Salones</h3>
      {items.length === 0 ? (
        <p className="muted">No hay salones para la selección actual.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Período</th>
              <th>{esUniversidad ? 'Semestre' : 'Grado'}</th>
              <th>Sección</th>
              <th>Turno</th>
              <th>Aula</th>
              <th>
                {items.some((s) => s.capacity > 0) ? 'Ocupación' : 'Capacidad'}
              </th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>{s.period_name}</td>
                <td>{s.grade_name}</td>
                <td>{s.section_name ?? '—'}</td>
                <td>{shiftLabel(s.shift)}</td>
                <td>{s.classroom_name ?? '—'}</td>
                <td>
                  {s.occupancy > 0 ? (
                    <span>
                      <strong>{s.occupancy}</strong>/{s.capacity}
                      {s.occupancy >= s.capacity && <span className="badge badge-warn"> Lleno</span>}
                    </span>
                  ) : (
                    `0/${s.capacity}`
                  )}
                </td>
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

/* ── Aulas ───────────────────────────────────────────────────────── */
function AulasTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Classroom[]>([])
  const [form, setForm] = useState({ name: '', capacity: '30', notes: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function load() {
    api.get<Classroom[]>('/academic/classrooms').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/academic/classrooms', {
        name: form.name,
        capacity: Number(form.capacity),
        notes: form.notes || null,
      })
      setSuccess(`Aula "${form.name}" creada.`)
      setForm({ name: '', capacity: '30', notes: '' })
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear el aula')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta aula?')) return
    await api.delete(`/academic/classrooms/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva aula</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Aula 101"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Capacidad
            <input
              type="number"
              min="1"
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
          </label>
          <label className="full">
            Notas
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear aula'}
          </button>
        </form>
      )}

      <h3>Aulas registradas</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay aulas registradas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Aula</th>
              <th>Capacidad</th>
              <th>Notas</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((a) => (
              <tr key={a.id}>
                <td>{a.name}</td>
                <td>{a.capacity}</td>
                <td>{a.notes ?? '—'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(a.id)}>Eliminar</button>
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

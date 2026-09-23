import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

interface Institution {
  id: number
  name: string
  type: string
  acronym: string | null
  ruc: string | null
  address: string | null
  phone: string | null
  email: string | null
}

interface AcademicPeriod {
  id: number
  institution_id: number
  name: string
  period_type: string
  start_date: string
  end_date: string
  is_active: boolean
}

interface GradingScale {
  id: number
  institution_id: number
  name: string
  max_value: number
  min_pass_value: number
}

type Tab = 'institucion' | 'periodos' | 'escalas'

const PERIOD_TYPES = [
  { value: 'semestre', label: 'Semestre' },
  { value: 'cuatrimestre', label: 'Cuatrimestre' },
  { value: 'trimestre', label: 'Trimestre' },
  { value: 'bimestre', label: 'Bimestre' },
  { value: 'anio', label: 'Año escolar' },
]

const TIPO_LABEL: Record<string, string> = {
  universidad: 'Universidad',
  colegio: 'Colegio',
}

export default function Institucion() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [tab, setTab] = useState<Tab>('institucion')

  return (
    <div>
      <h1>🏛️ Configuración de la Institución</h1>
      <p className="muted">
        Aquí se define cómo se adapta el sistema: tipo de institución, períodos
        académicos y escala de notas.
      </p>

      <div className="tabs">
        <button className={tab === 'institucion' ? 'active' : ''} onClick={() => setTab('institucion')}>
          🏛️ Institución
        </button>
        <button className={tab === 'periodos' ? 'active' : ''} onClick={() => setTab('periodos')}>
          📅 Períodos
        </button>
        <button className={tab === 'escalas' ? 'active' : ''} onClick={() => setTab('escalas')}>
          📊 Escalas de notas
        </button>
      </div>

      {tab === 'institucion' && <InstitucionTab isAdmin={isAdmin} />}
      {tab === 'periodos' && <PeriodosTab isAdmin={isAdmin} />}
      {tab === 'escalas' && <EscalasTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Pestaña 1: Institución ─────────────────────────────────────── */
function InstitucionTab({ isAdmin }: { isAdmin: boolean }) {
  const [institution, setInstitution] = useState<Institution | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [form, setForm] = useState({
    name: '',
    type: 'universidad',
    acronym: '',
    ruc: '',
    address: '',
    phone: '',
    email: '',
  })
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get<Institution>('/institutions/current')
      .then((res) => {
        setInstitution(res.data)
        setForm({
          name: res.data.name,
          type: res.data.type,
          acronym: res.data.acronym ?? '',
          ruc: res.data.ruc ?? '',
          address: res.data.address ?? '',
          phone: res.data.phone ?? '',
          email: res.data.email ?? '',
        })
      })
      .catch(() => setNotFound(true))
  }, [])

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (institution) {
        const res = await api.put<Institution>(
          `/institutions/${institution.id}`,
          form,
        )
        setInstitution(res.data)
      } else {
        const res = await api.post<Institution>('/institutions', form)
        setInstitution(res.data)
        setNotFound(false)
      }
      setEditing(false)
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al guardar la institución')
      } else {
        setError('Error al guardar la institución')
      }
    } finally {
      setBusy(false)
    }
  }

  if (!institution && !notFound) return <p className="muted">Cargando…</p>

  const tipo = institution?.type ?? form.type

  return (
    <div className="card panel">
      {institution && !editing ? (
        <div>
          <div className="row space-between">
            <h2>{institution.name}</h2>
            {isAdmin && (
              <button className="btn btn-primary" onClick={() => setEditing(true)}>
                Editar
              </button>
            )}
          </div>
          <p><span className="badge">{TIPO_LABEL[institution.type] ?? institution.type}</span></p>
          <dl className="details">
            <dt>Siglas</dt><dd>{institution.acronym || '—'}</dd>
            <dt>RUC</dt><dd>{institution.ruc || '—'}</dd>
            <dt>Dirección</dt><dd>{institution.address || '—'}</dd>
            <dt>Teléfono</dt><dd>{institution.phone || '—'}</dd>
            <dt>Correo</dt><dd>{institution.email || '—'}</dd>
          </dl>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="form-grid">
          <h2>{institution ? 'Editar institución' : 'Registrar institución'}</h2>

          <label>
            Nombre de la institución *
            <input
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>

          <label>
            Tipo de institución *
            <select value={form.type} onChange={(e) => update('type', e.target.value)}>
              <option value="universidad">Universidad</option>
              <option value="colegio">Colegio</option>
            </select>
          </label>

          <label>
            Siglas
            <input
              value={form.acronym}
              onChange={(e) => update('acronym', e.target.value)}
              maxLength={20}
            />
          </label>

          <label>
            RUC
            <input
              value={form.ruc}
              onChange={(e) => update('ruc', e.target.value)}
              maxLength={20}
            />
          </label>

          <label className="full">
            Dirección
            <input
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
            />
          </label>

          <label>
            Teléfono
            <input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
            />
          </label>

          <label>
            Correo electrónico
            <input
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
            />
          </label>

          {error && <p className="error full">{error}</p>}

          <div className="row full">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
            {institution && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditing(false)}
              >
                Cancelar
              </button>
            )}
          </div>

          <p className="hint full">
            {tipo === 'universidad'
              ? '💡 Adaptación: carreras, facultades, semestres y créditos.'
              : '💡 Adaptación: niveles, grados, secciones y boletines.'}
          </p>
        </form>
      )}
    </div>
  )
}

/* ── Pestaña 2: Períodos académicos ─────────────────────────────── */
function PeriodosTab({ isAdmin }: { isAdmin: boolean }) {
  const [periods, setPeriods] = useState<AcademicPeriod[]>([])
  const [form, setForm] = useState({
    name: '',
    period_type: 'semestre',
    start_date: '',
    end_date: '',
    is_active: false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<AcademicPeriod[]>('/academic-periods').then((res) => setPeriods(res.data))
  }

  useEffect(load, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic-periods', form)
      setForm({ name: '', period_type: 'semestre', start_date: '', end_date: '', is_active: false })
      load()
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al crear el período')
      } else {
        setError('Error al crear el período')
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este período académico?')) return
    await api.delete(`/academic-periods/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin ? (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo período académico</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: 2026-I, Año Escolar 2026"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Tipo de período *
            <select value={form.period_type} onChange={(e) => update('period_type', e.target.value)}>
              {PERIOD_TYPES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
          <label>
            Inicio *
            <input
              type="date"
              value={form.start_date}
              onChange={(e) => update('start_date', e.target.value)}
              required
            />
          </label>
          <label>
            Fin *
            <input
              type="date"
              value={form.end_date}
              onChange={(e) => update('end_date', e.target.value)}
              required
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => update('is_active', e.target.checked)}
            />
            Período activo
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear período'}
          </button>
        </form>
      ) : (
        <p className="muted">Solo administradores pueden gestionar períodos.</p>
      )}

      <h3>Períodos registrados</h3>
      {periods.length === 0 ? (
        <p className="muted">Aún no hay períodos académicos.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{PERIOD_TYPES.find((x) => x.value === p.period_type)?.label ?? p.period_type}</td>
                <td>{p.start_date}</td>
                <td>{p.end_date}</td>
                <td>{p.is_active ? <span className="badge">Activo</span> : '—'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(p.id)}>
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

/* ── Pestaña 3: Escalas de notas ────────────────────────────────── */
function EscalasTab({ isAdmin }: { isAdmin: boolean }) {
  const [scales, setScales] = useState<GradingScale[]>([])
  const [form, setForm] = useState({ name: '', max_value: '', min_pass_value: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<GradingScale[]>('/grading-scales').then((res) => setScales(res.data))
  }

  useEffect(load, [])

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/grading-scales', {
        name: form.name,
        max_value: Number(form.max_value),
        min_pass_value: Number(form.min_pass_value),
      })
      setForm({ name: '', max_value: '', min_pass_value: '' })
      load()
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al crear la escala')
      } else {
        setError('Error al crear la escala')
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta escala de notas?')) return
    await api.delete(`/grading-scales/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin ? (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva escala de notas</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Escala 0-20, Escala 0-100"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Valor máximo *
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Ej.: 20"
              value={form.max_value}
              onChange={(e) => update('max_value', e.target.value)}
              required
            />
          </label>
          <label>
            Nota mínima aprobatoria *
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Ej.: 10"
              value={form.min_pass_value}
              onChange={(e) => update('min_pass_value', e.target.value)}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear escala'}
          </button>
        </form>
      ) : (
        <p className="muted">Solo administradores pueden gestionar escalas.</p>
      )}

      <h3>Escalas registradas</h3>
      {scales.length === 0 ? (
        <p className="muted">Aún no hay escalas de notas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Escala</th>
              <th>Mínimo aprobatorio</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {scales.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>0 — {s.max_value}</td>
                <td>{s.min_pass_value}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(s.id)}>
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
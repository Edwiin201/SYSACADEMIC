import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { hasAnyPermission } from '../lib/access'

interface Concept {
  id: number
  code: string
  name: string
  default_amount: number
  is_active: boolean
}

interface Payment {
  id: number
  enrollment_id: number
  period_id: number
  concept_id: number
  amount: number
  due_date: string | null
  status: string
  paid_amount: number
  payment_method: string | null
  reference: string | null
  paid_at: string | null
  outstanding: number
  effective_status: string
  overdue: boolean
}

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Student { id: number; first_name: string; last_name: string; document_number: string }
interface Enrollment { id: number; student_id: number; status: string }

const STATUS_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  pagado: 'Pagado',
  parcial: 'Parcial',
  anulado: 'Anulado',
}

const METHODS = ['efectivo', 'transferencia', 'tarjeta', 'deposito', 'otros']

interface PaymentRecordDetail {
  cuenta_id: number
  concepto: string
  monto_abono: number
}

interface PaymentRecord {
  id: number
  enrollment_id: number
  numero_operacion: string | null
  medio: string
  monto_total: number
  estado: string
  fecha: string
  abonos: PaymentRecordDetail[]
}

type Tab = 'cobros' | 'conceptos' | 'registros' | 'becas'

const TIPOS_BECA_LABEL: Record<string, string> = {
  PORCENTAJE: 'Porcentaje (%)',
  MONTO: 'Monto fijo ($)',
}

export default function Pagos() {
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['finanzas:gestionar'])
  const [tab, setTab] = useState<Tab>('cobros')

  return (
    <div className="module-page">
      <PageHeader
        icon="payments"
        eyebrow="Gestión financiera"
        title="Pagos y cobros"
        description="Administra conceptos, obligaciones, pagos, becas y el historial de operaciones."
      />

      <div className="tabs">
        <button className={tab === 'cobros' ? 'active' : ''} onClick={() => setTab('cobros')}>
          Cobros y pagos
        </button>
        <button className={tab === 'conceptos' ? 'active' : ''} onClick={() => setTab('conceptos')}>
          Conceptos
        </button>
        <button className={tab === 'registros' ? 'active' : ''} onClick={() => setTab('registros')}>
          Historial de operaciones
        </button>
        <button className={tab === 'becas' ? 'active' : ''} onClick={() => setTab('becas')}>
          Becas y convenios
        </button>
      </div>

      {tab === 'cobros' && <CobrosTab isAdmin={isAdmin} />}
      {tab === 'conceptos' && <ConceptosTab isAdmin={isAdmin} />}
      {tab === 'registros' && <RegistrosTab />}
      {tab === 'becas' && <BecasTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Cobros y pagos ─────────────────────────────────────────────── */
function CobrosTab({ isAdmin }: { isAdmin: boolean }) {
  const [currency, setCurrency] = useState('PEN')
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [concepts, setConcepts] = useState<Concept[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [payments, setPayments] = useState<Payment[]>([])

  const [filters, setFilters] = useState({ period_id: '', program_id: '', status_filter: '' })
  const [form, setForm] = useState({
    enrollment_id: '', student_id: '', period_id: '', concept_id: '', amount: '', due_date: '',
  })
  const [genForm, setGenForm] = useState({ period_id: '', concept_id: '', amount: '', due_date: '' })
  const [payForm, setPayForm] = useState<{ id: number; amount: string; method: string; reference: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.get<{ moneda: string }>('/institutions/config').then((res) => setCurrency(res.data.moneda)).catch(() => {})
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      const pid = active ? String(active.id) : ''
      setFilters((f) => ({ ...f, period_id: pid }))
      setForm((f) => ({ ...f, period_id: pid }))
      setGenForm((f) => ({ ...f, period_id: pid }))
    })
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      const pid = res.data[0] ? String(res.data[0].id) : ''
      setFilters((f) => ({ ...f, program_id: pid }))
    })
    api.get<Concept[]>('/payments/concepts').then((res) => {
      setConcepts(res.data)
      if (res.data[0]) {
        setForm((f) => ({ ...f, concept_id: String(res.data[0].id) }))
        setGenForm((f) => ({ ...f, concept_id: String(res.data[0].id) }))
      }
    })
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
  }, [])

  useEffect(() => {
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
  }, [])

  function loadPayments() {
    api
      .get<Payment[]>('/payments', {
        params: {
          period_id: filters.period_id || undefined,
          program_id: filters.program_id || undefined,
          status_filter: filters.status_filter || undefined,
        },
      })
      .then((res) => setPayments(res.data))
  }
  useEffect(loadPayments, [filters.period_id, filters.program_id, filters.status_filter])

  async function selectStudent(studentId: number) {
    if (!studentId) {
      setForm((f) => ({ ...f, enrollment_id: '' }))
      return
    }
    const res = await api.get<Enrollment[]>('/students/enrollments/list', { params: { student_id: studentId } })
    const active = res.data.find((e) => e.status === 'activo')
    setForm((f) => ({ ...f, enrollment_id: active ? String(active.id) : '' }))
    if (!active) setError('El estudiante no tiene una matrícula activa')
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      await api.post('/payments', {
        enrollment_id: Number(form.enrollment_id),
        period_id: Number(form.period_id),
        concept_id: Number(form.concept_id),
        amount: Number(form.amount),
        due_date: form.due_date || null,
      })
      setMessage('Cobro creado.')
      setForm((f) => ({ ...f, student_id: '', enrollment_id: '', amount: '', due_date: '' }))
      loadPayments()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al crear el cobro')
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const res = await api.post<Payment[]>('/payments/generate', {
        period_id: Number(genForm.period_id),
        concept_id: Number(genForm.concept_id),
        amount: genForm.amount ? Number(genForm.amount) : null,
        due_date: genForm.due_date || null,
      })
      setMessage(`Cobros generados para ${res.data.length} matriculados.`)
      loadPayments()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al generar cobros')
    } finally {
      setBusy(false)
    }
  }

  async function handlePay(e: FormEvent) {
    e.preventDefault()
    if (!payForm) return
    setBusy(true); setError(''); setMessage('')
    try {
      await api.post(`/payments/${payForm.id}/pay`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        reference: payForm.reference || null,
      })
      setMessage('Abono registrado.')
      setPayForm(null)
      loadPayments()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al registrar el abono')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este cobro?')) return
    await api.delete(`/payments/${id}`)
    loadPayments()
  }

  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  useEffect(() => {
    api.get<Enrollment[]>('/students/enrollments/list').then((res) => setEnrollments(res.data))
  }, [])

  const studentOf = (enrollmentId: number) => {
    const e = enrollments.find((en) => en.id === enrollmentId)
    return e ? students.find((s) => s.id === e.student_id) : undefined
  }
  const conceptName = (id: number) => concepts.find((c) => c.id === id)?.name ?? '—'
  const periodName = (id: number) => periods.find((p) => p.id === id)?.name ?? '—'
  const billable = payments.filter((item) => item.status !== 'anulado')
  const totalDue = billable.reduce((sum, item) => sum + item.amount, 0)
  const totalPaid = billable.reduce((sum, item) => sum + item.paid_amount, 0)
  const totalOutstanding = billable.reduce((sum, item) => sum + item.outstanding, 0)
  const money = (value: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(value)
  const byConcept = concepts.map((concept) => ({ ...concept, amount: billable.filter((item) => item.concept_id === concept.id).reduce((sum, item) => sum + item.amount, 0) })).filter((concept) => concept.amount > 0)

  return (
    <div className="panel">
      <section className="finance-summary" aria-label="Resumen de cobranza">
        <article><span>Obligaciones emitidas</span><strong>{money(totalDue)}</strong><small>{billable.length} cobros vigentes en el filtro actual</small></article>
        <article><span>Importe recaudado</span><strong>{money(totalPaid)}</strong><small>{totalDue ? `${Math.round(totalPaid / totalDue * 100)}% de la cartera` : 'Sin cobros registrados'}</small></article>
        <article><span>Saldo pendiente</span><strong>{money(totalOutstanding)}</strong><small>Por cobrar</small></article>
      </section>
      {byConcept.length > 0 && <section className="analytics-card finance-chart"><header className="card-title"><div><h3>Cobros por concepto</h3><p>Distribución del importe emitido con los filtros aplicados</p></div></header><div className="horizontal-bars">{byConcept.map((concept) => <div key={concept.id}><span title={concept.name}>{concept.name}</span><div><i style={{ width: `${concept.amount / Math.max(...byConcept.map((item) => item.amount)) * 100}%` }} /></div><strong>{Math.round(concept.amount / totalDue * 100)}%</strong></div>)}</div></section>}
      {/* Generación en masa */}
      {isAdmin && (
        <form onSubmit={handleGenerate} className="form-grid card">
          <h2 className="full">Generar cobros en masa</h2>
          <label>
            Período *
            <select value={genForm.period_id} onChange={(e) => setGenForm({ ...genForm, period_id: e.target.value })}>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Concepto *
            <select value={genForm.concept_id} onChange={(e) => setGenForm({ ...genForm, concept_id: e.target.value })}>
              {concepts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Monto (vacío = monto del concepto)
            <input type="number" step="0.01" min="0" value={genForm.amount} onChange={(e) => setGenForm({ ...genForm, amount: e.target.value })} />
          </label>
          <label>
            Fecha de vencimiento
            <input type="date" value={genForm.due_date} onChange={(e) => setGenForm({ ...genForm, due_date: e.target.value })} />
          </label>
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Generando…' : 'Generar cobros'}
          </button>
        </form>
      )}

      {/* Cobro individual */}
      {isAdmin && (
        <form onSubmit={handleCreate} className="form-grid card">
          <h2 className="full">Cobro individual</h2>
          <label>
            Estudiante *
            <select
              value={form.student_id}
              onChange={(e) => {
                setForm({ ...form, student_id: e.target.value })
                selectStudent(Number(e.target.value))
              }}
              required
            >
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.last_name}, {s.first_name} — {s.document_number}</option>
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
            Concepto *
            <select value={form.concept_id} onChange={(e) => setForm({ ...form, concept_id: e.target.value })}>
              {concepts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Monto *
            <input type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </label>
          <label>
            Vence el
            <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
          </label>
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear cobro'}
          </button>
        </form>
      )}

      {/* Registro de abono */}
      {payForm && (
        <form onSubmit={handlePay} className="form-grid card">
          <h2 className="full">Registrar abono del cobro #{payForm.id}</h2>
          <label>
            Monto del abono *
            <input type="number" step="0.01" min="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
          </label>
          <label>
            Método
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
              {METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Referencia (N° operación)
            <input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} />
          </label>
          <div className="row full">
            <button className="btn btn-primary" disabled={busy}>Registrar abono</button>
            <button type="button" className="btn btn-ghost" onClick={() => setPayForm(null)}>Cancelar</button>
          </div>
        </form>
      )}

      {error && <p className="error">{error}</p>}
      {message && <p className="ok">{message}</p>}

      <h3>Lista de cobros</h3>
      <div className="row">
        <label className="select-filter">
          Período
          <select value={filters.period_id} onChange={(e) => setFilters({ ...filters, period_id: e.target.value })}>
            <option value="">Todos</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          Programa
          <select value={filters.program_id} onChange={(e) => setFilters({ ...filters, program_id: e.target.value })}>
            <option value="">Todos</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          Estado
          <select value={filters.status_filter} onChange={(e) => setFilters({ ...filters, status_filter: e.target.value })}>
            <option value="">Todos</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
      </div>

      {payments.length === 0 ? (
        <p className="muted">Aún no hay cobros registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Concepto</th>
              <th>Período</th>
              <th>Monto</th>
              <th>Abonado</th>
              <th>Saldo</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const st = studentOf(p.enrollment_id)
              return (
                <tr key={p.id}>
                  <td>
                    <strong>{st ? `${st.last_name}, ${st.first_name}` : `#${p.enrollment_id}`}</strong>
                    {p.overdue && <span className="badge badge-danger"> Vencido</span>}
                  </td>
                  <td>{conceptName(p.concept_id)}</td>
                  <td>{periodName(p.period_id)}</td>
                  <td>${p.amount.toFixed(2)}</td>
                  <td>${p.paid_amount.toFixed(2)}</td>
                  <td><strong>${p.outstanding.toFixed(2)}</strong></td>
                  <td>{STATUS_LABEL[p.effective_status] ?? p.effective_status}</td>
                  {isAdmin && (
                    <td>
                      {p.effective_status !== 'pagado' && p.effective_status !== 'anulado' && (
                        <button
                          className="btn btn-small"
                          onClick={() => setPayForm({ id: p.id, amount: p.outstanding.toFixed(2), method: 'efectivo', reference: '' })}
                        >
                          Abonar
                        </button>
                      )}{' '}
                      <button className="btn btn-ghost small-btn" onClick={() => remove(p.id)}>✕</button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Conceptos ──────────────────────────────────────────────────── */
function ConceptosTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Concept[]>([])
  const [form, setForm] = useState({ code: '', name: '', default_amount: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function load() {
    api.get<Concept[]>('/payments/concepts').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      await api.post('/payments/concepts', {
        code: form.code,
        name: form.name,
        default_amount: Number(form.default_amount) || 0,
      })
      setForm({ code: '', name: '', default_amount: '' })
      setMessage('Concepto creado.')
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al crear el concepto')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este concepto?')) return
    await api.delete(`/payments/concepts/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo concepto de cobro</h2>
          <label>
            Código *
            <input placeholder="Ej.: MAT, PENSION, CARNET" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
          </label>
          <label>
            Nombre *
            <input placeholder="Ej.: Matrícula" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </label>
          <label>
            Monto por defecto
            <input type="number" step="0.01" min="0" value={form.default_amount} onChange={(e) => setForm({ ...form, default_amount: e.target.value })} />
          </label>
          {error && <p className="error full">{error}</p>}
          {message && <p className="ok full">{message}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear concepto'}
          </button>
        </form>
      )}

      <h3>Conceptos registrados</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay conceptos de cobro.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Monto por defecto</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>{c.code}</td>
                <td>{c.name}</td>
                <td>${c.default_amount.toFixed(2)}</td>
                <td>{c.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(c.id)}>Eliminar</button>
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

/* ── Historial de operaciones (Fase G) ─────────────────────────── */
function RegistrosTab() {
  const [periods, setPeriods] = useState<Period[]>([])
  const [records, setRecords] = useState<PaymentRecord[]>([])
  const [periodId, setPeriodId] = useState('')

  useEffect(() => {
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      setPeriodId(active ? String(active.id) : '')
    })
  }, [])

  function load() {
    api
      .get<PaymentRecord[]>('/payments/records', {
        params: { period_id: periodId || undefined },
      })
      .then((res) => setRecords(res.data))
  }
  useEffect(load, [periodId])

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Período
          <select value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
            <option value="">Todos</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>

      {records.length === 0 ? (
        <p className="muted">Aún no hay operaciones de pago registradas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>Fecha</th>
              <th>Conceptos abonados</th>
              <th>Método</th>
              <th>N° operación</th>
              <th>Monto</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>#{r.id}</td>
                <td>{new Date(r.fecha).toLocaleString()}</td>
                <td>
                  {r.abonos.map((a, i) => (
                    <div key={a.cuenta_id}>
                      {i + 1}. {a.concepto} — ${a.monto_abono.toFixed(2)}
                    </div>
                  ))}
                </td>
                <td>{r.medio}</td>
                <td>{r.numero_operacion ?? '—'}</td>
                <td><strong>${r.monto_total.toFixed(2)}</strong></td>
                <td>
                  {r.estado === 'realizado' ? (
                    <span className="badge">Realizado</span>
                  ) : (
                    <span className="badge badge-danger">Anulado</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Becas y convenios (Fase H) ────────────────────────────────── */
interface Scholarship {
  id: number
  institution_id: number
  name: string
  tipo: string
  valor: number
  vigencia_fin: string | null
  is_active: boolean
}

interface Benefit {
  id: number
  student_id: number
  estudiante: string
  enrollment_id: number
  period_id: number
  beca_id: number
  beca: string
  beca_tipo: string
  beca_valor: number
  descuento: number
  aplicado: boolean
}

function BecasTab({ isAdmin }: { isAdmin: boolean }) {
  const [becas, setBecas] = useState<Scholarship[]>([])
  const [benefits, setBenefits] = useState<Benefit[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [periods, setPeriods] = useState<Period[]>([])

  const [becaForm, setBecaForm] = useState({
    name: '',
    tipo: 'PORCENTAJE',
    valor: '',
    vigencia_fin: '',
    is_active: true,
  })
  const [assignForm, setAssignForm] = useState({
    student_id: '',
    period_id: '',
    beca_id: '',
    descuento: '',
    aplicado: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function loadBecas() {
    api.get<Scholarship[]>('/payments/scholarships').then((res) => setBecas(res.data))
  }
  function loadBenefits() {
    api.get<Benefit[]>('/payments/benefits').then((res) => setBenefits(res.data))
  }
  useEffect(() => {
    loadBecas()
    loadBenefits()
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      setAssignForm((f) => ({ ...f, period_id: active ? String(active.id) : '' }))
    })
  }, [])

  async function handleBeca(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      await api.post('/payments/scholarships', {
        name: becaForm.name,
        tipo: becaForm.tipo,
        valor: Number(becaForm.valor),
        vigencia_fin: becaForm.vigencia_fin || null,
        is_active: becaForm.is_active,
      })
      setMessage('Beca registrada. Se aplicará al emitir nuevas cuentas.')
      setBecaForm({ name: '', tipo: 'PORCENTAJE', valor: '', vigencia_fin: '', is_active: true })
      loadBecas()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al registrar la beca')
    } finally {
      setBusy(false)
    }
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      await api.post('/payments/benefits', {
        student_id: Number(assignForm.student_id),
        period_id: Number(assignForm.period_id),
        beca_id: Number(assignForm.beca_id),
        descuento: Number(assignForm.descuento) || 0,
        aplicado: assignForm.aplicado,
      })
      setMessage('Beca asignada al estudiante para el período.')
      setAssignForm((f) => ({ ...f, student_id: '', beca_id: '' }))
      loadBenefits()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al asignar la beca')
    } finally {
      setBusy(false)
    }
  }

  async function toggle(b: Benefit) {
    await api.post(`/payments/benefits/${b.id}/toggle`)
    loadBenefits()
  }
  async function removeBenefit(id: number) {
    if (!confirm('¿Eliminar el beneficio?')) return
    await api.delete(`/payments/benefits/${id}`)
    loadBenefits()
  }
  async function removeBeca(id: number) {
    if (!confirm('¿Eliminar el convenio de beca?')) return
    await api.delete(`/payments/scholarships/${id}`)
    loadBecas()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <>
          <form onSubmit={handleBeca} className="form-grid card">
            <h2 className="full">Nuevo convenio de beca</h2>
            <label>
              Nombre *
              <input placeholder="Ej.: Beca excelencia 50%" value={becaForm.name} onChange={(e) => setBecaForm({ ...becaForm, name: e.target.value })} required />
            </label>
            <label>
              Tipo *
              <select value={becaForm.tipo} onChange={(e) => setBecaForm({ ...becaForm, tipo: e.target.value })}>
                {Object.entries(TIPOS_BECA_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Valor *
              <input
                type="number" step="0.01" min="0" value={becaForm.valor}
                onChange={(e) => setBecaForm({ ...becaForm, valor: e.target.value })} required
              />
            </label>
            <label>
              Vigencia hasta
              <input type="date" value={becaForm.vigencia_fin} onChange={(e) => setBecaForm({ ...becaForm, vigencia_fin: e.target.value })} />
            </label>
            <label className="check full">
              <input type="checkbox" checked={becaForm.is_active} onChange={(e) => setBecaForm({ ...becaForm, is_active: e.target.checked })} />
              Beca activa
            </label>
            <button className="btn btn-primary full" disabled={busy}>{busy ? 'Guardando…' : 'Registrar beca'}</button>
          </form>

          <form onSubmit={handleAssign} className="form-grid card">
            <h2 className="full">Asignar beca a un estudiante (por período)</h2>
            <label>
              Estudiante *
              <select value={assignForm.student_id} onChange={(e) => setAssignForm({ ...assignForm, student_id: e.target.value })} required>
                <option value="">Seleccionar…</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
                ))}
              </select>
            </label>
            <label>
              Período *
              <select value={assignForm.period_id} onChange={(e) => setAssignForm({ ...assignForm, period_id: e.target.value })}>
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label>
              Beca *
              <select value={assignForm.beca_id} onChange={(e) => setAssignForm({ ...assignForm, beca_id: e.target.value })} required>
                <option value="">Seleccionar…</option>
                {becas.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({TIPOS_BECA_LABEL[b.tipo]} {b.valor})</option>
                ))}
              </select>
            </label>
            <label>
              % adicional
              <input type="number" step="0.01" min="0" max="100" value={assignForm.descuento} onChange={(e) => setAssignForm({ ...assignForm, descuento: e.target.value })} />
            </label>
            <label className="check full">
              <input type="checkbox" checked={assignForm.aplicado} onChange={(e) => setAssignForm({ ...assignForm, aplicado: e.target.checked })} />
              Aplicar descuento al emitir cuentas
            </label>
            {error && <p className="error full">{error}</p>}
            {message && <p className="ok full">{message}</p>}
            <button className="btn btn-primary full" disabled={busy}>{busy ? 'Asignando…' : 'Asignar beca'}</button>
          </form>
        </>
      )}

      <h3>Beneficios asignados</h3>
      {benefits.length === 0 ? (
        <p className="muted">Aún no se han asignado becas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Beca</th>
              <th>Período</th>
              <th>Descuento</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {benefits.map((b) => (
              <tr key={b.id}>
                <td>{b.estudiante}</td>
                <td>{b.beca} {b.beca_tipo === 'PORCENTAJE' ? b.beca_valor + '%' : '$' + b.beca_valor.toFixed(2)}</td>
                <td>{periods.find((p) => p.id === b.period_id)?.name ?? `#${b.period_id}`}</td>
                <td>{b.descuento > 0 ? `${b.descuento}% adicional` : '—'}</td>
                <td>{b.aplicado ? <span className="badge">Aplicando</span> : 'Pausado'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-small" onClick={() => toggle(b)}>
                      {b.aplicado ? 'Pausar' : 'Aplicar'}
                    </button>{' '}
                    <button className="btn btn-ghost small-btn" onClick={() => removeBenefit(b.id)}>✕</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Convenios de beca</h3>
      {becas.length === 0 ? (
        <p className="muted">Aún no hay convenios de beca.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Valor</th>
              <th>Vigencia</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {becas.map((b) => (
              <tr key={b.id}>
                <td>{b.name}</td>
                <td>{TIPOS_BECA_LABEL[b.tipo] ?? b.tipo}</td>
                <td>{b.valor.toFixed(2)}</td>
                <td>{b.vigencia_fin ?? '—'}</td>
                <td>{b.is_active ? <span className="badge">Activa</span> : 'Inactiva'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => removeBeca(b.id)}>Eliminar</button>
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

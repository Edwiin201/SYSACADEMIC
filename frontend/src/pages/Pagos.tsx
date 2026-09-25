import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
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

const STATUS_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  pagado: 'Pagado',
  parcial: 'Parcial',
  anulado: 'Anulado',
}

const METHODS = ['efectivo', 'transferencia', 'tarjeta', 'deposito', 'otros']

const TIPOS_BECA_LABEL: Record<string, string> = {
  PORCENTAJE: 'Porcentaje (%)',
  MONTO: 'Monto fijo ($)',
}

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
interface CobroFormState {
  student_id: string
  enrollment_id: string
  period_id: string
  concept_id: string
  amount: string
  due_date: string
}

const EMPTY_COBRO: CobroFormState = {
  student_id: '',
  enrollment_id: '',
  period_id: '',
  concept_id: '',
  amount: '',
  due_date: '',
}

type CobroModalState = { mode: 'create' } | { mode: 'edit'; row: Payment } | null

interface PayFormState {
  id: number
  amount: string
  method: string
  reference: string
}

function CobrosTab({ isAdmin }: { isAdmin: boolean }) {
  const [currency, setCurrency] = useState('PEN')
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [concepts, setConcepts] = useState<Concept[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [payments, setPayments] = useState<Payment[]>([])

  const [filters, setFilters] = useState({ period_id: '', program_id: '', status_filter: '' })
  const [form, setForm] = useState<CobroFormState>(EMPTY_COBRO)
  const [genForm, setGenForm] = useState({ period_id: '', concept_id: '', amount: '', due_date: '' })
  const [modal, setModal] = useState<CobroModalState>(null)
  const [genOpen, setGenOpen] = useState(false)
  const [payForm, setPayForm] = useState<PayFormState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Payment | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    api.get<{ moneda: string }>('/institutions/config').then((res) => setCurrency(res.data.moneda)).catch(() => {})
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      const pid = active ? String(active.id) : ''
      setFilters((f) => ({ ...f, period_id: pid }))
      setGenForm((f) => ({ ...f, period_id: pid }))
    })
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      const pid = res.data[0] ? String(res.data[0].id) : ''
      setFilters((f) => ({ ...f, program_id: pid }))
    })
    api.get<Concept[]>('/payments/concepts').then((res) => {
      setConcepts(res.data)
      if (res.data[0]) setGenForm((f) => ({ ...f, concept_id: String(res.data[0].id) }))
    })
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
    api.get<Enrollment[]>('/students/enrollments/list').then((res) => setEnrollments(res.data))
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

  const studentOf = (enrollmentId: number) => {
    const e = enrollments.find((en) => en.id === enrollmentId)
    return e ? students.find((s) => s.id === e.student_id) : undefined
  }
  const conceptName = (id: number) => concepts.find((c) => c.id === id)?.name ?? '—'
  const periodName = (id: number) => periods.find((p) => p.id === id)?.name ?? '—'

  function update(field: keyof CobroFormState, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm({
      ...EMPTY_COBRO,
      period_id: filters.period_id || (periods[0] ? String(periods[0].id) : ''),
      concept_id: concepts[0] ? String(concepts[0].id) : '',
    })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Payment) {
    const st = studentOf(row.enrollment_id)
    setForm({
      student_id: st ? String(st.id) : '',
      enrollment_id: String(row.enrollment_id),
      period_id: String(row.period_id),
      concept_id: String(row.concept_id),
      amount: String(row.amount),
      due_date: row.due_date ?? '',
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  function openGenerate() {
    setError('')
    setGenOpen(true)
  }

  function openPay(row: Payment) {
    setPayForm({ id: row.id, amount: row.outstanding.toFixed(2), method: 'efectivo', reference: '' })
    setError('')
  }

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

  async function handleCobroSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      enrollment_id: Number(form.enrollment_id),
      period_id: Number(form.period_id),
      concept_id: Number(form.concept_id),
      amount: Number(form.amount),
      due_date: form.due_date || null,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/payments/${modal.row.id}`, payload)
        setNotice(`Cobro #${modal.row.id} actualizado.`)
      } else {
        await api.post('/payments', payload)
        setNotice('Cobro creado.')
      }
      setModal(null)
      loadPayments()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al guardar el cobro')
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await api.post<Payment[]>('/payments/generate', {
        period_id: Number(genForm.period_id),
        concept_id: Number(genForm.concept_id),
        amount: genForm.amount ? Number(genForm.amount) : null,
        due_date: genForm.due_date || null,
      })
      setGenOpen(false)
      setNotice(`Cobros generados para ${res.data.length} matriculados.`)
      loadPayments()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al generar cobros')
    } finally {
      setBusy(false)
    }
  }

  async function handlePay(e: FormEvent) {
    e.preventDefault()
    if (!payForm) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/payments/${payForm.id}/pay`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        reference: payForm.reference || null,
      })
      setNotice('Abono registrado.')
      setPayForm(null)
      loadPayments()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar el abono')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/payments/${pendingDelete.id}`)
      setNotice(`Cobro #${pendingDelete.id} eliminado.`)
      setPendingDelete(null)
      loadPayments()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        e.response?.data?.detail ??
          'No se pudo eliminar. El cobro puede tener pagos o abonos registrados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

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

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Cobros registrados</h2>
        {isAdmin && (
          <div className="row">
            <button className="btn" onClick={openGenerate}>
              <Icon name="sparkles" size={16} /> Generar en masa
            </button>
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> Registrar cobro
            </button>
          </div>
        )}
      </div>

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
                      <div className="row-actions">
                        {p.effective_status !== 'pagado' && p.effective_status !== 'anulado' && (
                          <button className="btn-icon" onClick={() => openPay(p)} title="Registrar abono">
                            <Icon name="payments" size={14} /> Abonar
                          </button>
                        )}
                        <button className="btn-icon" onClick={() => openEdit(p)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => {
                            setDeleteError('')
                            setPendingDelete(p)
                          }}
                          title="Eliminar"
                        >
                          <Icon name="trash" size={14} /> Eliminar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {/* Modal crear / editar cobro */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Registrar cobro' : 'Editar cobro'}
        description="Elige estudiante, período y concepto. El monto admite el descuento por beca del estudiante."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleCobroSubmit} className="form-grid">
          <label>
            Estudiante *
            <select
              value={form.student_id}
              onChange={(e) => {
                update('student_id', e.target.value)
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
            <select value={form.period_id} onChange={(e) => update('period_id', e.target.value)} required>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Concepto *
            <select value={form.concept_id} onChange={(e) => update('concept_id', e.target.value)} required>
              {concepts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Monto *
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={form.amount}
              onChange={(e) => update('amount', e.target.value)}
              required
            />
          </label>
          <label className="full">
            Vence el
            <input type="date" value={form.due_date} onChange={(e) => update('due_date', e.target.value)} />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy
              ? 'Guardando…'
              : modal?.mode === 'edit'
                ? 'Guardar cambios'
                : 'Registrar cobro'}
          </button>
        </form>
      </Modal>

      {/* Modal generación en masa */}
      <Modal
        open={genOpen}
        title="Generar cobros en masa"
        description="Emite el concepto para todos los matriculados activos del período."
        onClose={() => setGenOpen(false)}
      >
        <form onSubmit={handleGenerate} className="form-grid">
          <label>
            Período *
            <select value={genForm.period_id} onChange={(e) => setGenForm({ ...genForm, period_id: e.target.value })} required>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Concepto *
            <select value={genForm.concept_id} onChange={(e) => setGenForm({ ...genForm, concept_id: e.target.value })} required>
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
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Generando…' : 'Generar cobros'}
          </button>
        </form>
      </Modal>

      {/* Modal registrar abono */}
      <Modal
        open={payForm !== null}
        title="Registrar abono"
        description={payForm ? `Cobro #${payForm.id} — saldo pendiente $${Number(payForm.amount).toFixed(2)}` : ''}
        onClose={() => setPayForm(null)}
        size="sm"
      >
        <form onSubmit={handlePay} className="form-grid">
          <label>
            Monto del abono *
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={payForm?.amount ?? ''}
              onChange={(e) => setPayForm((f) => (f ? { ...f, amount: e.target.value } : f))}
              required
            />
          </label>
          <label>
            Método
            <select
              value={payForm?.method ?? 'efectivo'}
              onChange={(e) => setPayForm((f) => (f ? { ...f, method: e.target.value } : f))}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Referencia (N° operación)
            <input
              value={payForm?.reference ?? ''}
              onChange={(e) => setPayForm((f) => (f ? { ...f, reference: e.target.value } : f))}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Registrando…' : 'Registrar abono'}
          </button>
        </form>
      </Modal>

      {/* Confirmación de borrado */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar cobro"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el cobro <strong>#{pendingDelete.id}</strong> (
              {conceptName(pendingDelete.concept_id)})? No se eliminará si tiene abonos o pagos
              registrados.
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

/* ── Conceptos de pago ──────────────────────────────────────────── */
type ConceptoModalState = { mode: 'create' } | { mode: 'edit'; row: Concept } | null

const EMPTY_CONCEPTO = { code: '', name: '', default_amount: '', is_active: true }

function ConceptosTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Concept[]>([])
  const [modal, setModal] = useState<ConceptoModalState>(null)
  const [form, setForm] = useState(EMPTY_CONCEPTO)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Concept | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load() {
    api.get<Concept[]>('/payments/concepts').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm(EMPTY_CONCEPTO)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Concept) {
    setForm({
      code: row.code,
      name: row.name,
      default_amount: String(row.default_amount),
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/payments/concepts/${modal.row.id}`, {
          code: form.code,
          name: form.name,
          default_amount: Number(form.default_amount) || 0,
          is_active: form.is_active,
        })
        setNotice(`Concepto ${form.code} actualizado.`)
      } else {
        await api.post('/payments/concepts', {
          code: form.code,
          name: form.name,
          default_amount: Number(form.default_amount) || 0,
        })
        setNotice('Concepto creado.')
      }
      setModal(null)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al guardar el concepto')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/payments/concepts/${pendingDelete.id}`)
      setNotice(`Concepto ${pendingDelete.code} eliminado.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        e.response?.data?.detail ??
          'No se pudo eliminar. El concepto no debe tener cobros ni pagos asociados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Conceptos de pago</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear concepto
          </button>
        )}
      </div>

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
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openEdit(c)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => {
                          setDeleteError('')
                          setPendingDelete(c)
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
      )}

      {/* Modal crear / editar concepto */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo concepto de cobro' : 'Editar concepto de cobro'}
        description={
          modal?.mode === 'edit'
            ? `${modal.row.code} — ${modal.row.name}`
            : 'El monto por defecto se usa al generar cobros en masa.'
        }
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Código *
            <input
              placeholder="Ej.: MAT, PENSION, CARNET"
              value={form.code}
              onChange={(e) => update('code', e.target.value)}
              required
            />
          </label>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Matrícula"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Monto por defecto
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.default_amount}
              onChange={(e) => update('default_amount', e.target.value)}
            />
          </label>
          {modal?.mode === 'edit' && (
            <label>
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => update('is_active', e.target.value === '1')}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear concepto'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar concepto"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el concepto <strong>{pendingDelete.code}</strong> (
              {pendingDelete.name})? No se eliminará si tiene cobros o pagos registrados.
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

/* ── Historial de operaciones (Fase G) ───────────────────────────── */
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
      <div className="toolbar">
        <h2>Historial de operaciones</h2>
      </div>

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

/* ── Becas y convenios (Fase H) ──────────────────────────────────── */
type BecaModalState = { mode: 'create' } | { mode: 'edit'; row: Scholarship } | null

const EMPTY_BECA = { name: '', tipo: 'PORCENTAJE', valor: '', vigencia_fin: '', is_active: true }

const EMPTY_ASIGNACION = { student_id: '', period_id: '', beca_id: '', descuento: '', aplicado: true }

type PendingDelete = { kind: 'beca'; row: Scholarship } | { kind: 'beneficio'; row: Benefit } | null

function BecasTab({ isAdmin }: { isAdmin: boolean }) {
  const [becas, setBecas] = useState<Scholarship[]>([])
  const [benefits, setBenefits] = useState<Benefit[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [periods, setPeriods] = useState<Period[]>([])

  const [modal, setModal] = useState<BecaModalState>(null)
  const [becaForm, setBecaForm] = useState(EMPTY_BECA)
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignForm, setAssignForm] = useState(EMPTY_ASIGNACION)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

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

  function updateBeca(field: keyof typeof becaForm, value: string | boolean) {
    setBecaForm((f) => ({ ...f, [field]: value }))
  }

  function openBecaCreate() {
    setBecaForm(EMPTY_BECA)
    setError('')
    setModal({ mode: 'create' })
  }

  function openBecaEdit(row: Scholarship) {
    setBecaForm({
      name: row.name,
      tipo: row.tipo,
      valor: String(row.valor),
      vigencia_fin: row.vigencia_fin ?? '',
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  function openAssign() {
    setError('')
    setAssignOpen(true)
  }

  async function handleBecaSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      name: becaForm.name,
      tipo: becaForm.tipo,
      valor: Number(becaForm.valor),
      vigencia_fin: becaForm.vigencia_fin || null,
      is_active: becaForm.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/payments/scholarships/${modal.row.id}`, payload)
        setNotice(`Beca ${becaForm.name} actualizada.`)
        setModal(null)
        loadBecas()
        loadBenefits()
      } else {
        await api.post('/payments/scholarships', payload)
        setNotice('Beca registrada. Se aplicará al emitir nuevas cuentas.')
        setModal(null)
        loadBecas()
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar la beca')
    } finally {
      setBusy(false)
    }
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post('/payments/benefits', {
        student_id: Number(assignForm.student_id),
        period_id: Number(assignForm.period_id),
        beca_id: Number(assignForm.beca_id),
        descuento: Number(assignForm.descuento) || 0,
        aplicado: assignForm.aplicado,
      })
      setNotice('Beca asignada al estudiante para el período.')
      setAssignOpen(false)
      setAssignForm((f) => ({ ...f, student_id: '', beca_id: '' }))
      loadBenefits()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al asignar la beca')
    } finally {
      setBusy(false)
    }
  }

  async function toggle(b: Benefit) {
    setError('')
    setNotice('')
    try {
      await api.post(`/payments/benefits/${b.id}/toggle`)
      setNotice(
        `Beneficio de ${b.estudiante} ${b.aplicado ? 'pausado' : 'activado'}.`,
      )
      loadBenefits()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al actualizar el beneficio')
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      if (pendingDelete.kind === 'beca') {
        await api.delete(`/payments/scholarships/${pendingDelete.row.id}`)
        setNotice(`Convenio de beca ${pendingDelete.row.name} eliminado.`)
        setPendingDelete(null)
        loadBecas()
      } else {
        await api.delete(`/payments/benefits/${pendingDelete.row.id}`)
        setNotice(`Beneficio de ${pendingDelete.row.estudiante} eliminado.`)
        setPendingDelete(null)
        loadBenefits()
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        e.response?.data?.detail ??
          'No se pudo eliminar. Verifica que no tenga datos relacionados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}
      {error && <p className="error">{error}</p>}

      {/* Beneficios asignados */}
      <div className="toolbar">
        <h2>Beneficios asignados</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openAssign}>
            <Icon name="plus" size={16} /> Asignar beca
          </button>
        )}
      </div>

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
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => toggle(b)} title={b.aplicado ? 'Pausar' : 'Aplicar'}>
                        {b.aplicado ? (
                          <>
                            <Icon name="close" size={14} /> Pausar
                          </>
                        ) : (
                          <>
                            <Icon name="check" size={14} /> Aplicar
                          </>
                        )}
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => {
                          setDeleteError('')
                          setPendingDelete({ kind: 'beneficio', row: b })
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
      )}

      {/* Convenios de beca */}
      <div className="toolbar">
        <h2>Convenios de beca</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openBecaCreate}>
            <Icon name="plus" size={16} /> Crear convenio
          </button>
        )}
      </div>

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
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openBecaEdit(b)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => {
                          setDeleteError('')
                          setPendingDelete({ kind: 'beca', row: b })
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
      )}

      {/* Modal crear / editar convenio de beca */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo convenio de beca' : 'Editar convenio de beca'}
        description="El descuento se aplica al emitir las cuentas por cobrar del período."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleBecaSubmit} className="form-grid">
          <label>
            Nombre *
            <input
              placeholder="Ej.: Beca excelencia 50%"
              value={becaForm.name}
              onChange={(e) => updateBeca('name', e.target.value)}
              required
            />
          </label>
          <label>
            Tipo *
            <select value={becaForm.tipo} onChange={(e) => updateBeca('tipo', e.target.value)}>
              {Object.entries(TIPOS_BECA_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Valor *
            <input
              type="number"
              step="0.01"
              min="0"
              value={becaForm.valor}
              onChange={(e) => updateBeca('valor', e.target.value)}
              required
            />
          </label>
          <label>
            Vigencia hasta
            <input
              type="date"
              value={becaForm.vigencia_fin}
              onChange={(e) => updateBeca('vigencia_fin', e.target.value)}
            />
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={becaForm.is_active}
              onChange={(e) => updateBeca('is_active', e.target.checked)}
            />
            Beca activa
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Registrar beca'}
          </button>
        </form>
      </Modal>

      {/* Modal asignar beca a un estudiante */}
      <Modal
        open={assignOpen}
        title="Asignar beca a un estudiante"
        description="La asignación se registra por período y se aplica al emitir cuentas."
        onClose={() => setAssignOpen(false)}
      >
        <form onSubmit={handleAssign} className="form-grid">
          <label>
            Estudiante *
            <select
              value={assignForm.student_id}
              onChange={(e) => setAssignForm({ ...assignForm, student_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
              ))}
            </select>
          </label>
          <label>
            Período *
            <select
              value={assignForm.period_id}
              onChange={(e) => setAssignForm({ ...assignForm, period_id: e.target.value })}
              required
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Beca *
            <select
              value={assignForm.beca_id}
              onChange={(e) => setAssignForm({ ...assignForm, beca_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {becas.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({TIPOS_BECA_LABEL[b.tipo]} {b.valor})</option>
              ))}
            </select>
          </label>
          <label>
            % adicional
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={assignForm.descuento}
              onChange={(e) => setAssignForm({ ...assignForm, descuento: e.target.value })}
            />
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={assignForm.aplicado}
              onChange={(e) => setAssignForm({ ...assignForm, aplicado: e.target.checked })}
            />
            Aplicar descuento al emitir cuentas
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Asignando…' : 'Asignar beca'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete?.kind === 'beca' ? 'Eliminar convenio de beca' : 'Eliminar beneficio'}
        message={
          pendingDelete === null ? null : pendingDelete.kind === 'beca' ? (
            <>
              ¿Seguro de eliminar el convenio de beca <strong>{pendingDelete.row.name}</strong>? No
              se eliminará si está asignado a estudiantes; en ese caso desactívalo.
            </>
          ) : (
            <>
              ¿Seguro de eliminar el beneficio de <strong>{pendingDelete.row.estudiante}</strong> (
              {pendingDelete.row.beca})? Se retirará el descuento de esa matrícula.
            </>
          )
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

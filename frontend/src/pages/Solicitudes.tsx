import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
import { hasAnyPermission } from '../lib/access'

interface TipoSolicitud {
  id: number
  institution_id: number
  code: string
  name: string
  description: string | null
  requires_enrollment: boolean
  is_active: boolean
  created_at: string
}

interface Solicitud {
  id: number
  student_id: number
  student_name: string
  student_document: string | null
  tipo_id: number
  tipo_code: string | null
  tipo_name: string
  requires_enrollment: boolean
  enrollment_id: number | null
  period_name: string | null
  estado: string
  detalle: string | null
  respuesta: string | null
  fecha_solicitud: string
  fecha_resolucion: string | null
  solicitado_por_user_id: number | null
  resuelto_por_user_id: number | null
}

interface StudentLite {
  id: number
  first_name: string
  last_name: string
  document_number: string
}

const ESTADO_META: Record<string, { label: string; cls: string }> = {
  PENDIENTE: { label: 'Pendiente', cls: 'badge-warn' },
  APROBADA: { label: 'Aprobada', cls: 'badge-success' },
  ENTREGADA: { label: 'Entregada', cls: 'badge' },
  RECHAZADA: { label: 'Rechazada', cls: 'badge-danger' },
  CANCELADA: { label: 'Cancelada', cls: 'badge' },
}

function fmtFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

type ModalState = { mode: 'create' } | { mode: 'reject'; row: Solicitud } | null
type TipoModalState = { mode: 'create' } | { mode: 'edit'; row: TipoSolicitud } | null

const EMPTY_FORM = { student_id: '', tipo_id: '', detalle: '' }
const EMPTY_TIPO = { code: '', name: '', description: '', requires_enrollment: true, is_active: true }

export default function Solicitudes() {
  const { user, institution } = useAuth()
  const canManage = hasAnyPermission(user, ['solicitudes:gestionar'])
  const canCreate = hasAnyPermission(user, ['solicitudes:crear'])

  const [tab, setTab] = useState<'solicitudes' | 'tipos'>('solicitudes')
  const [items, setItems] = useState<Solicitud[]>([])
  const [tipos, setTipos] = useState<TipoSolicitud[]>([])
  const [students, setStudents] = useState<StudentLite[]>([])
  const [filtroEstado, setFiltroEstado] = useState('')
  const [filtroTipo, setFiltroTipo] = useState('')

  const [modal, setModal] = useState<ModalState>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [tipoModal, setTipoModal] = useState<TipoModalState>(null)
  const [tipoForm, setTipoForm] = useState(EMPTY_TIPO)
  const [rejectForm, setRejectForm] = useState('')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [pendingCancel, setPendingCancel] = useState<Solicitud | null>(null)
  const [pendingDeleteTipo, setPendingDeleteTipo] = useState<TipoSolicitud | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function loadSolicitudes() {
    api.get<Solicitud[]>('/solicitudes').then((res) => setItems(res.data))
  }
  function loadTipos() {
    api.get<TipoSolicitud[]>('/solicitudes/tipos').then((res) => setTipos(res.data))
  }

  useEffect(() => {
    loadSolicitudes()
    loadTipos()
    if (canManage) api.get<StudentLite[]>('/students').then((res) => setStudents(res.data))
  }, [canManage])

  const tiposVisibles = canManage ? tipos : tipos.filter((t) => t.is_active)

  function openCreate() {
    setForm(EMPTY_FORM)
    setError('')
    setModal({ mode: 'create' })
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!form.tipo_id) {
      setError('Selecciona el tipo de trámite.')
      return
    }
    if (canManage && !form.student_id) {
      setError('Selecciona el estudiante.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const payload: Record<string, unknown> = {
        tipo_id: Number(form.tipo_id),
        detalle: form.detalle.trim() || null,
      }
      if (canManage) payload.student_id = Number(form.student_id)
      await api.post('/solicitudes', payload)
      setNotice(canManage ? 'Solicitud registrada por el estudiante.' : 'Solicitud enviada correctamente.')
      setModal(null)
      loadSolicitudes()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar la solicitud')
    } finally {
      setBusy(false)
    }
  }

  async function cambiarEstado(row: Solicitud, estado: string, respuesta?: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.put(`/solicitudes/${row.id}`, {
        estado,
        respuesta: respuesta ?? row.respuesta ?? undefined,
      })
      const meta = ESTADO_META[estado]
      setNotice(`Solicitud #${row.id} ${meta?.label.toLowerCase() ?? estado} correctamente.`)
      setModal(null)
      loadSolicitudes()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'No se pudo actualizar la solicitud')
    } finally {
      setBusy(false)
    }
  }

  async function confirmCancel() {
    if (!pendingCancel) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.post(`/solicitudes/${pendingCancel.id}/cancelar`)
      setNotice(`Solicitud #${pendingCancel.id} cancelada.`)
      setPendingCancel(null)
      loadSolicitudes()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(e.response?.data?.detail ?? 'No se pudo cancelar la solicitud')
    } finally {
      setDeleteBusy(false)
    }
  }

  // ── Tipos de trámite (solo admin) ────────────────────────────────
  function openTipoCreate() {
    setTipoForm(EMPTY_TIPO)
    setError('')
    setTipoModal({ mode: 'create' })
  }

  function openTipoEdit(t: TipoSolicitud) {
    setTipoForm({
      code: t.code,
      name: t.name,
      description: t.description ?? '',
      requires_enrollment: t.requires_enrollment,
      is_active: t.is_active,
    })
    setError('')
    setTipoModal({ mode: 'edit', row: t })
  }

  async function handleTipoSubmit(e: FormEvent) {
    e.preventDefault()
    if (!tipoForm.code.trim() || !tipoForm.name.trim()) {
      setError('El código y el nombre son obligatorios.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const payload = {
        code: tipoForm.code.trim().toLowerCase().replace(/\s+/g, '-'),
        name: tipoForm.name.trim(),
        description: tipoForm.description.trim() || null,
        requires_enrollment: tipoForm.requires_enrollment,
        is_active: tipoForm.is_active,
      }
      if (tipoModal?.mode === 'edit') {
        await api.put(`/solicitudes/tipos/${tipoModal.row.id}`, payload)
        setNotice(`Tipo de trámite "${payload.name}" actualizado.`)
      } else {
        await api.post('/solicitudes/tipos', payload)
        setNotice(`Tipo de trámite "${payload.name}" creado.`)
      }
      setTipoModal(null)
      loadTipos()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al guardar el tipo de trámite')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDeleteTipo() {
    if (!pendingDeleteTipo) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/solicitudes/tipos/${pendingDeleteTipo.id}`)
      setNotice(`Tipo de trámite "${pendingDeleteTipo.name}" eliminado.`)
      setPendingDeleteTipo(null)
      loadTipos()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        e.response?.data?.detail ??
          'No se pudo eliminar. Verifica que no tenga solicitudes asociadas.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  // ── Vista imprimible de constancia ───────────────────────────────
  function openConstancia(s: Solicitud) {
    const nombre = s.student_name
    const doc = s.student_document ? `DNI N.° ${s.student_document}` : ''
    const tipo = s.tipo_name
    const inst = institution?.name ?? 'Institución Educativa'
    const folio = `SA-${String(s.id).padStart(6, '0')}`
    const hoy = fmtFecha(new Date().toISOString())
    const resuelta = fmtFecha(s.fecha_resolucion) !== '—' ? fmtFecha(s.fecha_resolucion) : hoy
    const cuerpo = [
      `El suscrito, en representación de la Secretaría Académica de <strong>${inst}</strong>,`,
      'hace constar que el(la) estudiante',
      `<strong>${nombre}</strong>`,
      doc ? `identificado(a) con ${doc},` : '',
      'ha sido atendido(a) en el trámite de',
      `<strong>${tipo}</strong>`,
      s.period_name ? `, correspondiente al período ${s.period_name}` : '',
      '.',
    ]
      .filter(Boolean)
      .join(' ')
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Constancia — ${folio}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 40px; }
  .doc { max-width: 720px; margin: 0 auto; }
  .head { text-align: center; border-bottom: 3px double #111; padding-bottom: 14px; margin-bottom: 26px; }
  .head .nombre { font-size: 20px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; }
  .head .org { font-size: 14px; margin-top: 4px; }
  h1 { text-align: center; font-size: 22px; letter-spacing: 4px; text-transform: uppercase; margin: 30px 0 6px; }
  .folio { text-align: center; font-size: 13px; margin-bottom: 28px; }
  .cuerpo { font-size: 15px; line-height: 1.9; text-align: justify; }
  .firma { display: flex; justify-content: space-between; margin-top: 90px; text-align: center; font-size: 13px; }
  .firma div { width: 42%; }
  .linea { border-top: 1px solid #111; padding-top: 8px; margin-top: 18px; }
  .foot { margin-top: 40px; font-size: 12px; color: #444; border-top: 1px solid #ccc; padding-top: 10px; display: flex; justify-content: space-between; }
  .print { display: block; margin: 30px auto 0; padding: 10px 26px; font-size: 14px; cursor: pointer; }
  @media print { .print { display: none; } body { padding: 12mm; } }
</style></head><body>
<div class="doc">
  <div class="head">
    <div class="nombre">${inst}</div>
    <div class="org">Secretaría Académica — SYS ACADEMIC</div>
  </div>
  <h1>Constancia</h1>
  <p class="folio">N.° ${folio} · Trámite: ${tipo}</p>
  <p class="cuerpo">${cuerpo} El presente trámite fue resuelto el ${resuelta}, encontrándose
  en estado <strong>${ESTADO_META[s.estado]?.label ?? s.estado}</strong>.</p>
  <div class="firma">
    <div><div class="linea">Secretaría Académica</div></div>
    <div><div class="linea">Coordinación de Trámites</div></div>
  </div>
  <div class="foot"><span>Folio: ${folio}</span><span>Emitido el ${hoy}</span></div>
  <button class="print" onclick="window.print()">Imprimir constancia</button>
</div>
</body></html>`
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html)
    w.document.close()
  }

  const filtradas = items.filter(
    (s) =>
      (!filtroEstado || s.estado === filtroEstado) &&
      (!filtroTipo || s.tipo_id === Number(filtroTipo)),
  )

  return (
    <div className="module-page">
      <PageHeader
        icon="file"
        eyebrow="Trámites académicos"
        title="Solicitudes"
        description={
          canManage
            ? 'Aprueba, rechaza y entrega los trámites solicitados por los estudiantes.'
            : 'Solicita constancias, carnés, transferencias y otros trámites académicos.'
        }
      />

      {notice && <p className="ok">{notice}</p>}
      {error && <p className="error">{error}</p>}

      {canManage && (
        <div className="tabs">
          <button className={tab === 'solicitudes' ? 'tab active' : 'tab'} onClick={() => setTab('solicitudes')}>
            Solicitudes
          </button>
          <button className={tab === 'tipos' ? 'tab active' : 'tab'} onClick={() => setTab('tipos')}>
            Tipos de trámite
          </button>
        </div>
      )}

      {tab === 'solicitudes' && (
        <>
          <div className="toolbar">
            <h2>{canManage ? 'Solicitudes recibidas' : 'Mis solicitudes'}</h2>
            {canCreate && (
              <button className="btn btn-primary" onClick={openCreate}>
                <Icon name="plus" size={16} /> {canManage ? 'Registrar solicitud' : 'Nueva solicitud'}
              </button>
            )}
          </div>

          <div className="filter-bar">
            <label>
              Estado
              <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
                <option value="">Todos</option>
                {Object.keys(ESTADO_META).map((e) => (
                  <option key={e} value={e}>{ESTADO_META[e].label}</option>
                ))}
              </select>
            </label>
            <label>
              Trámite
              <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
                <option value="">Todos</option>
                {tiposVisibles.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          </div>

          {filtradas.length === 0 ? (
            <p className="muted">No hay solicitudes{items.length === 0 ? ' todavía' : ' con esos filtros'}.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead>
                  <tr>
                    <th>N.°</th>
                    {canManage && <th>Estudiante</th>}
                    <th>Trámite</th>
                    <th>Fecha</th>
                    <th>Estado</th>
                    <th>Detalle</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((s) => (
                    <tr key={s.id}>
                      <td>#{s.id}</td>
                      {canManage && (
                        <td>
                          <strong>{s.student_name}</strong>
                          {s.student_document && <div className="muted small">{s.student_document}</div>}
                        </td>
                      )}
                      <td>
                        {s.tipo_name}
                        {s.period_name && <div className="muted small">{s.period_name}</div>}
                      </td>
                      <td>{fmtFecha(s.fecha_solicitud)}</td>
                      <td>
                        <span className={`badge ${ESTADO_META[s.estado]?.cls ?? ''}`}>
                          {ESTADO_META[s.estado]?.label ?? s.estado}
                        </span>
                      </td>
                      <td>
                        {s.detalle && <div className="small">{s.detalle}</div>}
                        {canManage && s.respuesta && (
                          <div className="muted small">Respuesta: {s.respuesta}</div>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          {canManage && s.estado === 'PENDIENTE' && (
                            <>
                              <button
                                className="btn-icon"
                                onClick={() => cambiarEstado(s, 'APROBADA')}
                                title="Aprobar"
                                disabled={busy}
                              >
                                <Icon name="check" size={14} /> Aprobar
                              </button>
                              <button
                                className="btn-icon danger"
                                onClick={() => {
                                  setRejectForm('')
                                  setError('')
                                  setModal({ mode: 'reject', row: s })
                                }}
                                title="Rechazar"
                              >
                                <Icon name="close" size={14} /> Rechazar
                              </button>
                            </>
                          )}
                          {canManage && s.estado === 'APROBADA' && (
                            <button
                              className="btn-icon"
                              onClick={() => cambiarEstado(s, 'ENTREGADA')}
                              title="Marcar como entregada"
                              disabled={busy}
                            >
                              <Icon name="check" size={14} /> Entregar
                            </button>
                          )}
                          {(s.estado === 'APROBADA' || s.estado === 'ENTREGADA') && (
                            <button className="btn-icon" onClick={() => openConstancia(s)} title="Ver constancia imprimible">
                              <Icon name="file" size={14} /> Constancia
                            </button>
                          )}
                          {!canManage && s.estado === 'PENDIENTE' && (
                            <button
                              className="btn-icon danger"
                              onClick={() => setPendingCancel(s)}
                              title="Cancelar solicitud"
                            >
                              <Icon name="trash" size={14} /> Cancelar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {canManage && tab === 'tipos' && (
        <>
          <div className="toolbar">
            <h2>Catálogo de trámites por institución</h2>
            <button className="btn btn-primary" onClick={openTipoCreate}>
              <Icon name="plus" size={16} /> Crear tipo
            </button>
          </div>
          {tipos.length === 0 ? (
            <p className="muted">Aún no hay tipos de trámite configurados.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Nombre</th>
                    <th>Descripción</th>
                    <th>Exige matrícula</th>
                    <th>Estado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {tipos.map((t) => (
                    <tr key={t.id}>
                      <td><code>{t.code}</code></td>
                      <td><strong>{t.name}</strong></td>
                      <td>{t.description ?? '—'}</td>
                      <td>{t.requires_enrollment ? 'Sí' : 'No'}</td>
                      <td>
                        {t.is_active ? (
                          <span className="badge badge-success">Activo</span>
                        ) : (
                          <span className="badge badge-warn">Inactivo</span>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button className="btn-icon" onClick={() => openTipoEdit(t)} title="Editar">
                            <Icon name="edit" size={14} /> Editar
                          </button>
                          <button
                            className="btn-icon danger"
                            onClick={() => setPendingDeleteTipo(t)}
                            title="Eliminar"
                          >
                            <Icon name="trash" size={14} /> Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Modal: nueva solicitud (estudiante o admin por el estudiante) */}
      <Modal
        open={modal?.mode === 'create'}
        title={canManage ? 'Registrar solicitud' : 'Nueva solicitud'}
        description="Indica el tipo de trámite y, si quieres, el motivo de la solicitud."
        onClose={() => setModal(null)}
        size="md"
      >
        <form onSubmit={handleCreate} className="form-grid">
          {canManage && (
            <label className="full">
              Estudiante *
              <select
                value={form.student_id}
                onChange={(e) => setForm((f) => ({ ...f, student_id: e.target.value }))}
                required
              >
                <option value="">Selecciona el estudiante…</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.last_name}, {s.first_name} — {s.document_number}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="full">
            Tipo de trámite *
            <select
              value={form.tipo_id}
              onChange={(e) => setForm((f) => ({ ...f, tipo_id: e.target.value }))}
              required
            >
              <option value="">Selecciona el trámite…</option>
              {tiposVisibles.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Motivo / detalle
            <textarea
              rows={3}
              placeholder="Ej.: Para trámite de convalidación en otra universidad…"
              value={form.detalle}
              onChange={(e) => setForm((f) => ({ ...f, detalle: e.target.value }))}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button type="submit" className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : canManage ? 'Registrar solicitud' : 'Enviar solicitud'}
          </button>
        </form>
      </Modal>

      {/* Modal: rechazo con motivo */}
      <Modal
        open={modal?.mode === 'reject'}
        title="Rechazar solicitud"
        description={modal?.mode === 'reject' ? `Trámite: ${modal.row.tipo_name}` : undefined}
        onClose={() => setModal(null)}
        size="sm"
      >
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault()
            if (modal?.mode === 'reject') cambiarEstado(modal.row, 'RECHAZADA', rejectForm.trim() || 'Solicitud rechazada.')
          }}
        >
          <p className="muted">Indica el motivo del rechazo para informar al estudiante.</p>
          <label className="full">
            Motivo del rechazo *
            <textarea
              rows={3}
              placeholder="Ej.: Falta adjuntar el documento de pago…"
              value={rejectForm}
              onChange={(e) => setRejectForm(e.target.value)}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button type="submit" className="btn btn-danger full" disabled={busy}>
            {busy ? 'Guardando…' : 'Rechazar solicitud'}
          </button>
        </form>
      </Modal>

      {/* Modal: crear / editar tipo de trámite */}
      <Modal
        open={tipoModal !== null}
        title={tipoModal?.mode === 'create' ? 'Nuevo tipo de trámite' : 'Editar tipo de trámite'}
        description="Los tipos configurados aquí son los que los estudiantes podrán solicitar."
        onClose={() => setTipoModal(null)}
        size="md"
      >
        <form onSubmit={handleTipoSubmit} className="form-grid">
          <label>
            Código *
            <input
              value={tipoForm.code}
              onChange={(e) => setTipoForm((f) => ({ ...f, code: e.target.value }))}
              placeholder="Ej.: constancia-estudios"
              required
            />
          </label>
          <label>
            Nombre *
            <input
              value={tipoForm.name}
              onChange={(e) => setTipoForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Ej.: Constancia de estudios"
              required
            />
          </label>
          <label className="full">
            Descripción
            <input
              value={tipoForm.description}
              onChange={(e) => setTipoForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Para qué se usa este trámite (opcional)"
            />
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={tipoForm.requires_enrollment}
              onChange={(e) => setTipoForm((f) => ({ ...f, requires_enrollment: e.target.checked }))}
            />
            Exige que el estudiante tenga una matrícula
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={tipoForm.is_active}
              onChange={(e) => setTipoForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            Activo (visible para los estudiantes)
          </label>
          {error && <p className="error full">{error}</p>}
          <button type="submit" className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar tipo'}
          </button>
        </form>
      </Modal>

      {/* Confirmación: cancelar solicitud (estudiante) */}
      <ConfirmDialog
        open={pendingCancel !== null}
        title="Cancelar solicitud"
        busy={deleteBusy}
        error={deleteError}
        confirmLabel="Sí, cancelar"
        busyLabel="Cancelando…"
        onCancel={() => setPendingCancel(null)}
        onConfirm={confirmCancel}
        message={
          pendingCancel ? (
            <>
              ¿Seguro de cancelar la solicitud{' '}
              <strong>#{pendingCancel.id} · {pendingCancel.tipo_name}</strong>? Esta acción no se puede deshacer.
            </>
          ) : null
        }
      />

      {/* Confirmación: eliminar tipo de trámite */}
      <ConfirmDialog
        open={pendingDeleteTipo !== null}
        title="Eliminar tipo de trámite"
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => setPendingDeleteTipo(null)}
        onConfirm={confirmDeleteTipo}
        message={
          pendingDeleteTipo ? (
            <>
              ¿Seguro de eliminar el tipo de trámite <strong>{pendingDeleteTipo.name}</strong>? No podrá eliminarse si ya tiene solicitudes asociadas.
            </>
          ) : null
        }
      />
    </div>
  )
}
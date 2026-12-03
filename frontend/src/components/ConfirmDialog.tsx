import type { ReactNode } from 'react'
import Modal from './Modal'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** Texto del botón mientras la operación está en curso. */
  busyLabel?: string
  busy?: boolean
  error?: string
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Diálogo de confirmación para acciones destructivas (Eliminar).
 * Muestra el mensaje de riesgo y un error del backend si falla la operación.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Eliminar',
  cancelLabel = 'Cancelar',
  busyLabel = 'Eliminando…',
  busy = false,
  error = '',
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={busy ? () => undefined : onCancel}
      size="sm"
      footer={
        <>
          <button className="btn" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </>
      }
    >
      <div className="modal-message">{message}</div>
      {error && <p className="error">{error}</p>}
    </Modal>
  )
}
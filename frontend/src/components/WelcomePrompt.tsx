import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTourRunner } from './GuidedTour'
import Modal from './Modal'
import Icon from './Icon'

const TOURS_KEY = 'sga.welcome.v1'

/**
 * Modal de bienvenida de primera vez: aparece la primera sesión de cada
 * usuario (se guarda en localStorage) y ofrece el recorrido guiado, el
 * centro de ayuda u omitir.
 */
export default function WelcomePrompt() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const startTour = useTourRunner()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (user && !localStorage.getItem(`${TOURS_KEY}.${user.id}`)) setOpen(true)
  }, [user])

  function dismiss(markSeen: boolean) {
    if (markSeen && user) localStorage.setItem(`${TOURS_KEY}.${user.id}`, '1')
    setOpen(false)
  }

  return (
    <Modal
      open={open}
      title="¡Bienvenido a SYS ACADEMIC!"
      description="El sistema puede enseñarse solo: una guía te acompaña paso a paso mientras lo usas."
      onClose={() => dismiss(false)}
      size="sm"
      footer={
        <>
          <button className="btn" onClick={() => dismiss(true)}>Omitir</button>
          <button className="btn" onClick={() => { dismiss(true); navigate('/ayuda') }}>
            <Icon name="help" size={15} /> Ver guías
          </button>
          <button className="btn btn-primary" onClick={() => { dismiss(true); void startTour('bienvenida') }}>
            <Icon name="sparkles" size={15} /> Comenzar recorrido
          </button>
        </>
      }
    >
      <p>
        En 5 minutos puedes aprender lo básico: el menú, tu sesión, los indicadores del Resumen
        y dónde encontrar las guías de cada módulo (crear docentes, matricular, registrar notas…).
      </p>
      <p className="muted">
        Puedes rehacer el recorrido cuando quieras desde <strong>Ayuda → Centro de ayuda</strong>.
      </p>
    </Modal>
  )
}

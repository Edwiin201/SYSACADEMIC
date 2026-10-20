import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import AccessRoute from './components/AccessRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Institucion from './pages/Institucion'
import Academico from './pages/Academico'
import Docentes from './pages/Docentes'
import Estudiantes from './pages/Estudiantes'
import Notas from './pages/Notas'
import Asistencia from './pages/Asistencia'
import Horarios from './pages/Horarios'
import Pagos from './pages/Pagos'
import Reportes from './pages/Reportes'
import Solicitudes from './pages/Solicitudes'
import Usuarios from './pages/Usuarios'
import Ayuda from './pages/Ayuda'
import Icon from './components/Icon'

export default function App() {
  const { loading } = useAuth()

  if (loading) return (
    <div className="app-loading" role="status" aria-live="polite">
      <span className="app-loading-mark"><Icon name="shield" size={26} /></span>
      <div><strong>SYS ACADEMIC</strong><span>Preparando tu espacio institucional</span></div>
      <span className="app-loading-bar" aria-hidden="true"><i /></span>
    </div>
  )

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/institucion" element={<AccessRoute anyOf={['instituciones:editar', 'instituciones:supervisar']}><Institucion /></AccessRoute>} />
          <Route path="/academico" element={<AccessRoute anyOf={['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar']}><Academico /></AccessRoute>} />
          <Route path="/docentes" element={<AccessRoute anyOf={['docentes:gestionar']}><Docentes /></AccessRoute>} />
          <Route path="/estudiantes" element={<AccessRoute anyOf={['estudiantes:gestionar', 'matriculas:gestionar']}><Estudiantes /></AccessRoute>} />
          <Route path="/notas" element={<AccessRoute anyOf={['notas:consultar', 'notas:registrar']}><Notas /></AccessRoute>} />
          <Route path="/asistencia" element={<AccessRoute anyOf={['asistencia:consultar', 'asistencia:registrar']}><Asistencia /></AccessRoute>} />
          <Route path="/horarios" element={<AccessRoute anyOf={['horarios:gestionar']}><Horarios /></AccessRoute>} />
          <Route path="/pagos" element={<AccessRoute anyOf={['finanzas:gestionar']}><Pagos /></AccessRoute>} />
          <Route path="/solicitudes" element={<AccessRoute anyOf={['solicitudes:gestionar', 'solicitudes:crear']}><Solicitudes /></AccessRoute>} />
          <Route path="/reportes" element={<AccessRoute anyOf={['reportes:consultar']}><Reportes /></AccessRoute>} />
          <Route path="/usuarios" element={<AccessRoute anyOf={['usuarios:gestionar']}><Usuarios /></AccessRoute>} />
          <Route path="/ayuda" element={<Ayuda />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

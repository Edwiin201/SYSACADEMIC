import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import api from '../services/api'
import type { InstitutionInfo } from '../lib/institution'

export interface User {
  id: number
  username: string
  email: string
  full_name: string
  role: string
  role_code: string
  permisos: string[]
  is_active: boolean
}

interface AuthContextType {
  user: User | null
  token: string | null
  institution: InstitutionInfo | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem('token'),
  )
  const [user, setUser] = useState<User | null>(null)
  const [institution, setInstitution] = useState<InstitutionInfo | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }
    api
      .get<User>('/auth/me')
      .then((me) => {
        setUser(me.data)
        // El switcher de institución solo aplica al superadmin.
        if (me.data.role_code !== 'SUPERADMIN') {
          localStorage.removeItem('active_institution_id')
        }
        return api.get<InstitutionInfo>('/institutions/current')
      })
      .then((current) => setInstitution(current?.data ?? null))
      .catch(() => {
        localStorage.removeItem('token')
        setToken(null)
      })
      .finally(() => setLoading(false))
  }, [token])

  useEffect(() => {
    function expireSession() {
      setToken(null)
      setUser(null)
      setInstitution(null)
    }
    window.addEventListener('session-expired', expireSession)
    return () => window.removeEventListener('session-expired', expireSession)
  }, [])

  async function login(username: string, password: string) {
    const res = await api.post<{ access_token: string }>('/auth/login', {
      username,
      password,
    })
    localStorage.setItem('token', res.data.access_token)
    setToken(res.data.access_token)
    const me = await api.get<User>('/auth/me')
    setUser(me.data)
    if (me.data.role_code !== 'SUPERADMIN') {
      localStorage.removeItem('active_institution_id')
    }
    const current = await api.get<InstitutionInfo>('/institutions/current').catch(() => null)
    setInstitution(current?.data ?? null)
  }

  function logout() {
    localStorage.removeItem('token')
    setToken(null)
    setUser(null)
    setInstitution(null)
  }

  return (
    <AuthContext.Provider value={{ user, token, institution, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}

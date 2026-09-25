import axios from 'axios'

// Vite redirige /api durante el desarrollo. Para producción se puede definir
// VITE_API_URL=https://api.midominio.com/api sin modificar el código.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  // Institución activa del multitenant (superadmin): se reporta en cada
  // request con X-Institution-Id. Los usuarios institucionales nunca guardan
  // esa clave.
  const institutionId = localStorage.getItem('active_institution_id')
  if (institutionId) {
    config.headers['X-Institution-Id'] = institutionId
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('token')
      window.dispatchEvent(new Event('session-expired'))
    }
    return Promise.reject(error)
  },
)

export default api

import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  timeout: 12000
})

let csrfToken = null
let csrfReady = null

export function getCsrfTokenFromCookie() {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

export function ensureCsrf() {
  if (!csrfReady) {
    csrfReady = api
      .get('/api/auth/csrf')
      .then(res => {
        csrfToken = res.data?.token || getCsrfTokenFromCookie()
        return csrfToken
      })
      .catch(e => {
        csrfReady = null
        csrfToken = null
        throw e
      })
  }
  return csrfReady
}

api.interceptors.request.use(async config => {
  const method = (config.method || '').toLowerCase()
  if (['post', 'put', 'patch', 'delete'].includes(method)) {
    const token = await ensureCsrf()
    const headerToken = token || getCsrfTokenFromCookie()
    if (headerToken && !config.headers['X-XSRF-TOKEN']) {
      config.headers['X-XSRF-TOKEN'] = headerToken
    }
  }
  return config
})

export function errorMessage(error) {
  return (
    error.response?.data?.message ||
    (error.code === 'ECONNABORTED' ? 'The server took too long to respond.' : error.message) ||
    'Something went wrong'
  )
}

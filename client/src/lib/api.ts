export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'same-origin' })
    const csrfData = await csrfResponse.json().catch(() => null)
    if (!csrfResponse.ok || !csrfData?.csrfToken)
      throw new Error('Your secure session expired. Refresh the page and try again.')
    headers.set('X-CSRF-Token', csrfData.csrfToken)
  }
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, { ...init, method, headers, credentials: 'same-origin' })
  if (response.status === 204) return undefined as T
  const payload = await response.json().catch(() => null)
  if (!response.ok)
    throw new ApiError(
      payload?.error?.message || 'We couldn’t complete that action. Please try again.',
      response.status,
      payload?.error?.code,
    )
  return payload as T
}

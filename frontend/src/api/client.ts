import type { AuditLog, BranchInfo, CredentialSuggestion, CredentialUsageResponse, MapMutationPayload, ReplaceResult, ValidationResponse, WorkflowMapResponse } from '../types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || ''
let workflowsController: AbortController | null = null

async function parseBody(res: Response) {
  const text = await res.text()
  if (!text) return null
  try { return JSON.parse(text) } catch { return text }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, credentials: 'include', headers: { 'content-type': 'application/json', ...(options.headers ?? {}) } })
  const body = await parseBody(res)
  if (!res.ok) {
    if (res.status === 401) {
      const returnTo = `${window.location.pathname}${window.location.search}`
      window.location.href = `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`
    }
    const message = typeof body === 'object' && body && 'error' in body ? (body as any).error?.message ?? `Request gagal dengan status ${res.status}` : `Request gagal dengan status ${res.status}`
    const err = new Error(message) as Error & { response?: unknown; code?: string }
    err.response = body
    err.code = typeof body === 'object' && body && 'error' in body ? (body as any).error?.code : undefined
    throw err
  }
  return body as T
}

export const api = {
  me: () => request<{ authenticated: boolean; user: null | { id: string; email: string; name: string } }>('/api/auth/me'),
  login: () => { const returnTo = `${window.location.pathname}${window.location.search}`; window.location.href = `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}` },
  logout: () => { window.location.href = '/api/auth/logout' },
  dashboard: (refresh = false) => request<any>(`/api/dashboard${refresh ? '?refresh=true' : ''}`),
  workflows: (q?: string, page = 1, limit = 20, team?: string) => {
    workflowsController?.abort()
    const controller = new AbortController()
    workflowsController = controller
    return request<any>(`/api/workflows?${new URLSearchParams({ ...(q ? { q } : {}), ...(team ? { team } : {}), page: String(page), limit: String(limit) })}`, { signal: controller.signal })
      .catch((error) => {
        if (error?.name === 'AbortError') return new Promise<any>(() => {})
        throw error
      })
  },
  mappings: (q?: string, page = 1, limit = 20, status = 'all') => request<any>(`/api/mappings?${new URLSearchParams({ ...(q ? { q } : {}), status, page: String(page), limit: String(limit) })}`),
  drafts: (status?: string, page = 1, limit = 20) => request<any>(`/api/drafts?${new URLSearchParams({ ...(status ? { status } : {}), page: String(page), limit: String(limit) })}`),
  repository: () => request<any>('/api/repository'),
  listBranches: (q?: string) => request<{ data: BranchInfo[]; pagination: { page: number; limit: number; total: number } }>(`/api/branches${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  syncBranches: (branchName?: string) => request('/api/branches/sync', { method: 'POST', body: JSON.stringify({ branchName }) }),
  getWorkflowMap: (branchName: string, workflowId: string) => request<WorkflowMapResponse>(`/api/workflow-maps/${encodeURIComponent(workflowId)}?branch=${encodeURIComponent(branchName)}&includeSubflows=true`),
  suggestions: (workflowId: string) => request<{ maps: Array<{ workflowId: string; suggestions: CredentialSuggestion[] }> }>(`/api/workflow-maps/${encodeURIComponent(workflowId)}/suggestions`),
  validateMap: (payload: MapMutationPayload) => request<ValidationResponse>('/api/workflow-maps/validate', { method: 'POST', body: JSON.stringify(payload) }),
  saveDraft: (payload: MapMutationPayload) => request<any>('/api/workflow-maps/drafts', { method: 'POST', body: JSON.stringify(payload) }),
  commit: (payload: MapMutationPayload & { commitMessage?: string }) => request<any>('/api/workflow-maps/commit', { method: 'POST', body: JSON.stringify(payload) }),
  history: (filter: { q?: string; workflowId?: string; page: number; limit: number }) => request<{ data: AuditLog[]; pagination: { page: number; limit: number; total: number } }>(`/api/audit-logs?${new URLSearchParams({ actions: 'MAP_COMMIT,MAP_CONFLICT', ...(filter.q ? { q: filter.q } : {}), ...(filter.workflowId ? { workflowId: filter.workflowId } : {}), page: String(filter.page), limit: String(filter.limit) })}`),
  credentialUsage: () => request<CredentialUsageResponse>('/api/credential-usage'),
  replaceCredential: (payload: { workflowId: string; fromCredentialId: string; toCredentialId: string }) => request<ReplaceResult>('/api/credential-usage/replace', { method: 'POST', body: JSON.stringify(payload) })
}

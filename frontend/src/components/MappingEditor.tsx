import { ArrowLeft, GitCommit, RefreshCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import type { CredentialEntry, MapItem, MapMutationPayload, ValidationIssue, ValidationResponse, WorkflowMapResponse } from '../types'
import { DiffViewer } from './DiffViewer'
import { MappingTable } from './MappingTable'

type Props = { workflowId: string; onBack: () => void }

function cleanEntries(entries: CredentialEntry[]): CredentialEntry[] {
  return entries.map((entry) => ({
    nodeName: entry.nodeName.trim(),
    credentialName: entry.credentialName.trim(),
    credentialId: entry.credentialId.trim()
  }))
}

function toEntriesById(maps: MapItem[]): Record<string, { entries: CredentialEntry[] }> {
  return Object.fromEntries(maps.map((map) => [map.workflowId, { entries: cleanEntries(map.map.entries) }]))
}

function isIncomplete(entry: CredentialEntry) {
  return !entry.nodeName || !entry.credentialName || !entry.credentialId
}

function IssueList({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {issues.map((issue, index) => <li key={index}>{issue.message}</li>)}
    </ul>
  )
}

export function MappingEditor({ workflowId, onBack }: Props) {
  const branchName = `workflow/${workflowId}`

  const [data, setData] = useState<WorkflowMapResponse | null>(null)
  const [maps, setMaps] = useState<MapItem[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [issues, setIssues] = useState<ValidationIssue[]>([])
  const [commitResult, setCommitResult] = useState<any>(null)

  function clearFeedback() {
    setMessage(null)
    setError(null)
    setIssues([])
    setCommitResult(null)
  }

  /** Hanya memuat data. Pesan tidak dihapus di sini, supaya hasil commit tetap terlihat setelah reload. */
  async function load() {
    setLoading(true)
    try {
      const result = await api.getWorkflowMap(branchName, workflowId)
      setData(result)
      setMaps(structuredClone(result.maps))
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const before = useMemo(() => toEntriesById(data?.maps ?? []), [data])
  const after = useMemo(() => toEntriesById(maps), [maps])
  const changedMaps = maps.filter((map) => JSON.stringify(before[map.workflowId]) !== JSON.stringify(after[map.workflowId]))

  function updateEntries(mapWorkflowId: string, entries: CredentialEntry[]) {
    setMaps((current) => current.map((map) => (map.workflowId === mapWorkflowId ? { ...map, map: { entries } } : map)))
  }

  async function commit() {
    if (!data || changedMaps.length === 0) return
    clearFeedback()

    if (changedMaps.some((map) => after[map.workflowId].entries.some(isIncomplete))) {
      setError('Masih ada baris yang node atau credential-nya belum dipilih.')
      return
    }

    // Hanya mapping yang berubah yang dikirim, supaya file sub-workflow lain tidak ikut dibuat.
    const payload: MapMutationPayload = {
      branchName: data.branch.branchName,
      workflowId,
      baseSha: data.branch.headSha,
      selectedSubworkflowIds: [],
      maps: changedMaps.map((map) => ({ workflowId: map.workflowId, entries: after[map.workflowId].entries }))
    }

    setLoading(true)
    try {
      const result = await api.commit(payload)
      setCommitResult(result)
      setMessage(result.status === 'no_changes' ? result.message : `Commit berhasil: ${result.commitSha}`)
      setIssues((result.validation as ValidationResponse).results)
      await load()
    } catch (err: any) {
      setError(err.message)
      if (err.code === 'VALIDATION_FAILED') setIssues((err.response.error.details as ValidationResponse).results)
    } finally {
      setLoading(false)
    }
  }

  const errors = issues.filter((issue) => issue.severity === 'error')
  const warnings = issues.filter((issue) => issue.severity === 'warning')
  const unavailableSubworkflows = data?.selectedSubworkflows.filter((item) => !item.available) ?? []

  function mapTitle(map: MapItem) {
    if (map.type === 'main') return data?.workflow.workflowName ?? map.workflowId
    const name = data?.selectedSubworkflows.find((item) => item.workflowId === map.workflowId)?.workflowName ?? map.workflowId
    return `Sub-workflow: ${name}`
  }

  return (
    <div className="space-y-6">
      <section className="cm-card p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <button className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" /> Back to Mappings
            </button>
            <h2 className="text-xl font-bold text-slate-950">{data?.workflow.workflowName ?? 'Mapping Editor'}</h2>
            <p className="font-mono text-xs text-slate-500">{branchName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="cm-btn-secondary" onClick={() => { clearFeedback(); load() }} disabled={loading}>
              <RefreshCcw className="h-4 w-4" /> Sync from repo
            </button>
            <button className="cm-btn-primary" onClick={commit} disabled={loading || changedMaps.length === 0}>
              <GitCommit className="h-4 w-4" /> Commit & Push
            </button>
          </div>
        </div>

        {message && (
          <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>
        )}
        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
            <IssueList issues={errors} />
          </div>
        )}
        {warnings.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Peringatan, tidak menghalangi commit: <IssueList issues={warnings} />
          </div>
        )}
        {data && !data.credentialsAvailable && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Daftar credential dari n8n gagal dimuat, jadi pilihan credential kosong. Cek koneksi dan API key n8n di backend.
          </div>
        )}
        {unavailableSubworkflows.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Sub-workflow ini dipanggil, tapi file-nya tidak ada di branch: {unavailableSubworkflows.map((item) => item.workflowId).join(', ')}
          </div>
        )}
      </section>

      {maps.length === 0 && loading && (
        <section className="cm-card p-5"><div className="rounded-2xl border border-slate-200 p-10 text-center text-slate-500">Loading map...</div></section>
      )}

      {maps.map((map) => (
        <section key={map.workflowId} className="cm-card p-5">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-950">{mapTitle(map)}</h3>
            <p className="font-mono text-xs text-slate-500">{map.workflowId}</p>
          </div>
          <MappingTable
            entries={map.map.entries}
            nodeOptions={map.credentialNodeOptions ?? []}
            credentials={data?.credentials ?? []}
            onChange={(entries) => updateEntries(map.workflowId, entries)}
          />
        </section>
      ))}

      {maps.length > 0 && <DiffViewer before={before} after={after} />}

      {commitResult && (
        <section className="cm-card p-5">
          <h3 className="text-base font-semibold text-slate-950">Last Commit Result</h3>
          <pre className="mt-3 max-h-96 overflow-auto rounded-2xl bg-slate-950 p-4 text-xs text-slate-100">{JSON.stringify(commitResult, null, 2)}</pre>
        </section>
      )}
    </div>
  )
}

import { ArrowLeft, ExternalLink, History, RefreshCcw, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { buildRows, cleanEntries, describeChanges, setCredential, type NodeRow } from '../lib/mapping'
import type { CredentialEntry, CredentialSuggestion, MapItem, ValidationIssue, ValidationResponse, WorkflowMapResponse } from '../types'
import { MappingTable } from './MappingTable'
import { ReviewDialog, type ReviewGroup } from './ReviewDialog'

type Props = { workflowId: string; onBack: () => void; onHistory: () => void; onDirtyChange: (dirty: boolean) => void }
type Feedback = { kind: 'success' | 'info' | 'error'; text: string; issues?: ValidationIssue[] }
/** workflowId -> nodeName -> keterangan */
type Notes = Record<string, Record<string, string>>

const FEEDBACK_STYLE = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  info: 'border-slate-200 bg-slate-50 text-slate-700',
  error: 'border-rose-200 bg-rose-50 text-rose-700'
}
const WARNING_STYLE = 'mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800'

const isFilled = (row: NodeRow) => row.status === 'ready' || row.status === 'renamed'
const isRequired = (row: NodeRow) => isFilled(row) || row.status === 'empty' || row.status === 'missing'

function reasonText(suggestion: CredentialSuggestion, credentialType: string) {
  if (suggestion.reason === 'history') return `Terisi otomatis: sama seperti di ${suggestion.workflowCount} workflow.`
  if (suggestion.reason === 'name') return 'Terisi otomatis: namanya sama dengan credential asal.'
  return `Terisi otomatis: satu-satunya credential bertipe ${credentialType}.`
}

function IssueList({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null
  return <ul className="mt-2 list-disc space-y-1 pl-5">{issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>
}

export function MappingEditor({ workflowId, onBack, onHistory, onDirtyChange }: Props) {
  const branchName = `workflow/${workflowId}`

  const [data, setData] = useState<WorkflowMapResponse | null>(null)
  const [maps, setMaps] = useState<MapItem[]>([])
  const [notes, setNotes] = useState<Notes>({})
  const [loading, setLoading] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const latestLoad = useRef(0)

  /** Hanya memuat data. Feedback tidak dihapus di sini, supaya hasil commit tetap terlihat setelah reload. */
  async function load() {
    // Hanya hasil load terakhir yang dipakai, supaya respons lama tidak menimpa pilihan user.
    const loadId = ++latestLoad.current
    setLoading(true)
    try {
      const result = await api.getWorkflowMap(branchName, workflowId)
      if (loadId !== latestLoad.current) return
      setData(result)
      setMaps(structuredClone(result.maps))
      setNotes({})
    } catch (err: any) {
      if (loadId === latestLoad.current) setFeedback({ kind: 'error', text: err.message })
    } finally {
      if (loadId === latestLoad.current) setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const views = useMemo(() => maps.map((map) => {
    const original = cleanEntries(data?.maps.find((item) => item.workflowId === map.workflowId)?.map.entries ?? [])
    const entries = cleanEntries(map.map.entries)
    const subworkflow = data?.selectedSubworkflows.find((item) => item.workflowId === map.workflowId)
    return {
      map,
      original,
      entries,
      title: map.type === 'main' ? 'Node di workflow ini' : `Sub-workflow: ${subworkflow?.workflowName ?? map.workflowId}`,
      rows: buildRows(map, data?.credentials ?? [], data?.credentialsAvailable ?? false),
      changes: describeChanges(original, entries)
    }
  }), [maps, data])

  const changedViews = views.filter((view) => view.changes.length > 0)
  const changeCount = changedViews.reduce((total, view) => total + view.changes.length, 0)
  const dirty = changeCount > 0
  const requiredRows = views.flatMap((view) => view.rows).filter(isRequired)
  const filledCount = requiredRows.filter(isFilled).length

  useEffect(() => {
    onDirtyChange(dirty)
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  useEffect(() => () => onDirtyChange(false), [])

  function updateEntries(mapWorkflowId: string, update: (entries: CredentialEntry[]) => CredentialEntry[]) {
    setMaps((current) => current.map((map) => (map.workflowId === mapWorkflowId ? { ...map, map: { entries: update(map.map.entries) } } : map)))
  }

  function select(view: (typeof views)[number], nodeName: string, credential: { id: string; name: string } | null) {
    updateEntries(view.map.workflowId, (entries) => setCredential(entries, view.original, nodeName, credential))
    setNotes((current) => {
      const { [nodeName]: _removed, ...rest } = current[view.map.workflowId] ?? {}
      return { ...current, [view.map.workflowId]: rest }
    })
  }

  async function autofill() {
    setFeedback(null)
    setLoading(true)
    try {
      const result = await api.suggestions(workflowId)
      const nextNotes: Notes = { ...notes }
      let filled = 0
      let left = 0

      for (const view of views) {
        const suggestions = result.maps.find((item) => item.workflowId === view.map.workflowId)?.suggestions ?? []
        let entries = view.map.map.entries
        const viewNotes = { ...nextNotes[view.map.workflowId] }

        // Pilihan yang sudah benar tidak disentuh. Node nonaktif juga dilewati.
        for (const row of view.rows.filter((item) => item.status === 'empty' || item.status === 'missing')) {
          const suggestion = suggestions.find((item) => item.nodeName === row.nodeName)
          if (!suggestion) { left += 1; continue }
          entries = setCredential(entries, view.original, row.nodeName, { id: suggestion.credentialId, name: suggestion.credentialName })
          viewNotes[row.nodeName] = reasonText(suggestion, row.credentialType)
          filled += 1
        }
        nextNotes[view.map.workflowId] = viewNotes
        updateEntries(view.map.workflowId, () => entries)
      }

      setNotes(nextNotes)
      setFeedback({
        kind: 'info',
        text: [
          filled > 0 ? `${filled} node terisi otomatis. Periksa dulu sebelum commit.` : 'Tidak ada node yang bisa diisi otomatis.',
          left > 0 ? `${left} node perlu dipilih manual.` : ''
        ].filter(Boolean).join(' ')
      })
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err.message })
    } finally {
      setLoading(false)
    }
  }

  async function commit() {
    if (!data) return
    setLoading(true)
    setFeedback(null)
    try {
      const result = await api.commit({
        branchName: data.branch.branchName,
        workflowId,
        baseSha: data.branch.headSha,
        selectedSubworkflowIds: [],
        // Hanya mapping yang berubah yang dikirim, supaya file sub-workflow lain tidak ikut dibuat.
        maps: changedViews.map((view) => ({ workflowId: view.map.workflowId, entries: view.entries }))
      })
      setFeedback({
        kind: 'success',
        text: result.status === 'no_changes' ? result.message : `Commit ${result.commitSha} sudah di-push ke ${result.branchName}.`,
        issues: (result.validation as ValidationResponse).results
      })
      await load()
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err.message,
        issues: err.code === 'VALIDATION_FAILED' ? (err.response.error.details as ValidationResponse).results : undefined
      })
    } finally {
      setLoading(false)
      setReviewing(false)
      window.scrollTo({ top: 0 })
    }
  }

  function reload() {
    if (dirty && !window.confirm('Perubahan yang belum di-commit akan hilang. Tetap muat ulang?')) return
    setFeedback(null)
    load()
  }

  function discard() {
    if (!data || !window.confirm(`Batalkan ${changeCount} perubahan?`)) return
    setMaps(structuredClone(data.maps))
    setNotes({})
    setFeedback(null)
  }

  const reviewGroups: ReviewGroup[] = changedViews.map((view) => ({
    workflowId: view.map.workflowId,
    title: view.map.type === 'main' ? data?.workflow.workflowName ?? workflowId : view.title,
    changes: view.changes,
    blockers: view.rows.filter((row) => row.status === 'missing' || row.status === 'orphan' || (row.status === 'unmappable' && row.entry)).map((row) => row.nodeName)
  }))

  const unfilled = views.flatMap((view) => view.rows
    .filter((row) => row.status === 'empty')
    .map((row) => (view.map.type === 'main' ? row.nodeName : `${row.nodeName} (${view.title})`)))

  const errors = feedback?.issues?.filter((issue) => issue.severity === 'error') ?? []
  const warnings = feedback?.issues?.filter((issue) => issue.severity === 'warning') ?? []
  const missingSubworkflows = data?.selectedSubworkflows.filter((item) => item.location === 'missing') ?? []
  const linkedSubworkflows = data?.selectedSubworkflows.filter((item) => item.location === 'own_branch') ?? []
  const canAutofill = Boolean(data?.credentialsAvailable) && filledCount < requiredRows.length

  return (
    <div className="space-y-6">
      <section className="cm-card p-5">
        <button className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Semua mapping
        </button>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="break-words text-xl font-bold text-slate-950">{data?.workflow.workflowName ?? 'Memuat mapping...'}</h2>
            <p className="break-all font-mono text-xs text-slate-500">{branchName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="cm-btn-secondary" onClick={onHistory}><History className="h-4 w-4" /> Riwayat</button>
            <button className="cm-btn-secondary" onClick={reload} disabled={loading}><RefreshCcw className="h-4 w-4" /> Muat ulang</button>
            <button className="cm-btn-secondary" onClick={autofill} disabled={loading || !canAutofill}><Wand2 className="h-4 w-4" /> Isi otomatis</button>
          </div>
        </div>

        {requiredRows.length > 0 && (
          <div className="mt-5 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${(filledCount / requiredRows.length) * 100}%` }} />
            </div>
            <p className="shrink-0 text-sm text-slate-600">{filledCount} dari {requiredRows.length} node siap</p>
          </div>
        )}

        {feedback && (
          <div role={feedback.kind === 'error' ? 'alert' : 'status'} className={`mt-4 rounded-xl border p-3 text-sm ${FEEDBACK_STYLE[feedback.kind]}`}>
            {feedback.text}
            <IssueList issues={errors} />
          </div>
        )}
        {warnings.length > 0 && <div className={WARNING_STYLE}>Peringatan, tidak menghalangi commit: <IssueList issues={warnings} /></div>}
        {data && !data.credentialsAvailable && (
          <div className={WARNING_STYLE}>Daftar credential dari n8n gagal dimuat, jadi pilihan credential kosong. Cek koneksi dan API key n8n di backend.</div>
        )}
        {missingSubworkflows.length > 0 && (
          <div className={WARNING_STYLE}>Sub-workflow ini dipanggil, tapi tidak ditemukan di repo: {missingSubworkflows.map((item) => item.workflowId).join(', ')}</div>
        )}
      </section>

      {views.map((view) => (
        <section key={view.map.workflowId} className="cm-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-950">{view.title}</h3>
            {view.map.type === 'subworkflow' && <p className="font-mono text-xs text-slate-500">{view.map.workflowId}</p>}
          </div>
          <MappingTable
            rows={view.rows}
            notes={notes[view.map.workflowId] ?? {}}
            disabled={loading}
            onSelect={(nodeName, credential) => select(view, nodeName, credential)}
          />
        </section>
      ))}

      {linkedSubworkflows.length > 0 && (
        <section className="cm-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-950">Sub-workflow yang dipanggil</h3>
            <p className="text-sm text-slate-500">Mapping-nya diatur di halaman masing-masing.</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {linkedSubworkflows.map((item) => (
              <li key={item.workflowId}>
                {/* Tab baru, supaya perubahan yang belum di-commit di halaman ini tidak hilang. */}
                <a href={`/mappings/${item.workflowId}`} target="_blank" rel="noopener" className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-slate-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{item.workflowName}</span>
                    <span className="block truncate font-mono text-xs text-slate-500">{item.workflowId}</span>
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" aria-label="Buka di tab baru" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dirty && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-300 bg-white px-5 py-3 shadow-lg">
          <p className="text-sm font-medium text-slate-900">{changeCount} perubahan belum di-commit</p>
          <div className="flex gap-2">
            <button className="cm-btn-secondary" onClick={discard} disabled={loading}>Batalkan</button>
            <button className="cm-btn-primary" onClick={() => setReviewing(true)} disabled={loading}>Tinjau & commit</button>
          </div>
        </div>
      )}

      {reviewing && (
        <ReviewDialog branchName={branchName} groups={reviewGroups} unfilled={unfilled} busy={loading} onCancel={() => setReviewing(false)} onConfirm={commit} />
      )}
    </div>
  )
}

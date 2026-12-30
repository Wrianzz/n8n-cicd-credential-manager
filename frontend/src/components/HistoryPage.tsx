import { ArrowRight, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { formatDate } from '../lib/format'
import { cleanEntries, describeChanges } from '../lib/mapping'
import type { AuditLog } from '../types'
import { Empty, ErrorBox, Loading, PageHeader } from './Page'

type Props = { path: string; navigate: (path: string) => void }
type Result = Awaited<ReturnType<typeof api.history>>

const LIMIT = 20

function changesOf(log: AuditLog) {
  const { before = {}, after = {} } = log.diffJson ?? {}
  return Object.keys(after).flatMap((mapWorkflowId) => (
    describeChanges(cleanEntries(before[mapWorkflowId]?.entries ?? []), cleanEntries(after[mapWorkflowId].entries))
      .map((change) => ({ ...change, key: `${mapWorkflowId}/${change.nodeName}`, subworkflowId: mapWorkflowId === log.workflowId ? null : mapWorkflowId }))
  ))
}

function HistoryItem({ log, navigate }: { log: AuditLog; navigate: Props['navigate'] }) {
  const changes = changesOf(log)
  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="text-sm text-slate-500">
        <time dateTime={log.createdAt}>{formatDate(log.createdAt)}</time>
        <p className="break-all text-xs">{log.actorEmail}</p>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <button className="break-words text-left text-sm font-medium text-slate-900 hover:underline" onClick={() => navigate(`/mappings/${log.workflowId}`)}>
            {log.workflowName ?? log.workflowId}
          </button>
          {log.commitSha && <span className="font-mono text-xs text-slate-500">{log.commitSha}</span>}
          {log.metadata?.source && <span className="cm-badge bg-slate-100 text-slate-600">{log.metadata.source === 'bulk_assign' ? 'Pasang massal' : 'Ganti massal'}</span>}
          {log.action === 'MAP_CONFLICT' && <span className="cm-badge bg-amber-50 text-amber-800">Ditolak</span>}
        </div>
        {log.action === 'MAP_CONFLICT' ? (
          <p className="mt-1 text-sm text-slate-600">Commit ditolak karena branch sudah berubah di remote.</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm text-slate-600">
            {changes.map((change) => (
              <li key={change.key} className="flex flex-wrap items-center gap-x-2">
                <span>{change.nodeName}{change.subworkflowId && ` (sub-workflow ${change.subworkflowId})`}:</span>
                <span>{change.before ?? 'Belum diisi'}</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="menjadi" />
                <span className="font-medium text-slate-900">{change.after ?? 'Dihapus dari mapping'}</span>
              </li>
            ))}
            {changes.length === 0 && <li>Hanya format atau urutan file yang berubah.</li>}
          </ul>
        )}
      </div>
    </li>
  )
}

export function HistoryPage({ path, navigate }: Props) {
  const workflowId = new URLSearchParams(path.split('?')[1] ?? '').get('workflowId') ?? undefined
  const [q, setQ] = useState('')
  const [searched, setSearched] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const latestLoad = useRef(0)

  function load() {
    const loadId = ++latestLoad.current
    setResult(null)
    setError('')
    api.history({ q: searched, workflowId, page, limit: LIMIT })
      .then((next) => { if (loadId === latestLoad.current) setResult(next) })
      .catch((err) => { if (loadId === latestLoad.current) setError(err.message) })
  }

  useEffect(load, [searched, page])

  const search = () => { setPage(1); setSearched(q.trim()) }
  const totalPages = Math.max(1, Math.ceil((result?.pagination.total ?? 0) / LIMIT))
  const isFiltered = Boolean(searched || workflowId)

  return (
    <>
      <PageHeader
        title="Riwayat"
        description="Siapa mengubah mapping apa, dan kapan."
        action={
          <div className="flex gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="cm-input pl-9 sm:w-72"
                aria-label="Cari riwayat"
                placeholder="Cari workflow atau commit..."
                value={q}
                onChange={(event) => setQ(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && search()}
              />
            </div>
            <button className="cm-btn-secondary" onClick={search}>Cari</button>
          </div>
        }
      />
      {workflowId && (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 text-sm text-slate-600">
          <span>Hanya workflow <span className="font-medium text-slate-900">{result?.data[0]?.workflowName ?? workflowId}</span></span>
          <button className="font-medium text-blue-700 hover:underline" onClick={() => navigate('/history')}>Tampilkan semua</button>
          <button className="font-medium text-blue-700 hover:underline" onClick={() => navigate(`/mappings/${workflowId}`)}>Buka mapping</button>
        </p>
      )}
      {error && <ErrorBox message={error} onRetry={load} />}
      {!result && !error && <Loading />}
      {result && (
        <section className="cm-card overflow-hidden">
          {result.data.length === 0
            ? <Empty text={isFiltered ? 'Tidak ada riwayat yang cocok.' : 'Belum ada riwayat. Pencatatan dimulai sejak fitur ini dipasang.'} />
            : <ul className="divide-y divide-slate-100">{result.data.map((log) => <HistoryItem key={log.id} log={log} navigate={navigate} />)}</ul>}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
              <p className="text-xs text-slate-500">Halaman {page} dari {totalPages}</p>
              <div className="flex gap-2">
                <button className="cm-btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
                <button className="cm-btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Berikutnya</button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  )
}

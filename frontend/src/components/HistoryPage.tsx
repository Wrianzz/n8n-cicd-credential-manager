import { MoveRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { cleanEntries, describeChanges, type MappingChange } from '../lib/mapping'
import { Link } from '../lib/navigation'
import type { AuditLog } from '../types'
import { Empty, ErrorBox, Loading, PageHeader } from './Page'

type Result = Awaited<ReturnType<typeof api.history>>

const LIMIT = 20

function changesOf(log: AuditLog) {
  const { before = {}, after = {} } = log.diffJson ?? {}
  return Object.keys(after).flatMap((mapWorkflowId) => (
    describeChanges(cleanEntries(before[mapWorkflowId]?.entries ?? []), cleanEntries(after[mapWorkflowId].entries))
      .map((change) => ({ ...change, key: `${mapWorkflowId}/${change.nodeName}`, subworkflowId: mapWorkflowId === log.workflowId ? null : mapWorkflowId }))
  ))
}

export function ChangeValue({ change }: { change: MappingChange }) {
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2">
      <span className="break-words text-muted">{change.before ?? 'Belum diisi'}</span>
      <MoveRight aria-label="menjadi" className="h-4 w-4 shrink-0 text-plum" />
      <span className="break-words">{change.after ?? 'Dihapus dari mapping'}</span>
    </span>
  )
}

export function ChangeLines({ log, limit = Infinity }: { log: AuditLog; limit?: number }) {
  if (log.action === 'MAP_CONFLICT') return <p className="text-warn">Commit ditolak karena branch sudah berubah di remote.</p>
  const changes = changesOf(log)
  if (changes.length === 0) return <p className="text-muted">Hanya format atau urutan file yang berubah.</p>
  return (
    <ul>
      {changes.slice(0, limit).map((change) => (
        <li key={change.key} className="flex flex-wrap gap-x-3">
          <span className="break-words">{change.nodeName}{change.subworkflowId && ` (sub-workflow ${change.subworkflowId})`}</span>
          <ChangeValue change={change} />
        </li>
      ))}
      {changes.length > limit && <li className="text-xs text-muted">dan {changes.length - limit} node lain</li>}
    </ul>
  )
}

function dayLabel(date: Date) {
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const daysAgo = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000)
  if (daysAgo === 0) return 'Hari ini'
  if (daysAgo === 1) return 'Kemarin'
  return date.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function groupByDay(logs: AuditLog[]) {
  const days: Array<{ label: string; logs: AuditLog[] }> = []
  for (const log of logs) {
    const label = dayLabel(new Date(log.createdAt))
    const last = days[days.length - 1]
    if (last?.label === label) last.logs.push(log)
    else days.push({ label, logs: [log] })
  }
  return days
}

function TimelineItem({ log }: { log: AuditLog }) {
  const rejected = log.action === 'MAP_CONFLICT'
  return (
    <li className="relative grid gap-x-6 pb-6 pl-7 sm:grid-cols-[4rem_minmax(0,1fr)] sm:pl-0">
      <time dateTime={log.createdAt} className="tabular-nums text-muted sm:text-right">
        {new Date(log.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
      </time>
      <span aria-hidden className={`absolute left-0 top-1 h-3 w-3 rounded-full border-[3px] sm:left-[4.75rem] sm:-translate-x-1/2 ${rejected ? 'border-warn bg-ground' : 'border-plum bg-plum'}`} />
      <div className="min-w-0 sm:pl-2">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <Link to={`/mappings/${log.workflowId}`} className="break-words text-base font-semibold hover:underline">{log.workflowName ?? log.workflowId}</Link>
          {log.metadata?.source && <span className="rounded bg-plum-soft px-2 text-xs text-plum">{log.metadata.source === 'bulk_assign' ? 'Multi-Mappings' : 'Ganti massal'}</span>}
        </p>
        <ChangeLines log={log} />
        <p className="mt-0.5 break-words text-xs text-muted">{log.actorEmail} {log.commitSha && <span className="font-mono">{log.commitSha}</span>}</p>
      </div>
    </li>
  )
}

export function HistoryPage({ path }: { path: string }) {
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

  const totalPages = Math.max(1, Math.ceil((result?.pagination.total ?? 0) / LIMIT))

  return (
    <>
      <PageHeader
        title="Riwayat"
        description="Siapa mengubah mapping apa, dan kapan."
        action={
          <form className="flex w-full gap-2" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearched(q.trim()) }}>
            <input type="search" className="field sm:w-72" aria-label="Cari riwayat" placeholder="Workflow, commit, atau email" value={q} onChange={(event) => setQ(event.target.value)} />
            <button className="btn-secondary">Cari</button>
          </form>
        }
      />
      {workflowId && (
        <p className="notice-info mb-6 flex flex-wrap items-center gap-x-4">
          <span>Hanya menampilkan <span className="font-semibold">{result?.data[0]?.workflowName ?? workflowId}</span></span>
          <Link to="/history" className="link">Tampilkan semua</Link>
          <Link to={`/mappings/${workflowId}`} className="link">Buka mapping</Link>
        </p>
      )}
      {error && <ErrorBox message={error} onRetry={load} />}
      {!result && !error && <Loading />}
      {result?.data.length === 0 && <Empty text={searched || workflowId ? 'Tidak ada riwayat yang cocok.' : 'Belum ada riwayat. Commit mapping berikutnya akan muncul di sini.'} />}
      {result && groupByDay(result.data).map((day) => (
        <section key={day.label}>
          <h2 className="sticky top-0 z-10 bg-ground py-2 text-xl">{day.label}</h2>
          <ol className="relative mt-2 before:absolute before:bottom-6 before:left-[5px] before:top-2 before:w-[2px] before:bg-line sm:before:left-[4.75rem] sm:before:-translate-x-1/2">
            {day.logs.map((log) => <TimelineItem key={log.id} log={log} />)}
          </ol>
        </section>
      ))}
      {totalPages > 1 && result && (
        <div className="flex items-center justify-between border-t border-line pt-4">
          <p className="text-muted">Halaman {page} dari {totalPages}</p>
          <div className="flex gap-2">
            <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Lebih baru</button>
            <button className="btn-secondary" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Lebih lama</button>
          </div>
        </div>
      )}
    </>
  )
}

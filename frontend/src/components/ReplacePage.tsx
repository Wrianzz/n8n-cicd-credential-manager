import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { CredentialUsage, CredentialUsageResponse } from '../types'
import { ErrorBox, Loading, PageHeader } from './Page'

type Props = { onBusyChange: (busy: boolean) => void }
type Outcome = { kind: 'running' | 'done' | 'skipped' | 'failed'; text: string; remainingErrors?: string[] }

const keyOf = (usage: CredentialUsage) => JSON.stringify([usage.credentialId, usage.credentialType])

const OUTCOME_STYLE: Record<Outcome['kind'], string> = {
  running: 'text-slate-500',
  done: 'text-emerald-700',
  skipped: 'text-slate-500',
  failed: 'text-rose-700'
}

export function ReplacePage({ onBusyChange }: Props) {
  const [data, setData] = useState<CredentialUsageResponse | null>(null)
  const [error, setError] = useState('')
  const [fromKey, setFromKey] = useState('')
  const [toId, setToId] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const [running, setRunning] = useState(false)
  const stopRequested = useRef(false)
  const [stopping, setStopping] = useState(false)

  function load() {
    setData(null)
    setError('')
    setFromKey('')
    setToId('')
    setSelected(new Set())
    setOutcomes({})
    api.credentialUsage().then(setData).catch((err) => setError(err.message))
  }
  useEffect(load, [])

  useEffect(() => {
    onBusyChange(running)
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])
  // Meninggalkan halaman menghentikan antrean setelah workflow yang sedang diproses.
  useEffect(() => { stopRequested.current = false; return () => { stopRequested.current = true; onBusyChange(false) } }, [])

  /** Yang sudah hilang dari n8n di atas, lalu yang paling banyak dipakai. */
  const usages = useMemo(() => [...(data?.usages ?? [])].sort((a, b) => (
    Number(b.existsInN8n === false) - Number(a.existsInN8n === false)
    || b.workflows.length - a.workflows.length
    || a.credentialName.localeCompare(b.credentialName)
  )), [data])
  const from = usages.find((usage) => keyOf(usage) === fromKey)
  const candidates = (data?.credentials ?? []).filter((item) => item.type === from?.credentialType && item.id !== from?.credentialId)
  const to = candidates.find((item) => item.id === toId)

  const isFinished = (workflowId: string) => outcomes[workflowId]?.kind === 'done' || outcomes[workflowId]?.kind === 'skipped'
  const pending = from?.workflows.filter((item) => !isFinished(item.workflowId)) ?? []
  const queue = pending.filter((item) => selected.has(item.workflowId))
  const count = (kind: Outcome['kind']) => Object.values(outcomes).filter((item) => item.kind === kind).length

  function chooseFrom(key: string) {
    setFromKey(key)
    setToId('')
    setOutcomes({})
    setSelected(new Set(usages.find((usage) => keyOf(usage) === key)?.workflows.map((item) => item.workflowId)))
  }

  function toggle(workflowId: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(workflowId)) next.add(workflowId)
      return next
    })
  }

  async function run() {
    if (!from || !to || queue.length === 0) return
    if (!window.confirm(`Ganti “${from.credentialName}” menjadi “${to.name}” di ${queue.length} workflow?\n\nTiap workflow langsung di-commit dan di-push.`)) return

    stopRequested.current = false
    setStopping(false)
    setRunning(true)
    for (const { workflowId } of queue) {
      if (stopRequested.current) break
      const report = (outcome: Outcome) => setOutcomes((current) => ({ ...current, [workflowId]: outcome }))
      report({ kind: 'running', text: 'Mengirim...' })
      try {
        const result = await api.replaceCredential({ workflowId, fromCredentialId: from.credentialId, toCredentialId: to.id })
        report(result.status === 'committed'
          ? { kind: 'done', text: `Berhasil, commit ${result.commitSha}`, remainingErrors: result.remainingErrors }
          : { kind: 'skipped', text: result.message ?? 'Tidak ada yang berubah.' })
      } catch (err: any) {
        const issues = err.response?.error?.details?.results?.filter((issue: any) => issue.severity === 'error').map((issue: any) => issue.message)
        report({ kind: 'failed', text: `Gagal: ${err.message}`, remainingErrors: issues })
      }
    }
    setRunning(false)
  }

  const allSelected = pending.length > 0 && queue.length === pending.length
  const hasOutcomes = Object.keys(outcomes).length > 0

  return (
    <>
      <PageHeader title="Ganti massal" description="Ganti satu credential di semua workflow yang memakainya." />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Loading />}
      {data && !data.credentialsAvailable && <ErrorBox message="Daftar credential dari n8n gagal dimuat, jadi belum bisa memilih pengganti." onRetry={load} />}
      {data && data.usages.length === 0 && <p className="cm-card p-5 text-sm text-slate-600">Belum ada mapping yang tersimpan di repo.</p>}

      {data && data.usages.length > 0 && (
        <div className="space-y-6">
          <section className="cm-card grid gap-5 p-5 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Credential sekarang
              <select className="cm-input mt-1.5 font-normal" value={fromKey} disabled={running} onChange={(event) => chooseFrom(event.target.value)}>
                <option value="">Pilih credential...</option>
                {usages.map((usage) => (
                  <option key={keyOf(usage)} value={keyOf(usage)}>
                    {usage.credentialName} · {usage.credentialType} · {usage.workflows.length} workflow{usage.existsInN8n === false ? ' · tidak ada di n8n' : ''}
                  </option>
                ))}
              </select>
              {from && <span className="mt-1 block break-all font-mono text-xs font-normal text-slate-500">ID {from.credentialId}</span>}
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Ganti menjadi
              <select className="cm-input mt-1.5 font-normal" value={toId} disabled={running || !from} onChange={(event) => { setToId(event.target.value); setOutcomes({}) }}>
                <option value="">{from && candidates.length === 0 ? `Tidak ada credential lain bertipe ${from.credentialType}` : 'Pilih pengganti...'}</option>
                {candidates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              {to && <span className="mt-1 block break-all font-mono text-xs font-normal text-slate-500">ID {to.id}</span>}
            </label>
          </section>

          {from && (
            <section className="cm-card">
              {/* Menempel di atas, supaya tombol dan progres tetap terlihat di daftar yang panjang. */}
              <div className="sticky top-0 z-10 rounded-t-2xl border-b border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <label className="flex items-center gap-3 text-sm font-medium text-slate-900">
                    <input type="checkbox" className="h-4 w-4" checked={allSelected} disabled={running || pending.length === 0}
                      onChange={() => setSelected(new Set(allSelected ? [] : pending.map((item) => item.workflowId)))} />
                    {queue.length} dari {pending.length} workflow dipilih
                  </label>
                  {running
                    ? <button className="cm-btn-secondary" disabled={stopping} onClick={() => { stopRequested.current = true; setStopping(true) }}>{stopping ? 'Menghentikan...' : 'Hentikan'}</button>
                    : <button className="cm-btn-primary" disabled={!to || queue.length === 0} onClick={run}>Ganti di {queue.length} workflow</button>}
                </div>

                <p role="status" className={hasOutcomes ? 'border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-700' : 'sr-only'}>
                  {hasOutcomes && `${running ? 'Berjalan' : 'Selesai'}: ${count('done')} berhasil, ${count('failed')} gagal${count('skipped') ? `, ${count('skipped')} dilewati` : ''}.`}
                </p>
              </div>

              <ul className="divide-y divide-slate-100">
                {from.workflows.map((workflow) => {
                  const outcome = outcomes[workflow.workflowId]
                  const name = workflow.workflowName ?? workflow.workflowId
                  return (
                    <li key={workflow.workflowId} className="flex items-start gap-3 px-5 py-4">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" aria-label={`Pilih ${name}`}
                        checked={selected.has(workflow.workflowId)} disabled={running || isFinished(workflow.workflowId)} onChange={() => toggle(workflow.workflowId)} />
                      <div className="min-w-0 flex-1">
                        {/* Tab baru, supaya hasil per workflow di halaman ini tidak hilang. */}
                        <a className="break-words text-sm font-medium text-slate-900 hover:underline" href={`/mappings/${workflow.workflowId}`} target="_blank" rel="noopener">{name}</a>
                        <p className="mt-0.5 break-words text-xs text-slate-500">
                          {workflow.nodes.map((node) => (node.subworkflowName ? `${node.nodeName} (sub-workflow ${node.subworkflowName})` : node.nodeName)).join(', ')}
                        </p>
                        {outcome && <p className={`mt-1 text-sm ${OUTCOME_STYLE[outcome.kind]}`}>{outcome.text}</p>}
                        {outcome?.remainingErrors && outcome.remainingErrors.length > 0 && (
                          <div className="mt-1 text-xs text-amber-800">
                            {outcome.kind === 'done' && 'Masih ada masalah lain di workflow ini:'}
                            <ul className="list-disc pl-4">{outcome.remainingErrors.map((text) => <li key={text}>{text}</li>)}</ul>
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { AssignableNode, AssignableResponse, AssignableWorkflow, N8nCredentialOption } from '../types'
import { ErrorBox, Loading, PageHeader } from './Page'

type Props = { onBusyChange: (busy: boolean) => void }
type Outcome = { kind: 'running' | 'done' | 'failed'; text: string; issues?: string[] }

/** Nilai filter kondisi: 'needed', 'all', atau `id:<credentialId>`. */
const NEEDED = 'needed'
const ALL = 'all'

const OUTCOME_STYLE: Record<Outcome['kind'], string> = {
  running: 'text-slate-500',
  done: 'text-emerald-700',
  failed: 'text-rose-700'
}

const nodeKey = (workflow: AssignableWorkflow, node: AssignableNode) => JSON.stringify([workflow.workflowId, node.mapWorkflowId, node.nodeName])

function countBy(values: Array<string | null>) {
  const counts = new Map<string, number>()
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

export function AssignPage({ onBusyChange }: Props) {
  const [data, setData] = useState<AssignableResponse | null>(null)
  const [error, setError] = useState('')
  const [credentialId, setCredentialId] = useState('')
  const [condition, setCondition] = useState(NEEDED)
  const [source, setSource] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  /** Node yang sudah diproses tetap ditampilkan walaupun tidak lagi cocok dengan filter. */
  const [processed, setProcessed] = useState<Set<string>>(new Set())
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const [running, setRunning] = useState(false)
  const [stopping, setStopping] = useState(false)
  const stopRequested = useRef(false)

  function resetChoices() {
    setCondition(NEEDED)
    setSource('')
    setQuery('')
    setSelected(new Set())
    setProcessed(new Set())
    setOutcomes({})
  }

  function load() {
    setData(null)
    setError('')
    resetChoices()
    api.assignableNodes().then(setData).catch((err) => setError(err.message))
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

  const credentials = useMemo(() => [...(data?.credentials ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [data])
  const credentialById = useMemo(() => new Map(credentials.map((item) => [item.id, item])), [credentials])
  const nodeCountByType = useMemo(() => new Map(countBy((data?.workflows ?? []).flatMap((item) => item.nodes.map((node) => node.credentialType)))), [data])
  const credential = credentialById.get(credentialId)

  const isMissing = (node: AssignableNode) => Boolean(node.currentId) && credentialById.get(node.currentId!)?.type !== node.credentialType
  const needsCredential = (node: AssignableNode) => !node.currentId || isMissing(node)

  /** Semua node yang tipenya cocok dengan credential terpilih. */
  const matching = useMemo(() => (credential ? data!.workflows : [])
    .map((workflow) => ({ workflow, nodes: workflow.nodes.filter((node) => node.credentialType === credential!.type) }))
    .filter((item) => item.nodes.length > 0), [data, credential])
  const allNodes = matching.flatMap(({ workflow, nodes }) => nodes.map((node) => ({ workflow, node, key: nodeKey(workflow, node) })))
  const installable = allNodes.filter(({ node }) => node.currentId !== credentialId)
  const installedCount = allNodes.length - installable.length

  const keyword = query.trim().toLowerCase()
  const matchesFilter = (workflow: AssignableWorkflow, node: AssignableNode) => {
    if (node.currentId === credentialId) return false
    if (condition === NEEDED && !needsCredential(node)) return false
    if (condition.startsWith('id:') && node.currentId !== condition.slice(3)) return false
    if (source && node.sourceName !== source) return false
    return !keyword || [workflow.workflowName, workflow.workflowId, workflow.team, node.nodeName, node.subworkflowName]
      .some((value) => value?.toLowerCase().includes(keyword))
  }

  const rank = ({ workflowId }: AssignableWorkflow) => (outcomes[workflowId]?.kind === 'failed' ? 0 : outcomes[workflowId] ? 1 : 2)
  const visible = matching
    .map(({ workflow, nodes }) => ({ workflow, nodes: nodes.filter((node) => processed.has(nodeKey(workflow, node)) || matchesFilter(workflow, node)) }))
    .filter((item) => item.nodes.length > 0)
    // Yang gagal paling atas, lalu yang sudah diproses, supaya hasilnya tidak tenggelam di daftar panjang.
    .sort((a, b) => rank(a.workflow) - rank(b.workflow))
  const selectableKeys = visible.flatMap(({ workflow, nodes }) => nodes.filter((node) => node.currentId !== credentialId).map((node) => nodeKey(workflow, node)))
  const allSelected = selectableKeys.length > 0 && selectableKeys.every((key) => selected.has(key))

  const chosen = installable.filter(({ key }) => selected.has(key))
  const chosenWorkflows = new Set(chosen.map(({ workflow }) => workflow.workflowId)).size
  const hiddenChosen = chosen.filter(({ key }) => !selectableKeys.includes(key)).length
  const currentOptions = countBy(installable.map(({ node }) => (isMissing(node) ? null : node.currentId)))
  const sourceOptions = countBy(installable.map(({ node }) => node.sourceName))
  const count = (kind: Outcome['kind']) => Object.values(outcomes).filter((item) => item.kind === kind).length
  const hasOutcomes = Object.keys(outcomes).length > 0

  function chooseCredential(id: string) {
    setCredentialId(id)
    resetChoices()
  }

  function toggle(keys: string[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      for (const key of keys) if (checked) next.add(key); else next.delete(key)
      return next
    })
  }

  function markInstalled(workflowId: string, keys: Set<string>, installed: N8nCredentialOption) {
    setData((current) => current && {
      ...current,
      workflows: current.workflows.map((workflow) => (workflow.workflowId !== workflowId ? workflow : {
        ...workflow,
        nodes: workflow.nodes.map((node) => (keys.has(nodeKey(workflow, node)) ? { ...node, currentId: installed.id, currentName: installed.name } : node))
      }))
    })
  }

  async function run() {
    if (!credential || chosen.length === 0) return
    const replacing = chosen.filter(({ node }) => !needsCredential(node)).length
    const lines = [
      `Pasang “${credential.name}” di ${chosen.length} node pada ${chosenWorkflows} workflow?`,
      ...(replacing > 0 ? [`${replacing} node sekarang memakai credential lain yang masih aktif dan akan diganti.`] : []),
      ...(hiddenChosen > 0 ? [`${hiddenChosen} node terpilih sedang tidak tampil karena filter.`] : []),
      'Tiap workflow langsung di-commit dan di-push.'
    ]
    if (!window.confirm(lines.join('\n\n'))) return

    const queue = matching
      .map(({ workflow }) => ({ workflow, items: chosen.filter((item) => item.workflow.workflowId === workflow.workflowId) }))
      .filter((item) => item.items.length > 0)

    stopRequested.current = false
    setStopping(false)
    setOutcomes({})
    setProcessed(new Set())
    setRunning(true)
    for (const { workflow: { workflowId }, items } of queue) {
      if (stopRequested.current) break
      const keys = items.map((item) => item.key)
      const report = (outcome: Outcome) => setOutcomes((current) => ({ ...current, [workflowId]: outcome }))
      setProcessed((current) => new Set([...current, ...keys]))
      report({ kind: 'running', text: 'Mengirim...' })
      try {
        const result = await api.assignCredential({
          workflowId,
          credentialId: credential.id,
          nodes: items.map(({ node }) => ({ mapWorkflowId: node.mapWorkflowId, nodeName: node.nodeName, expectedCredentialId: node.currentId }))
        })
        report({ kind: 'done', text: result.commitSha ? `Berhasil, commit ${result.commitSha}` : 'Sudah terpasang sebelumnya.', issues: result.remainingErrors })
        markInstalled(workflowId, new Set(keys), credential)
        toggle(keys, false)
      } catch (err: any) {
        const issues = err.response?.error?.details?.results?.filter((issue: any) => issue.severity === 'error').map((issue: any) => issue.message)
        report({ kind: 'failed', text: `Gagal: ${err.message}`, issues })
      }
    }
    setRunning(false)
  }

  return (
    <>
      <PageHeader
        title="Multi-Mappings"
        description="Pilih satu credential, lalu tentukan mau dipasang di node mana saja."
        action={<button className="cm-btn-secondary" onClick={load} disabled={running || (!data && !error)}>Muat ulang</button>}
      />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Loading />}
      {data && !data.credentialsAvailable && <ErrorBox message="Daftar credential dari n8n gagal dimuat. Cek koneksi dan API key n8n di backend." onRetry={load} />}

      {data?.credentialsAvailable && (
        <div className="space-y-6">
          <section className="cm-card p-5">
            <label className="block text-sm font-medium text-slate-700">
              Credential yang mau dipasang
              <select className="cm-input mt-1.5 font-normal" value={credentialId} disabled={running} onChange={(event) => chooseCredential(event.target.value)}>
                <option value="">Pilih credential...</option>
                {credentials.map((item) => (
                  <option key={item.id} value={item.id} disabled={!nodeCountByType.has(item.type)}>
                    {item.name} · {item.type}{nodeCountByType.has(item.type) ? '' : ' · tidak ada node yang cocok'}
                  </option>
                ))}
              </select>
            </label>
            {credential && (
              <p className="mt-2 text-sm text-slate-600">
                {allNodes.length} node bertipe {credential.type}, {installedCount} di antaranya sudah memakai credential ini.{' '}
                <span className="break-all font-mono text-xs text-slate-500">ID {credential.id}</span>
              </p>
            )}
          </section>

          {credential && (
            <section className="cm-card">
              <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
                <label className="block text-sm font-medium text-slate-700">
                  Kondisi sekarang
                  <select className="cm-input mt-1.5 font-normal" value={condition} disabled={running} onChange={(event) => setCondition(event.target.value)}>
                    <option value={NEEDED}>Belum diisi atau credential hilang ({installable.filter(({ node }) => needsCredential(node)).length})</option>
                    <option value={ALL}>Semua ({installable.length})</option>
                    {currentOptions.map(([id, total]) => <option key={id} value={`id:${id}`}>Memakai {credentialById.get(id)?.name} ({total})</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Credential asal
                  <select className="cm-input mt-1.5 font-normal" value={source} disabled={running} onChange={(event) => setSource(event.target.value)}>
                    <option value="">Semua</option>
                    {sourceOptions.map(([name, total]) => <option key={name} value={name}>{name} ({total})</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Cari
                  <input className="cm-input mt-1.5 font-normal" placeholder="Workflow, node, atau tim" value={query} disabled={running} onChange={(event) => setQuery(event.target.value)} />
                </label>
              </div>

              {/* Menempel di atas, supaya tombol dan progres tetap terlihat di daftar yang panjang. */}
              <div className="sticky top-0 z-10 border-y border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <label className="flex items-center gap-3 text-sm font-medium text-slate-900">
                    <input type="checkbox" className="h-4 w-4" checked={allSelected} disabled={running || selectableKeys.length === 0} onChange={() => toggle(selectableKeys, !allSelected)} />
                    Pilih semua yang tampil ({selectableKeys.length})
                  </label>
                  {running
                    ? <button className="cm-btn-secondary" disabled={stopping} onClick={() => { stopRequested.current = true; setStopping(true) }}>{stopping ? 'Menghentikan...' : 'Hentikan'}</button>
                    : <button className="cm-btn-primary" disabled={chosen.length === 0} onClick={run}>
                        {chosen.length === 0 ? 'Pasang' : `Pasang di ${chosen.length} node, ${chosenWorkflows} workflow`}
                      </button>}
                </div>
                <p role="status" className={hasOutcomes ? 'border-t border-slate-200 bg-slate-50 px-5 py-2 text-sm text-slate-700' : 'sr-only'}>
                  {hasOutcomes && `${running ? 'Berjalan' : 'Selesai'}: ${count('done')} workflow berhasil, ${count('failed')} gagal.`}
                </p>
              </div>

              {visible.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">Tidak ada node yang cocok dengan filter ini.</p>}
              <ul className="divide-y divide-slate-100">
                {visible.map(({ workflow, nodes }) => {
                  const outcome = outcomes[workflow.workflowId]
                  return (
                    <li key={workflow.workflowId} className="px-5 py-4">
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        {/* Tab baru, supaya pilihan dan hasil di halaman ini tidak hilang. */}
                        <a className="break-words text-sm font-medium text-slate-900 hover:underline" href={`/mappings/${workflow.workflowId}`} target="_blank" rel="noopener">{workflow.workflowName ?? workflow.workflowId}</a>
                        {workflow.team && <span className="text-xs text-slate-500">{workflow.team}</span>}
                      </p>
                      <ul className="mt-1">
                        {nodes.map((node) => {
                          const key = nodeKey(workflow, node)
                          const installed = node.currentId === credentialId
                          return (
                            <li key={key}>
                              <label className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 py-1.5 text-sm md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1fr)]">
                                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={installed || selected.has(key)} disabled={running || installed} onChange={(event) => toggle([key], event.target.checked)} />
                                <span className="break-words text-slate-800">
                                  {node.nodeName}
                                  <span className="text-xs text-slate-500">
                                    {node.subworkflowName && ` · sub-workflow ${node.subworkflowName}`}
                                    {node.sourceName && ` · asalnya ${node.sourceName}`}
                                  </span>
                                </span>
                                <span className={`col-start-2 break-words text-xs md:col-start-3 md:text-right md:text-sm ${installed ? 'text-emerald-700' : isMissing(node) ? 'text-rose-700' : node.currentId ? 'text-slate-600' : 'text-amber-800'}`}>
                                  {installed ? 'Terpasang' : !node.currentId ? 'Belum diisi' : isMissing(node) ? `${node.currentName} (hilang)` : node.currentName}
                                </span>
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                      {outcome && <p className={`mt-1 text-sm ${OUTCOME_STYLE[outcome.kind]}`}>{outcome.text}</p>}
                      {outcome?.issues && outcome.issues.length > 0 && (
                        <div className="mt-1 text-xs text-amber-800">
                          {outcome.kind === 'done' && 'Masih ada masalah lain di workflow ini:'}
                          <ul className="list-disc pl-4">{outcome.issues.map((text) => <li key={text}>{text}</li>)}</ul>
                        </div>
                      )}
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

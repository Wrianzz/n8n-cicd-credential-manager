import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { useConfirm } from '../lib/confirm'
import type { AssignableNode, AssignableResponse, AssignableWorkflow, N8nCredentialOption } from '../types'
import { CredentialPicker } from './CredentialPicker'
import { Empty, ErrorBox, Loading, PageHeader } from './Page'
import { Socket } from './Wire'

type Props = { onBusyChange: (busy: boolean) => void }
type Outcome = { kind: 'running' | 'done' | 'failed'; text: string; issues?: string[] }

/** Nilai filter kondisi: 'needed', 'all', atau `id:<credentialId>`. */
const NEEDED = 'needed'
const ALL = 'all'

const OUTCOME_STYLE: Record<Outcome['kind'], string> = {
  running: 'text-muted',
  done: 'text-ok',
  failed: 'text-bad'
}

const nodeKey = (workflow: AssignableWorkflow, node: AssignableNode) => JSON.stringify([workflow.workflowId, node.mapWorkflowId, node.nodeName])

function countBy(values: Array<string | null>) {
  const counts = new Map<string, number>()
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
}

export function AssignPage({ onBusyChange }: Props) {
  const confirm = useConfirm()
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

  const needCountByType = useMemo(() => new Map(countBy((data?.workflows ?? []).flatMap((item) => item.nodes.filter(needsCredential).map((node) => node.credentialType)))), [data])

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
    const confirmed = await confirm({
      title: `Pasang “${credential.name}” di ${chosen.length} node?`,
      body: (
        <>
          <p>Mencakup {chosenWorkflows} workflow. Tiap workflow langsung di-commit dan di-push.</p>
          {replacing > 0 && <p className="notice-warn text-ink">{replacing} node sekarang memakai credential lain yang masih aktif, dan akan diganti.</p>}
          {hiddenChosen > 0 && <p className="notice-info text-ink">{hiddenChosen} node terpilih sedang tidak tampil karena filter.</p>}
        </>
      ),
      confirmLabel: 'Pasang dan push'
    })
    if (!confirmed) return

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

  if (!data) return <><PageHeader title="Multi-Mappings" />{error ? <ErrorBox message={error} onRetry={load} /> : <Loading text="Membaca node di semua workflow..." />}</>

  return (
    <>
      <PageHeader
        title="Multi-Mappings"
        description="Pilih satu credential, lalu tentukan mau dipasang di node mana saja."
        action={<button className="btn-secondary" onClick={load} disabled={running}>Muat ulang</button>}
      />
      {!data.credentialsAvailable && <ErrorBox message="Daftar credential dari n8n gagal dimuat. Cek koneksi dan API key n8n di backend." onRetry={load} />}

      {data.credentialsAvailable && (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <CredentialPicker credentials={credentials} selectedId={credentialId} nodeCounts={nodeCountByType} needCounts={needCountByType} disabled={running} onSelect={chooseCredential} />

          {!credential && (
            <div className="rounded-md border-2 border-dashed border-edge px-6 py-16 text-center text-muted max-lg:hidden">
              Pilih credential di sebelah kiri. Node yang tipenya cocok akan muncul di sini.
            </div>
          )}

          {credential && (
            <section className="panel min-w-0">
              <div className="px-5 pt-4">
                <h2 className="break-words text-xl">{credential.name}</h2>
                <p className="text-muted">
                  {allNodes.length} node bertipe {credential.type}, {installedCount} sudah memakai credential ini. <span className="break-all font-mono text-xs">{credential.id}</span>
                </p>
              </div>
              <div className="grid gap-4 px-5 py-4 md:grid-cols-3">
                <label className="block font-semibold">
                  Kondisi sekarang
                  <select className="field mt-1 font-normal" value={condition} disabled={running} onChange={(event) => setCondition(event.target.value)}>
                    <option value={NEEDED}>Belum diisi atau hilang ({installable.filter(({ node }) => needsCredential(node)).length})</option>
                    <option value={ALL}>Semua ({installable.length})</option>
                    {currentOptions.map(([id, total]) => <option key={id} value={`id:${id}`}>Memakai {credentialById.get(id)?.name} ({total})</option>)}
                  </select>
                </label>
                <label className="block font-semibold">
                  Credential asal
                  <select className="field mt-1 font-normal" value={source} disabled={running} onChange={(event) => setSource(event.target.value)}>
                    <option value="">Semua</option>
                    {sourceOptions.map(([name, total]) => <option key={name} value={name}>{name} ({total})</option>)}
                  </select>
                </label>
                <label className="block font-semibold">
                  Cari
                  <input type="search" className="field mt-1 font-normal" placeholder="Workflow, node, atau tim" value={query} disabled={running} onChange={(event) => setQuery(event.target.value)} />
                </label>
              </div>

              {/* Menempel di atas, supaya tombol dan progres tetap terlihat di daftar yang panjang. */}
              <div className="sticky top-0 z-10 border-y border-line bg-raised">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
                  <label className="flex items-center gap-3 font-semibold">
                    <input type="checkbox" className="h-4 w-4" checked={allSelected} disabled={running || selectableKeys.length === 0} onChange={() => toggle(selectableKeys, !allSelected)} />
                    Pilih semua yang tampil ({selectableKeys.length})
                  </label>
                  {running
                    ? <button className="btn-secondary" disabled={stopping} onClick={() => { stopRequested.current = true; setStopping(true) }}>{stopping ? 'Menghentikan...' : 'Hentikan'}</button>
                    : <button className="btn-primary" disabled={chosen.length === 0} onClick={run}>
                        {chosen.length === 0 ? 'Pasang' : `Pasang di ${chosen.length} node, ${chosenWorkflows} workflow`}
                      </button>}
                </div>
                <p role="status" className={hasOutcomes ? 'border-t border-line bg-panel px-5 py-2' : 'sr-only'}>
                  {hasOutcomes && `${running ? 'Berjalan' : 'Selesai'}: ${count('done')} workflow berhasil, ${count('failed')} gagal.`}
                </p>
              </div>

              {visible.length === 0 && <Empty text="Tidak ada node yang cocok dengan filter ini." />}
              <ul className="divide-y divide-line">
                {visible.map(({ workflow, nodes }) => {
                  const outcome = outcomes[workflow.workflowId]
                  return (
                    <li key={workflow.workflowId} className="px-5 py-3">
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        {/* Tab baru, supaya pilihan dan hasil di halaman ini tidak hilang. */}
                        <a className="break-words font-semibold hover:underline" href={`/mappings/${workflow.workflowId}`} target="_blank" rel="noopener">{workflow.workflowName ?? workflow.workflowId}</a>
                        {workflow.team && <span className="text-xs text-muted">{workflow.team}</span>}
                      </p>
                      <ul className="mt-0.5">
                        {nodes.map((node) => {
                          const key = nodeKey(workflow, node)
                          const installed = node.currentId === credentialId
                          const broken = isMissing(node)
                          return (
                            <li key={key}>
                              <label className="-mx-2 grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3 rounded px-2 py-1.5 hover:bg-raised/60 md:grid-cols-[1rem_minmax(0,1fr)_minmax(0,14rem)]">
                                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={installed || selected.has(key)} disabled={running || installed} onChange={(event) => toggle([key], event.target.checked)} />
                                <span className="break-words">
                                  {node.nodeName}{' '}
                                  <span className="text-xs text-muted">
                                    {[node.subworkflowName && `di sub-workflow ${node.subworkflowName}`, node.sourceName && `asalnya ${node.sourceName}`].filter(Boolean).join(', ')}
                                  </span>
                                </span>
                                <span className="col-start-2 flex items-start gap-2 text-xs md:col-start-3 md:text-sm">
                                  <span className="mt-0.5"><Socket kind={broken ? 'broken' : node.currentId ? 'complete' : 'empty'} size={13} /></span>
                                  <span className="min-w-0 break-words">{installed ? 'Terpasang' : !node.currentId ? 'Belum diisi' : broken ? `${node.currentName} (hilang)` : node.currentName}</span>
                                </span>
                              </label>
                            </li>
                          )
                        })}
                      </ul>
                      {outcome && <p className={`mt-1 font-semibold ${OUTCOME_STYLE[outcome.kind]}`}>{outcome.text}</p>}
                      {outcome?.issues && outcome.issues.length > 0 && (
                        <div className="mt-1 text-xs text-warn">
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

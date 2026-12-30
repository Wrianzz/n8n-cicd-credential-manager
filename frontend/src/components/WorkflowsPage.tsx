import { ChevronRight, Search } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigation } from '../lib/navigation'
import { countByStatus, nameOf, NO_TEAM, STATUS_LABEL, STATUS_ORDER, teamOf, useOverview } from '../lib/overview'
import type { WorkflowSummary } from '../types'
import { describeNeeds } from './DashboardPage'
import { Empty, ErrorBox, Loading, PageHeader } from './Page'
import { Socket } from './Wire'

type Folder = { path: string; name: string; count: number; needsWork: boolean; children: Folder[] }
type Filters = { q: string; team: string; status: string }

const MAX_SOCKETS = 14

/** Folder lengkap sebuah workflow; segmen pertamanya adalah tim. */
const folderOf = (workflow: WorkflowSummary) => workflow.folderPath?.split('/').map((part) => part.trim()).filter(Boolean).join('/') || teamOf(workflow)
const isInside = (folder: string, parent: string) => folder === parent || folder.startsWith(`${parent}/`)
const needsWork = (workflow: WorkflowSummary) => workflow.status === 'broken' || workflow.status === 'incomplete'

function buildFolders(workflows: WorkflowSummary[]): Folder[] {
  const root: Folder = { path: '', name: '', count: 0, needsWork: false, children: [] }
  for (const workflow of workflows) {
    let current = root
    for (const name of folderOf(workflow).split('/')) {
      let child = current.children.find((item) => item.name === name)
      if (!child) {
        child = { path: current.path ? `${current.path}/${name}` : name, name, count: 0, needsWork: false, children: [] }
        current.children.push(child)
      }
      child.count += 1
      child.needsWork ||= needsWork(workflow)
      current = child
    }
  }
  const sort = (folders: Folder[]) => {
    folders.sort((a, b) => Number(a.path === NO_TEAM) - Number(b.path === NO_TEAM) || a.name.localeCompare(b.name))
    folders.forEach((folder) => sort(folder.children))
    return folders
  }
  return sort(root.children)
}

function FolderTree({ folders, selected, onSelect, depth = 0 }: { folders: Folder[]; selected: string; onSelect: (path: string) => void; depth?: number }) {
  return (
    <ul>
      {folders.map((folder) => {
        const open = selected !== '' && isInside(selected, folder.path)
        const active = selected === folder.path
        return (
          <li key={folder.path}>
            <button onClick={() => onSelect(folder.path)} aria-current={active || undefined} aria-expanded={folder.children.length > 0 ? open : undefined}
              style={{ paddingLeft: `${0.5 + depth * 0.9}rem` }}
              className={`flex w-full items-center gap-1.5 rounded py-1.5 pr-2 text-left ${active ? 'bg-accent font-semibold text-accent-ink' : 'hover:bg-raised'}`}>
              <ChevronRight aria-hidden className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-90' : ''} ${folder.children.length ? '' : 'invisible'}`} />
              <span className="min-w-0 flex-1 break-words">{folder.name}</span>
              <span className={`text-xs ${active ? 'text-accent-ink/70' : 'text-muted'}`}>{folder.count}</span>
            </button>
            {open && folder.children.length > 0 && <FolderTree folders={folder.children} selected={selected} onSelect={onSelect} depth={depth + 1} />}
          </li>
        )
      })}
    </ul>
  )
}

function flatten(folders: Folder[], depth = 0): Array<{ folder: Folder; depth: number }> {
  return folders.flatMap((folder) => [{ folder, depth }, ...flatten(folder.children, depth + 1)])
}

function WorkflowRow({ workflow, showFolder }: { workflow: WorkflowSummary; showFolder: boolean }) {
  const sockets = [
    ...Array<'broken'>(workflow.missing).fill('broken'),
    ...Array<'empty'>(workflow.empty).fill('empty'),
    ...Array<'complete'>(workflow.ready).fill('complete')
  ]
  return (
    <li>
      <Link to={`/mappings/${workflow.workflowId}`} className="grid gap-x-6 gap-y-1.5 px-5 py-3 hover:bg-raised sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-center">
        <span className="min-w-0">
          <span className="block break-words font-semibold">{nameOf(workflow)}</span>
          <span className="flex flex-wrap gap-x-3 text-xs text-muted">{showFolder && <span className="break-words">{folderOf(workflow).split('/').join(' / ')}</span>}<span className="font-mono text-[0.75rem]">{workflow.workflowId}</span></span>
        </span>
        <span>
          <span className="flex items-center gap-1">
            {sockets.slice(0, MAX_SOCKETS).map((kind, index) => <Socket key={index} kind={kind} size={11} />)}
            {sockets.length > MAX_SOCKETS && <span className="text-xs text-muted">+{sockets.length - MAX_SOCKETS}</span>}
          </span>
          <span className={`text-xs ${workflow.status === 'broken' ? 'text-bad' : workflow.status === 'incomplete' ? 'text-warn' : 'text-muted'}`}>
            {workflow.status === 'complete' ? `${workflow.ready} node siap` : describeNeeds(workflow)}
          </span>
        </span>
      </Link>
    </li>
  )
}

export function WorkflowsPage({ path }: { path: string }) {
  const { replace } = useNavigation()
  const { data, error, reload } = useOverview()

  // Filter disimpan di URL, jadi tombol Back dari editor kembali ke daftar yang sama.
  const params = new URLSearchParams(path.split('?')[1] ?? '')
  const filters: Filters = { q: params.get('q') ?? '', team: params.get('team') ?? '', status: params.get('status') ?? '' }
  function update(next: Partial<Filters>) {
    const entries = Object.entries({ ...filters, ...next }).filter(([, value]) => value)
    replace(`/workflows${entries.length ? `?${new URLSearchParams(entries)}` : ''}`)
  }

  const folders = useMemo(() => buildFolders(data?.workflows ?? []), [data])
  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />

  const keyword = filters.q.trim().toLowerCase()
  const inScope = data.workflows.filter((workflow) => (
    (!filters.team || isInside(folderOf(workflow), filters.team))
    && (!keyword || [nameOf(workflow), workflow.workflowId, workflow.folderPath].some((value) => value?.toLowerCase().includes(keyword)))
  ))
  const counts = countByStatus(inScope)
  const attention = counts.broken + counts.incomplete
  const rows = inScope
    .filter((workflow) => !filters.status || (filters.status === 'attention' ? needsWork(workflow) : workflow.status === filters.status))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
  const tabs = [
    { value: '', label: 'Semua', count: inScope.length },
    { value: 'attention', label: 'Perlu ditangani', count: attention },
    ...STATUS_ORDER.map((status) => ({ value: status as string, label: STATUS_LABEL[status], count: counts[status] }))
  ]

  return (
    <>
      <PageHeader title="Workflows" description="Pilih workflow untuk mengatur credential tiap node-nya." />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Tim dan folder" className="max-lg:hidden">
          <button onClick={() => update({ team: '' })} aria-current={!filters.team || undefined}
            className={`mb-1 flex w-full items-center justify-between rounded px-3 py-1.5 text-left ${filters.team ? 'hover:bg-raised' : 'bg-accent font-semibold text-accent-ink'}`}>
            Semua tim <span className={`text-xs ${filters.team ? 'text-muted' : 'text-accent-ink/70'}`}>{data.workflows.length}</span>
          </button>
          <FolderTree folders={folders} selected={filters.team} onSelect={(team) => update({ team })} />
        </nav>
        <select aria-label="Tim dan folder" className="field lg:hidden" value={filters.team} onChange={(event) => update({ team: event.target.value })}>
          <option value="">Semua tim ({data.workflows.length})</option>
          {flatten(folders).map(({ folder, depth }) => <option key={folder.path} value={folder.path}>{'\u00a0\u00a0'.repeat(depth)}{folder.name} ({folder.count})</option>)}
        </select>

        <section className="panel min-w-0">
          <div className="relative border-b border-line">
            <Search aria-hidden className="pointer-events-none absolute left-5 top-3.5 h-5 w-5 text-muted" />
            <input type="search" aria-label="Cari workflow" placeholder="Cari nama, ID, atau folder" value={filters.q} onChange={(event) => update({ q: event.target.value })}
              className="w-full rounded-t-md bg-transparent py-3 pl-12 pr-5 text-base placeholder:text-muted focus-visible:outline-offset-[-2px]" />
          </div>
          <div className="flex gap-x-5 overflow-x-auto border-b border-line px-5">
            {tabs.map((tab) => (
              <button key={tab.value} aria-pressed={filters.status === tab.value} onClick={() => update({ status: tab.value })}
                className={`shrink-0 whitespace-nowrap border-b-[3px] py-2.5 focus-visible:outline-offset-[-2px] ${filters.status === tab.value ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
                {tab.label} {tab.count}
              </button>
            ))}
          </div>
          {rows.length === 0
            ? <Empty text="Tidak ada workflow yang cocok. Ubah kata kunci atau filternya." />
            : <ul className="divide-y divide-line">{rows.map((workflow) => <WorkflowRow key={workflow.workflowId} workflow={workflow} showFolder={folderOf(workflow) !== filters.team} />)}</ul>}
        </section>
      </div>
    </>
  )
}

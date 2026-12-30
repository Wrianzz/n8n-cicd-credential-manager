import { ListTree, Search, Table2 } from 'lucide-react'
import { useMemo } from 'react'
import { allWorkflows, buildFolders, flattenFolders, folderOf, isInside, needsWork, type Folder } from '../lib/folders'
import { Link, useNavigation } from '../lib/navigation'
import { countByStatus, nameOf, STATUS_LABEL, STATUS_ORDER, useOverview } from '../lib/overview'
import type { WorkflowStatus } from '../types'
import { FILL, STACK_ORDER } from './Charts'
import { Empty, ErrorBox, Loading, PageHeader } from './Page'
import { ALL_ROWS, PAGE_SIZES, Pagination, WorkflowTable } from './WorkflowTable'
import { WorkflowMap } from './WorkflowMap'

/** Disimpan di URL, jadi tombol Back dari editor kembali ke tampilan yang sama. */
type Filters = { q: string; team: string; status: string; view: string; page: string }

const DEFAULT_SIZE = 20
const SIZE_KEY = 'workflows.pageSize'

function savedPageSize() {
  try {
    const saved = Number(localStorage.getItem(SIZE_KEY) ?? DEFAULT_SIZE)
    return [...PAGE_SIZES, ALL_ROWS].some((size) => size === saved) ? saved : DEFAULT_SIZE
  } catch { return DEFAULT_SIZE }
}

function describeTeam(counts: Record<WorkflowStatus, number>) {
  const parts = [
    counts.broken > 0 && `${counts.broken} bermasalah`,
    counts.incomplete > 0 && `${counts.incomplete} belum lengkap`
  ].filter(Boolean)
  if (parts.length > 0) return parts.join(', ')
  return counts.complete > 0 ? 'Semua mapping lengkap' : 'Tidak ada yang butuh credential'
}

function TeamCard({ team }: { team: Folder }) {
  const workflows = allWorkflows(team)
  const counts = countByStatus(workflows)
  const folderCount = flattenFolders(team.children).length
  const active = workflows.filter((workflow) => workflow.active).length
  const attention = counts.broken ? 'text-bad' : counts.incomplete ? 'text-warn' : 'text-muted'

  return (
    <Link to={`/workflows?${new URLSearchParams({ team: team.path })}`} className="panel flex flex-col p-5 transition-colors hover:border-muted hover:bg-raised">
      <span className="flex items-start justify-between gap-4">
        <span className="break-words font-label text-xl font-semibold leading-tight">{team.name}</span>
        <span className="font-label text-3xl font-semibold leading-none tabular-nums">{workflows.length}</span>
      </span>
      <span className="mt-1 text-xs text-muted">{active} aktif{folderCount > 0 && `, ${folderCount} folder`}</span>
      <span aria-hidden className="mt-5 flex h-2 gap-px">
        {STACK_ORDER.map((status) => counts[status] > 0 && <span key={status} className={FILL[status]} style={{ flexGrow: counts[status] }} />)}
      </span>
      <span className={`mt-2 text-xs ${attention}`}>{describeTeam(counts)}</span>
    </Link>
  )
}

function SearchField({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (value: string) => void }) {
  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-2.5 h-5 w-5 text-muted" />
      <input type="search" className="field py-2.5 pl-11 text-base" aria-label={placeholder} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}

function ViewToggle({ view, onChange }: { view: string; onChange: (view: string) => void }) {
  return (
    <div role="group" aria-label="Tampilan" className="flex rounded border border-edge p-0.5">
      {[{ value: '', label: 'Tabel', icon: Table2 }, { value: 'map', label: 'Peta', icon: ListTree }].map(({ value, label, icon: Icon }) => (
        <button key={value} aria-pressed={view === value} onClick={() => onChange(value)}
          className={`flex items-center gap-2 rounded-sm px-3 py-1.5 font-semibold ${view === value ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'}`}>
          <Icon aria-hidden className="h-4 w-4" /> {label}
        </button>
      ))}
    </div>
  )
}

export function WorkflowsPage({ path }: { path: string }) {
  const { replace } = useNavigation()
  const { data, error, reload } = useOverview()

  const params = new URLSearchParams(path.split('?')[1] ?? '')
  const read = (key: keyof Filters) => params.get(key) ?? ''
  const filters: Filters = { q: read('q'), team: read('team'), status: read('status'), view: read('view'), page: read('page') }
  const size = params.has('size') ? Number(params.get('size')) : savedPageSize()

  function update(next: Partial<Filters> & { size?: number }) {
    // Mengubah filter atau ukuran halaman selalu kembali ke halaman pertama.
    const merged = { ...filters, page: '', size: params.get('size') ?? '', ...next }
    const entries = Object.entries(merged).map(([key, value]) => [key, String(value)]).filter(([, value]) => value !== '')
    replace(`/workflows${entries.length ? `?${new URLSearchParams(entries)}` : ''}`)
  }
  function changeSize(next: number) {
    try { localStorage.setItem(SIZE_KEY, String(next)) } catch { /* cukup diingat di URL */ }
    update({ size: next })
  }

  const teams = useMemo(() => buildFolders(data?.workflows ?? []), [data])
  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />

  const keyword = filters.q.trim().toLowerCase()
  const showTeams = !filters.team && !filters.status && !keyword
  const teamName = filters.team.split('/')[0]
  const team = teams.find((item) => item.path === teamName)
  const inScope = data.workflows.filter((workflow) => (
    (!filters.team || isInside(folderOf(workflow), filters.team))
    && (!keyword || [nameOf(workflow), workflow.workflowId, workflow.folderPath].some((value) => value?.toLowerCase().includes(keyword)))
  ))
  const counts = countByStatus(inScope)
  const rows = inScope
    .filter((workflow) => !filters.status || (filters.status === 'attention' ? needsWork(workflow) : workflow.status === filters.status))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
  const tabs = [
    { value: '', label: 'Semua', count: inScope.length },
    { value: 'attention', label: 'Perlu ditangani', count: counts.broken + counts.incomplete },
    ...STATUS_ORDER.map((status) => ({ value: status as string, label: STATUS_LABEL[status], count: counts[status] }))
  ]

  const isMap = Boolean(team) && filters.view === 'map'
  const pageCount = size === ALL_ROWS ? 1 : Math.max(1, Math.ceil(rows.length / size))
  const page = Math.min(Math.max(1, Number(filters.page) || 1), pageCount)
  const visible = size === ALL_ROWS ? rows : rows.slice((page - 1) * size, page * size)
  const mapRoot = isMap ? buildFolders(rows)[0] : undefined
  const folders = team ? flattenFolders(team.children) : []

  function renderScopeSelect() {
    if (!team) {
      return (
        <select aria-label="Tim" className="field" value="" onChange={(event) => update({ team: event.target.value })}>
          <option value="">Semua tim</option>
          {teams.map((item) => <option key={item.path} value={item.path}>{item.name}</option>)}
        </select>
      )
    }
    if (folders.length === 0) return null
    return (
      <select aria-label="Folder" className="field" value={filters.team} onChange={(event) => update({ team: event.target.value })}>
        <option value={team.path}>Semua folder</option>
        {folders.map(({ folder, depth }) => <option key={folder.path} value={folder.path}>{'\u00a0\u00a0\u00a0'.repeat(depth)}{folder.name} ({allWorkflows(folder).length})</option>)}
      </select>
    )
  }

  return (
    <>
      {!showTeams && <p key="back" className="mb-2"><Link to="/workflows" className="text-muted hover:text-ink hover:underline">Semua tim</Link></p>}
      {showTeams
        ? <PageHeader key="header" title="Workflows" description={`${data.workflows.length} workflow di ${teams.length} tim.`} />
        : (
          <PageHeader
            key="header"
            title={team?.name ?? (filters.team || 'Semua tim')}
            description={`${team ? allWorkflows(team).length : data.workflows.length} workflow. Pilih salah satu untuk mengatur credential tiap node-nya.`}
            action={team && <ViewToggle view={filters.view} onChange={(view) => update({ view })} />}
          />
        )}
      {error && <ErrorBox key="error" message={error} onRetry={reload} />}

      {/* Satu kolom cari untuk kedua tampilan, supaya fokusnya tidak hilang saat mulai mengetik. */}
      <div key="search" className="mb-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <SearchField value={filters.q} placeholder={team ? `Cari di ${team.name}` : 'Cari workflow di semua tim'} onChange={(q) => update({ q })} />
        {!showTeams && renderScopeSelect()}
      </div>

      {showTeams ? (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))] gap-4">
          {teams.map((item) => <TeamCard key={item.path} team={item} />)}
        </div>
      ) : (
        <section className="panel min-w-0">
          <div className="flex gap-x-5 overflow-x-auto border-b border-line px-5">
            {tabs.map((tab) => (
              <button key={tab.value} aria-pressed={filters.status === tab.value} onClick={() => update({ status: tab.value })}
                className={`shrink-0 whitespace-nowrap border-b-[3px] py-2.5 focus-visible:-outline-offset-2 ${filters.status === tab.value ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
                {tab.label} {tab.count}
              </button>
            ))}
          </div>
          {rows.length === 0 && <Empty text="Tidak ada workflow yang cocok. Ubah kata kunci atau filternya." />}
          {rows.length > 0 && isMap && mapRoot && <WorkflowMap root={mapRoot} filtered={Boolean(keyword || filters.status || filters.team !== teamName)} />}
          {rows.length > 0 && !isMap && (
            <>
              <WorkflowTable rows={visible} team={team?.path} />
              <Pagination total={rows.length} page={page} size={size} onPage={(next) => update({ page: String(next) })} onSize={changeSize} />
            </>
          )}
        </section>
      )}
    </>
  )
}

import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { Link } from '../lib/navigation'
import { countByStatus, nameOf, NO_TEAM, STATUS_LABEL, STATUS_ORDER, teamOf, useOverview } from '../lib/overview'
import type { AuditLog, WorkflowStatus, WorkflowSummary } from '../types'
import { CredentialBars, StatusDonut, TeamBars } from './Charts'
import { ChangeLines } from './HistoryPage'
import { ErrorBox, Loading, PageHeader } from './Page'
import { Socket } from './Wire'

const NEEDS_WORK = 8
const TOP_TEAMS = 10

function headline({ broken, incomplete }: Record<WorkflowStatus, number>) {
  if (broken && incomplete) return `${broken} workflow bermasalah, ${incomplete} belum lengkap`
  if (broken) return `${broken} workflow bermasalah`
  if (incomplete) return `${incomplete} workflow belum lengkap`
  return 'Semua workflow sudah tersambung'
}

export function describeNeeds(workflow: WorkflowSummary) {
  if (workflow.unreadable) return 'File workflow atau mapping tidak bisa dibaca'
  return [
    workflow.missing > 0 && `${workflow.missing} credential hilang`,
    workflow.empty > 0 && `${workflow.empty} node belum diisi`
  ].filter(Boolean).join(', ') || STATUS_LABEL[workflow.status]
}

function groupByTeam(workflows: WorkflowSummary[]) {
  const teams = new Map<string, WorkflowSummary[]>()
  for (const workflow of workflows) teams.set(teamOf(workflow), [...(teams.get(teamOf(workflow)) ?? []), workflow])
  return [...teams]
    .sort(([a], [b]) => Number(a === NO_TEAM) - Number(b === NO_TEAM) || a.localeCompare(b))
    .map(([team, items]) => ({
      team,
      items: items.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || nameOf(a).localeCompare(nameOf(b)))
    }))
}

function StatCard({ label, value, note, ratio }: { label: string; value: number | string; note: string; ratio?: number }) {
  return (
    <div className="panel flex flex-col p-5">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-1 font-label text-4xl font-semibold tabular-nums">{value}</dd>
      <dd className="mb-3 mt-1 text-xs text-muted">{note}</dd>
      {ratio !== undefined && <dd aria-hidden className="mt-auto h-1 bg-raised"><span className="block h-full bg-ink" style={{ width: `${ratio * 100}%` }} /></dd>}
    </div>
  )
}

function SummaryCards({ workflows, teams }: { workflows: WorkflowSummary[]; teams: Array<{ team: string; items: WorkflowSummary[] }> }) {
  const counts = countByStatus(workflows)
  const needed = workflows.length - counts.unneeded
  const named = teams.filter((item) => item.team !== NO_TEAM)
  const withoutTeam = workflows.filter((workflow) => !workflow.team).length
  const recorded = workflows.filter((workflow) => workflow.active !== null).length
  const active = workflows.filter((workflow) => workflow.active).length

  return (
    <dl className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
      <StatCard label="Total workflow" value={workflows.length} note={`${needed} butuh credential`} ratio={workflows.length ? needed / workflows.length : 0} />
      <StatCard label="Total tim" value={named.length} note={withoutTeam > 0 ? `${withoutTeam} workflow belum punya tim` : 'Semua workflow sudah punya tim'} />
      <StatCard label="Workflow aktif" value={recorded ? active : '-'} note={recorded ? `${recorded - active} nonaktif, menurut file di repo` : 'Status aktif tidak tercatat di file repo'} ratio={recorded ? active / recorded : undefined} />
      <StatCard label="Mapping lengkap" value={counts.complete} note={`dari ${needed} yang butuh credential`} ratio={needed ? counts.complete / needed : 1} />
    </dl>
  )
}

function PatchPanel({ teams, counts }: { teams: Array<{ team: string; items: WorkflowSummary[] }>; counts: Record<WorkflowStatus, number> }) {
  const [focus, setFocus] = useState<WorkflowStatus | null>(null)
  const [hovered, setHovered] = useState<WorkflowSummary | null>(null)

  return (
    <section className="panel" aria-label="Semua workflow per tim">
      <div className="flex flex-wrap gap-x-1 gap-y-1 border-b border-line px-3 py-2">
        {STATUS_ORDER.map((status) => (
          <button key={status} aria-pressed={focus === status} onClick={() => setFocus(focus === status ? null : status)}
            className={`flex items-center gap-2 rounded px-2 py-1 ${focus === status ? 'bg-raised font-semibold' : 'hover:bg-raised'}`}>
            <Socket kind={status} /> {counts[status]} {STATUS_LABEL[status].toLowerCase()}
          </button>
        ))}
      </div>
      <div className="divide-y divide-line">
        {teams.map(({ team, items }) => (
          <div key={team} className="grid gap-x-6 gap-y-2 px-5 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <Link to={`/workflows?team=${encodeURIComponent(team)}`} className="self-start font-label text-base font-semibold hover:underline">
              {team} <span className="font-sans text-xs font-normal text-muted">{items.length}</span>
            </Link>
            <ul className="-m-0.5 flex flex-wrap">
              {items.map((workflow) => (
                <li key={workflow.workflowId}>
                  <Link to={`/mappings/${workflow.workflowId}`} aria-label={`${nameOf(workflow)}: ${describeNeeds(workflow)}`} title={nameOf(workflow)}
                    onMouseEnter={() => setHovered(workflow)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(workflow)} onBlur={() => setHovered(null)}
                    className={`flex h-7 w-7 items-center justify-center rounded transition-opacity hover:bg-raised md:h-6 md:w-6 ${focus && focus !== workflow.status ? 'opacity-20' : ''}`}>
                    <Socket kind={workflow.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {/* Tinggi tetap, supaya panel tidak bergeser saat soket disorot. */}
      <p aria-hidden className="truncate border-t border-line bg-ground/50 px-5 py-2.5 text-muted max-md:hidden">
        {hovered ? <><span className="font-semibold text-ink">{nameOf(hovered)}</span> {describeNeeds(hovered)}</> : 'Tiap soket adalah satu workflow. Arahkan kursor untuk melihat namanya.'}
      </p>
    </section>
  )
}

export function DashboardPage() {
  const { data, error, loading, reload } = useOverview()
  const [recent, setRecent] = useState<AuditLog[] | null>(null)
  useEffect(() => { api.history({ page: 1, limit: 5 }).then((result) => setRecent(result.data)).catch(() => setRecent([])) }, [])

  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Loading />

  const counts = countByStatus(data.workflows)
  const teams = groupByTeam(data.workflows)
  const needsWork = data.workflows
    .filter((workflow) => workflow.status === 'broken' || workflow.status === 'incomplete')
    .sort((a, b) => Number(b.unreadable) - Number(a.unreadable) || b.missing - a.missing || b.empty - a.empty || nameOf(a).localeCompare(nameOf(b)))

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${headline(counts)}. Terakhir dicek pukul ${new Date(data.checkedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}.`}
        action={<button className="btn-secondary" onClick={reload} disabled={loading}>{loading ? 'Mengecek...' : 'Cek ulang'}</button>}
      />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data.credentialsAvailable && <div className="notice-warn mb-5">Daftar credential n8n gagal dimuat, jadi credential yang hilang belum terdeteksi.</div>}

      <SummaryCards workflows={data.workflows} teams={teams} />
      <div className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <StatusDonut workflows={data.workflows} />
        <TeamBars teams={teams} limit={TOP_TEAMS} />
      </div>
      <PatchPanel teams={teams} counts={counts} />

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-2 2xl:grid-cols-3">
        <section>
          <h2 className="text-xl">Perlu ditangani</h2>
          {needsWork.length === 0 && <p className="mt-2 text-muted">Tidak ada. Semua node yang butuh credential sudah terisi.</p>}
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {needsWork.slice(0, NEEDS_WORK).map((workflow) => (
              <li key={workflow.workflowId}>
                <Link to={`/mappings/${workflow.workflowId}`} className="flex items-start gap-3 py-2.5 hover:bg-raised">
                  <span className="mt-0.5"><Socket kind={workflow.status} /></span>
                  <span className="min-w-0">
                    <span className="block break-words font-semibold">{nameOf(workflow)}</span>
                    <span className="text-xs text-muted">{describeNeeds(workflow)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {needsWork.length > NEEDS_WORK && <p className="mt-3"><Link to="/workflows?status=attention" className="link">Lihat semua {needsWork.length}</Link></p>}
        </section>

        <div className="flex flex-col gap-8 2xl:contents">
          <CredentialBars credentials={data.topCredentials} />
          <section>
            <h2 className="text-xl">Perubahan terakhir</h2>
            {recent?.length === 0 && <p className="mt-2 text-muted">Belum ada commit mapping yang tercatat.</p>}
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {recent?.map((log) => (
                <li key={log.id} className="py-2.5">
                  <p className="flex items-baseline justify-between gap-3">
                    <Link to={`/mappings/${log.workflowId}`} className="min-w-0 break-words font-semibold hover:underline">{log.workflowName ?? log.workflowId}</Link>
                    <time dateTime={log.createdAt} className="shrink-0 text-xs text-muted">{new Date(log.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</time>
                  </p>
                  <ChangeLines log={log} limit={2} />
                </li>
              ))}
            </ul>
            {recent && recent.length > 0 && <p className="mt-3"><Link to="/history" className="link">Buka riwayat</Link></p>}
          </section>
        </div>
      </div>
    </>
  )
}

import { useState } from 'react'
import { Link } from '../lib/navigation'
import { countByStatus, STATUS_LABEL, STATUS_ORDER } from '../lib/overview'
import type { CredentialCount, WorkflowStatus, WorkflowSummary } from '../types'

const STROKE: Record<WorkflowStatus, string> = { broken: 'stroke-bad', incomplete: 'stroke-warn', complete: 'stroke-ok', unneeded: 'stroke-edge' }
export const FILL: Record<WorkflowStatus, string> = { broken: 'bg-bad', incomplete: 'bg-warn', complete: 'bg-ok', unneeded: 'bg-edge' }
/** Dari bawah ke atas batang. */
export const STACK_ORDER: WorkflowStatus[] = ['complete', 'incomplete', 'broken', 'unneeded']

const percent = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100))

export function StatusDonut({ workflows }: { workflows: WorkflowSummary[] }) {
  const counts = countByStatus(workflows)
  const total = workflows.length
  const present = STATUS_ORDER.filter((status) => counts[status] > 0)
  const largest = [...present].sort((a, b) => counts[b] - counts[a])[0]
  const [hovered, setHovered] = useState<WorkflowStatus | null>(null)
  const active = hovered ?? largest

  let offset = 0
  const arcs = present.map((status) => {
    const arc = { status, start: offset, length: (counts[status] / total) * 100 }
    offset += arc.length
    return arc
  })
  const gap = present.length > 1 ? 0.6 : 0
  const activeArc = arcs.find((arc) => arc.status === active)

  return (
    <section className="panel flex flex-col p-5">
      <h2 className="text-lg">Kondisi mapping</h2>
      <div className="relative mx-auto my-4 w-full max-w-[15rem]">
        <svg viewBox="0 0 200 200" className="block -rotate-90" aria-hidden>
          {activeArc && <circle cx="100" cy="100" r="95" fill="none" strokeWidth="3" pathLength={100} className={STROKE[activeArc.status]} strokeDasharray={`${activeArc.length} 100`} strokeDashoffset={-activeArc.start} />}
          {arcs.map((arc) => (
            <circle key={arc.status} cx="100" cy="100" r="76" fill="none" strokeWidth="24" pathLength={100} className={STROKE[arc.status]}
              strokeDasharray={`${Math.max(arc.length - gap, 0.4)} 100`} strokeDashoffset={-arc.start} pointerEvents="stroke"
              onMouseEnter={() => setHovered(arc.status)} onMouseLeave={() => setHovered(null)} />
          ))}
        </svg>
        {active && (
          <p aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-14 text-center">
            <span className="font-label text-3xl font-semibold tabular-nums">{percent(counts[active], total)}%</span>
            <span className="text-xs text-muted">{STATUS_LABEL[active]}</span>
          </p>
        )}
      </div>
      <ul className="mt-auto">
        {STATUS_ORDER.map((status) => (
          <li key={status}>
            <Link to={`/workflows?status=${status}`} onMouseEnter={() => setHovered(counts[status] ? status : null)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(counts[status] ? status : null)} onBlur={() => setHovered(null)}
              className="-mx-2 flex items-center gap-2.5 rounded px-2 py-1 hover:bg-raised">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${FILL[status]}`} />
              <span className="flex-1">{STATUS_LABEL[status]}</span>
              <span className="tabular-nums">{counts[status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Skala sumbu yang bulat, dengan paling banyak lima garis. */
function axisTicks(max: number) {
  const rough = Math.max(max, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= rough)!)
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, index) => index * step)
}

export function TeamBars({ teams, limit }: { teams: Array<{ team: string; items: WorkflowSummary[] }>; limit: number }) {
  const rows = [...teams].sort((a, b) => b.items.length - a.items.length || a.team.localeCompare(b.team)).slice(0, limit)
  const ticks = axisTicks(Math.max(0, ...rows.map((row) => row.items.length)))
  const top = ticks[ticks.length - 1] || 1

  return (
    <section className="panel flex min-w-0 flex-col p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-lg">Workflow per tim</h2>
        <ul className="flex flex-wrap gap-x-4 text-xs text-muted">
          {STACK_ORDER.map((status) => <li key={status} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-sm ${FILL[status]}`} />{STATUS_LABEL[status]}</li>)}
        </ul>
      </div>
      <div className="mt-6 flex min-h-64 flex-1 gap-3 2xl:min-h-80">
        <div aria-hidden className="relative mb-16 w-6 shrink-0 text-right text-xs tabular-nums text-muted">
          {ticks.map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(tick / top) * 100}%` }}>{tick}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 bottom-16 top-0">
            {ticks.map((tick) => <span key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-edge' : 'border-line'}`} style={{ bottom: `${(tick / top) * 100}%` }} />)}
          </div>
          <ul className="absolute inset-0 flex">
            {rows.map(({ team, items }) => {
              const counts = countByStatus(items)
              const detail = STACK_ORDER.filter((status) => counts[status] > 0).map((status) => `${counts[status]} ${STATUS_LABEL[status].toLowerCase()}`).join(', ')
              return (
                <li key={team} className="h-full min-w-0 flex-1">
                  <Link to={`/workflows?team=${encodeURIComponent(team)}`} title={`${team}: ${detail}`} aria-label={`${team}, ${items.length} workflow: ${detail}`} className="group flex h-full flex-col rounded focus-visible:outline-offset-[-2px]">
                    <span className="relative flex flex-1 items-end justify-center">
                      <span className="flex w-[62%] max-w-14 flex-col-reverse gap-px transition-opacity group-hover:opacity-80" style={{ height: `${(items.length / top) * 100}%` }}>
                        {STACK_ORDER.map((status) => counts[status] > 0 && <span key={status} className={FILL[status]} style={{ flexGrow: counts[status] }} />)}
                      </span>
                      <span className="absolute text-xs tabular-nums" style={{ bottom: `calc(${(items.length / top) * 100}% + 2px)` }}>{items.length}</span>
                    </span>
                    <span className="relative block h-16 pt-2 text-center text-xs text-muted group-hover:text-ink">
                      <span className="block px-0.5 max-md:absolute max-md:right-1/2 max-md:top-2 max-md:w-20 max-md:origin-top-right max-md:-rotate-45 max-md:truncate max-md:text-right md:line-clamp-2 md:break-words">{team}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </section>
  )
}

export function CredentialBars({ credentials }: { credentials: CredentialCount[] }) {
  const max = credentials[0]?.nodes ?? 1
  return (
    <section className="panel p-5">
      <h2 className="text-lg">Credential paling banyak dipakai</h2>
      {credentials.length === 0 && <p className="mt-2 text-muted">Belum ada node yang memakai credential.</p>}
      <ul className="mt-4 space-y-3">
        {credentials.map((item) => (
          <li key={item.credentialId}>
            <p className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">{item.name} <span className="text-xs text-muted">{item.type}</span></span>
              <span className="shrink-0 tabular-nums text-muted">{item.nodes} node</span>
            </p>
            <span aria-hidden className="mt-1 block h-2 bg-raised"><span className="block h-full bg-ink" style={{ width: `${(item.nodes / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
    </section>
  )
}

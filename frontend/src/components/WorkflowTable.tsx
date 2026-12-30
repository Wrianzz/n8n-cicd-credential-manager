import { folderOf, readable } from '../lib/folders'
import { Link } from '../lib/navigation'
import { nameOf } from '../lib/overview'
import type { WorkflowSummary } from '../types'
import { describeNeeds } from './DashboardPage'
import { Socket } from './Wire'

const MAX_SOCKETS = 14
export const PAGE_SIZES = [10, 20, 40, 80] as const
/** 0 berarti semua. */
export const ALL_ROWS = 0

function NodeSockets({ workflow }: { workflow: WorkflowSummary }) {
  const sockets = [
    ...Array<'broken'>(workflow.missing).fill('broken'),
    ...Array<'empty'>(workflow.empty).fill('empty'),
    ...Array<'complete'>(workflow.ready).fill('complete')
  ]
  return (
    <span className="flex items-center gap-1">
      {sockets.slice(0, MAX_SOCKETS).map((kind, index) => <Socket key={index} kind={kind} size={11} />)}
      {sockets.length > MAX_SOCKETS && <span className="text-xs text-muted">+{sockets.length - MAX_SOCKETS}</span>}
    </span>
  )
}

const HEAD = 'px-5 py-3 text-left font-semibold text-muted'

export function WorkflowTable({ rows, team }: { rows: WorkflowSummary[]; /** Kosong kalau daftarnya lintas tim. */ team?: string }) {
  // Di dalam satu tim, nama timnya tidak perlu diulang di tiap baris.
  const folderText = (workflow: WorkflowSummary) => readable(team ? folderOf(workflow).slice(team.length + 1) : folderOf(workflow)) || '-'

  return (
    <table className="w-full max-md:block">
      <thead className="border-b border-line max-md:hidden">
        <tr>
          <th scope="col" className={HEAD}>Workflow</th>
          <th scope="col" className={`${HEAD} w-[28%]`}>{team ? 'Folder' : 'Tim dan folder'}</th>
          <th scope="col" className={`${HEAD} w-28`}>Status n8n</th>
          <th scope="col" className={`${HEAD} w-72`}>Credential</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line max-md:block">
        {rows.map((workflow) => (
          // Tautannya melebar menutupi baris, jadi seluruh baris bisa diklik dan tetap bisa dibuka di tab baru.
          <tr key={workflow.workflowId} className="relative hover:bg-raised max-md:block max-md:px-5 max-md:py-3">
            <td className="md:px-5 md:py-3 max-md:block">
              <Link to={`/mappings/${workflow.workflowId}`} className="break-words font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent">{nameOf(workflow)}</Link>
              <span className="block font-mono text-[0.75rem] text-muted">{workflow.workflowId}</span>
            </td>
            <td className="break-words text-muted max-md:block max-md:text-xs md:px-5 md:py-3">{folderText(workflow)}</td>
            <td className="text-muted max-md:hidden md:px-5 md:py-3">{workflow.active === null ? '-' : workflow.active ? <span className="text-ink">Aktif</span> : 'Nonaktif'}</td>
            <td className="max-md:mt-1.5 max-md:block md:px-5 md:py-3">
              <NodeSockets workflow={workflow} />
              <span className={`text-xs ${workflow.status === 'broken' ? 'text-bad' : workflow.status === 'incomplete' ? 'text-warn' : 'text-muted'}`}>
                {workflow.status === 'complete' ? `${workflow.ready} node siap` : describeNeeds(workflow)}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type PaginationProps = { total: number; page: number; size: number; onPage: (page: number) => void; onSize: (size: number) => void }

export function Pagination({ total, page, size, onPage, onSize }: PaginationProps) {
  const pages = size === ALL_ROWS ? 1 : Math.max(1, Math.ceil(total / size))
  const first = size === ALL_ROWS ? 1 : (page - 1) * size + 1
  const last = size === ALL_ROWS ? total : Math.min(total, page * size)

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-5 py-3">
      <label className="flex items-center gap-2 text-muted">
        Tampilkan
        <select className="field w-auto py-1.5" value={size} onChange={(event) => onSize(Number(event.target.value))}>
          {PAGE_SIZES.map((value) => <option key={value} value={value}>{value}</option>)}
          <option value={ALL_ROWS}>Semua</option>
        </select>
        per halaman
      </label>
      <div className="flex items-center gap-3">
        <p className="tabular-nums text-muted">{first} sampai {last} dari {total}</p>
        <button className="btn-secondary py-1.5" disabled={page <= 1} onClick={() => onPage(page - 1)}>Sebelumnya</button>
        <button className="btn-secondary py-1.5" disabled={page >= pages} onClick={() => onPage(page + 1)}>Berikutnya</button>
      </div>
    </div>
  )
}

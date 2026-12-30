import { ChevronRight, Minus, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { allWorkflows, flattenFolders, needsWork, type Folder } from '../lib/folders'
import { Link } from '../lib/navigation'
import { nameOf } from '../lib/overview'
import type { WorkflowStatus, WorkflowSummary } from '../types'
import { describeNeeds } from './DashboardPage'
import { Socket } from './Wire'

type Props = {
  root: Folder
  /** Saat ada filter, semua cabang dibuka supaya hasilnya langsung terlihat. */
  filtered: boolean
}

type Box = { key: string; x: number; y: number; width: number; parent: Box | null; status: WorkflowStatus } & (
  | { kind: 'folder'; folder: Folder; count: number; attention: number }
  | { kind: 'workflow'; workflow: WorkflowSummary }
)

const FOLDER_WIDTH = 290
const WORKFLOW_WIDTH = 340
const GAP_X = 72
const ROW = 48
const BOX_HEIGHT = 38
const PADDING = 24
/** Tim yang lebih besar dari ini dibuka dengan folder tertutup, supaya petanya tetap terbaca. */
const AUTO_OPEN_LIMIT = 30
const ZOOM = { min: 0.4, max: 1.2, step: 0.1 }

const EDGE: Record<WorkflowStatus, string> = { broken: 'stroke-bad', incomplete: 'stroke-warn', complete: 'stroke-muted', unneeded: 'stroke-edge' }

/** Workflow yang bercampur dengan sub-folder dikumpulkan jadi satu cabang, supaya folder tidak terdorong keluar layar. */
const LOOSE_LIMIT = 5
function groupLooseWorkflows(folder: Folder): Folder {
  const children = folder.children.map(groupLooseWorkflows)
  if (children.length === 0 || folder.workflows.length <= LOOSE_LIMIT) return { ...folder, children }
  // Nama folder dari repo tidak pernah kosong, jadi path ini tidak bisa bentrok.
  const loose: Folder = { path: `${folder.path}//`, name: 'Tanpa folder', children: [], workflows: folder.workflows }
  return { ...folder, children: [...children, loose], workflows: [] }
}

/** Kondisi terburuk di dalam folder, supaya jalur ke masalah bisa diikuti dari kiri. */
function worstStatus(workflows: WorkflowSummary[]): WorkflowStatus {
  return (['broken', 'incomplete', 'complete'] as const).find((status) => workflows.some((workflow) => workflow.status === status)) ?? 'unneeded'
}

/** Induk di kiri, anak di kanan. Tiap daun mengambil satu baris, dan induk berada di tengah anak-anaknya. */
function layout(root: Folder, open: Set<string>) {
  const boxes: Box[] = []
  let row = 0

  function place(folder: Folder, x: number, parent: Box | null): Box {
    const workflows = allWorkflows(folder)
    const box: Box = {
      kind: 'folder', key: folder.path, folder, x, y: 0, width: FOLDER_WIDTH, parent,
      status: worstStatus(workflows), count: workflows.length, attention: workflows.filter(needsWork).length
    }
    boxes.push(box)
    const childX = x + FOLDER_WIDTH + GAP_X
    const children: Box[] = []
    if (open.has(folder.path)) {
      for (const child of folder.children) children.push(place(child, childX, box))
      for (const workflow of folder.workflows) {
        const leaf: Box = { kind: 'workflow', key: workflow.workflowId, workflow, x: childX, y: PADDING + row * ROW, width: WORKFLOW_WIDTH, parent: box, status: workflow.status }
        row += 1
        boxes.push(leaf)
        children.push(leaf)
      }
    }
    if (children.length > 0) box.y = (children[0].y + children[children.length - 1].y) / 2
    else { box.y = PADDING + row * ROW; row += 1 }
    return box
  }

  place(root, PADDING, null)
  return {
    boxes,
    width: Math.max(...boxes.map((box) => box.x + box.width)) + PADDING,
    height: PADDING * 2 + row * ROW - (ROW - BOX_HEIGHT)
  }
}

function edgePath(from: Box, to: Box) {
  const [x1, y1, x2, y2] = [from.x + from.width, from.y + BOX_HEIGHT / 2, to.x, to.y + BOX_HEIGHT / 2]
  const middle = (x1 + x2) / 2
  return `M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`
}

export function WorkflowMap({ root: tree, filtered }: Props) {
  const root = useMemo(() => groupLooseWorkflows(tree), [tree])
  const allPaths = useMemo(() => flattenFolders([root]).map(({ folder }) => folder.path), [root])
  const openAll = filtered || allWorkflows(root).length <= AUTO_OPEN_LIMIT
  const [open, setOpen] = useState(() => new Set(openAll ? allPaths : [root.path]))
  const [zoom, setZoom] = useState(1)
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useEffect(() => { setOpen(new Set(openAll ? allPaths : [root.path])) }, [allPaths.join('\n'), filtered])

  const { boxes, width, height } = useMemo(() => layout(root, open), [root, open])
  /** Folder yang baru diklik dan posisinya di layar sebelum peta disusun ulang. */
  const anchor = useRef<{ element: HTMLElement; top: number } | null>(null)
  const rootBox = boxes[0]
  // Akar peta selalu mulai di tengah tinggi area, karena anak-anaknya menyebar ke atas dan ke bawah.
  useLayoutEffect(() => {
    const area = viewport.current
    if (area) area.scrollTop = (rootBox.y + BOX_HEIGHT / 2) * zoom - area.clientHeight / 2
  }, [root.path, filtered])
  // Folder yang diklik tetap di tempatnya, walaupun cabang di atasnya ikut bergeser.
  useLayoutEffect(() => {
    if (anchor.current && viewport.current) {
      viewport.current.scrollTop += anchor.current.element.getBoundingClientRect().top - anchor.current.top
    }
    anchor.current = null
  }, [boxes])

  function toggle(path: string, element: HTMLElement) {
    anchor.current = { element, top: element.getBoundingClientRect().top }
    setOpen((current) => {
      const next = new Set(current)
      if (!next.delete(path)) next.add(path)
      return next
    })
  }
  const changeZoom = (next: number) => setZoom(Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(next * 10) / 10)))

  // Geser dengan mouse di area kosong. Layar sentuh memakai scroll bawaan.
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    const area = viewport.current
    if (!area || event.pointerType !== 'mouse' || event.button !== 0 || (event.target as Element).closest('a, button')) return
    drag.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop }
    area.setPointerCapture(event.pointerId)
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !viewport.current) return
    viewport.current.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
    viewport.current.scrollTop = drag.current.top - (event.clientY - drag.current.y)
  }
  const endDrag = () => { drag.current = null }

  const hasFolders = allPaths.length > 1
  const everythingOpen = allPaths.every((path) => open.has(path))

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-2.5">
        <p className="text-muted">{hasFolders ? 'Klik folder untuk membuka atau menutup. Klik workflow untuk mengatur credential.' : 'Klik workflow untuk mengatur credential.'}</p>
        <div className="flex items-center gap-2">
          {hasFolders && <button className="btn-secondary py-1.5" onClick={() => setOpen(new Set(everythingOpen ? [root.path] : allPaths))}>{everythingOpen ? 'Tutup folder' : 'Buka semua'}</button>}
          <div className="flex items-center rounded border border-edge">
            <button aria-label="Perkecil" className="p-2 hover:bg-raised disabled:text-edge" disabled={zoom <= ZOOM.min} onClick={() => changeZoom(zoom - ZOOM.step)}><Minus className="h-4 w-4" /></button>
            <button aria-label="Kembalikan ukuran" className="w-12 py-1 text-center text-xs tabular-nums hover:bg-raised" onClick={() => changeZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button aria-label="Perbesar" className="p-2 hover:bg-raised disabled:text-edge" disabled={zoom >= ZOOM.max} onClick={() => changeZoom(zoom + ZOOM.step)}><Plus className="h-4 w-4" /></button>
          </div>
        </div>
      </div>

      <div ref={viewport} tabIndex={0} role="group" aria-label={`Peta ${root.name}`} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}
        className="h-[max(26rem,calc(100vh-21rem))] cursor-grab select-none overflow-auto focus-visible:-outline-offset-2 active:cursor-grabbing">
        <div className="flex min-h-full items-center" style={{ width: width * zoom, minWidth: '100%' }}>
          <div className="relative shrink-0" style={{ width: width * zoom, height: height * zoom }}>
            <div className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${zoom})` }}>
              <svg aria-hidden width={width} height={height} className="absolute inset-0">
                {boxes.map((box) => box.parent && <path key={box.key} d={edgePath(box.parent, box)} fill="none" strokeWidth="2" className={EDGE[box.status]} />)}
              </svg>
              {boxes.map((box) => {
                const style = { left: box.x, top: box.y, width: box.width, height: BOX_HEIGHT }
                if (box.kind === 'workflow') {
                  return (
                    <Link key={box.key} to={`/mappings/${box.workflow.workflowId}`} style={style} draggable={false} title={`${nameOf(box.workflow)}: ${describeNeeds(box.workflow)}`}
                      aria-label={`${nameOf(box.workflow)}: ${describeNeeds(box.workflow)}`} className="absolute flex items-center gap-2.5 rounded border border-line bg-ground px-3 hover:border-muted hover:bg-raised">
                      <Socket kind={box.status} size={13} /> <span className="truncate">{nameOf(box.workflow)}</span>
                    </Link>
                  )
                }
                const isOpen = open.has(box.folder.path)
                return (
                  <button key={box.key} style={style} aria-expanded={isOpen} title={box.folder.name} onClick={(event) => toggle(box.folder.path, event.currentTarget)}
                    className={`absolute flex items-center gap-2 rounded border px-3 text-left font-semibold ${box.parent ? 'border-edge bg-raised hover:border-muted' : 'border-accent bg-accent text-accent-ink'}`}>
                    <span className="min-w-0 flex-1 truncate">{box.folder.name}</span>
                    {box.attention > 0 && <span className={`flex items-center gap-1 text-xs tabular-nums ${box.parent ? '' : 'rounded bg-accent-ink px-1.5 py-0.5 text-ink'}`} title={`${box.attention} perlu ditangani`}><Socket kind={box.status} size={12} />{box.attention}</span>}
                    <span className={`text-xs font-normal tabular-nums ${box.parent ? 'text-muted' : 'text-accent-ink/70'}`}>{box.count}</span>
                    <ChevronRight aria-hidden className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

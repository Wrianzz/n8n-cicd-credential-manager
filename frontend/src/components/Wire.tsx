import type { NodeStatus } from '../lib/mapping'
import type { WorkflowStatus } from '../types'

/** Soket kecil. Tiap kondisi punya bentuk sendiri, jadi tetap terbaca tanpa warna. */
export function Socket({ kind, size = 16 }: { kind: WorkflowStatus | 'empty'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0">
      {kind === 'complete' && <circle cx="8" cy="8" r="7" className="fill-ok" />}
      {kind === 'incomplete' && <><circle cx="8" cy="8" r="6" className="fill-white stroke-warn" strokeWidth="2" /><path d="M8 2a6 6 0 0 0 0 12z" className="fill-warn" /></>}
      {kind === 'empty' && <circle cx="8" cy="8" r="5.75" className="fill-white stroke-warn" strokeWidth="2.5" />}
      {kind === 'broken' && <><circle cx="8" cy="8" r="7" className="fill-bad" /><path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" className="stroke-white" strokeWidth="2" /></>}
      {kind === 'unneeded' && <circle cx="8" cy="8" r="3" className="fill-[#B9AFBD]" />}
    </svg>
  )
}

type WireLook = { color: string; plugged: boolean; shape: 'full' | 'cut' | 'stub' }
const LOOK: Record<NodeStatus, WireLook> = {
  ready: { color: 'bg-ok border-ok', plugged: true, shape: 'full' },
  renamed: { color: 'bg-warn border-warn', plugged: true, shape: 'full' },
  missing: { color: 'bg-bad border-bad', plugged: false, shape: 'cut' },
  empty: { color: 'bg-warn border-warn', plugged: false, shape: 'stub' },
  disabled: { color: 'bg-[#B9AFBD] border-[#B9AFBD]', plugged: false, shape: 'stub' },
  unmappable: { color: 'bg-bad border-bad', plugged: false, shape: 'stub' },
  orphan: { color: 'bg-bad border-bad', plugged: false, shape: 'cut' }
}

/** Kabel antara node dan credential: tersambung, putus, atau belum dicolok. Mendatar di desktop, tegak di mobile. */
export function Wire({ status }: { status: NodeStatus }) {
  const { color, plugged, shape } = LOOK[status]
  const [background, border] = color.split(' ')
  const segment = `rounded-full ${background} max-md:w-[3px] md:h-[3px]`
  return (
    <span aria-hidden className="relative z-[1] flex h-12 w-3 flex-col items-center max-md:-my-1.5 max-md:ml-6 md:-mx-1.5 md:h-14 md:w-auto md:flex-row">
      <span className={`h-3 w-3 shrink-0 rounded-full ${background}`} />
      <span key={shape} className={`flex flex-1 max-md:flex-col ${shape === 'full' ? 'wire-plug' : ''} ${shape === 'cut' ? 'justify-between' : ''}`}>
        {shape === 'full' && <span className={`${segment} flex-1`} />}
        {shape === 'cut' && <><span className={`${segment} basis-[38%]`} /><span className={`${segment} basis-[38%]`} /></>}
        {shape === 'stub' && <span className={`${segment} basis-[30%]`} />}
      </span>
      <span className={`h-3 w-3 shrink-0 rounded-full border-[3px] ${border} ${plugged ? background : 'bg-white'}`} />
    </span>
  )
}

import { Boxes, GitBranch, History, KeyRound, LayoutDashboard } from 'lucide-react'

type Props = { path: string; onNavigate: (path: string) => void }
const items = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Workflows', path: '/workflows', icon: GitBranch },
  { label: 'Mappings', path: '/mappings', icon: Boxes },
  { label: 'Multi-Mappings', path: '/assign', icon: KeyRound },
  { label: 'Riwayat', path: '/history', icon: History }
]

export function Sidebar({ path, onNavigate }: Props) {
  return <aside className="shrink-0 border-b border-slate-200 bg-white md:w-64 md:border-b-0 md:border-r"><div className="px-3 py-2 md:sticky md:top-0 md:h-[calc(100vh-4rem)] md:py-5">
    <p className="hidden px-3 pb-2 md:block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Overview</p>
    <nav className="flex flex-wrap gap-1 md:block md:space-y-1">{items.map(({ label, path: itemPath, icon: Icon }) => { const active = path === itemPath || (itemPath === '/mappings' && path.startsWith('/mappings/')); return <button key={itemPath} onClick={() => onNavigate(itemPath)} className={`flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-2.5 md:w-full md:justify-start md:gap-3 md:px-3 md:text-left text-sm font-medium transition ${active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-950'}`}><Icon className={`h-4 w-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />{label}</button> })}</nav>
  </div></aside>
}

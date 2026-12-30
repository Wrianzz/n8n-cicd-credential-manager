import { History, LayoutDashboard, LogOut, PlugZap, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../api/client'
import { Link } from '../lib/navigation'

type Props = { route: string; user: { name: string; email: string }; children: ReactNode }

const ITEMS = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Workflows', path: '/workflows', icon: Workflow },
  { label: 'Multi-Mappings', path: '/assign', icon: PlugZap },
  { label: 'Riwayat', path: '/history', icon: History }
]

function isActive(route: string, path: string): boolean {
  if (path === '/workflows') return route === path || route.startsWith('/mappings')
  if (path === '/dashboard') return !ITEMS.some((item) => item.path !== path && isActive(route, item.path))
  return route === path
}

function Brand() {
  return (
    <Link to="/dashboard" className="flex items-center gap-3 text-white focus-visible:outline-white">
      <span aria-hidden className="flex w-9 shrink-0 items-center">
        <span className="h-3 w-3 rounded-full bg-white" /><span className="h-[3px] flex-1 bg-plum-pale" /><span className="h-3 w-3 rounded-full bg-white" />
      </span>
      <span className="font-label text-base font-semibold leading-tight">Credential Control Panel</span>
    </Link>
  )
}

export function Shell({ route, user, children }: Props) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="flex items-center justify-between gap-4 bg-plum-deep px-4 py-3 text-white md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:flex-col md:items-stretch md:px-3 md:py-5">
        <div className="md:px-2"><Brand /></div>
        <nav aria-label="Menu utama" className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:flex max-md:border-t max-md:border-white/15 max-md:bg-plum-deep max-md:pb-[env(safe-area-inset-bottom)] md:mt-4 md:flex-1 md:space-y-1">
          {ITEMS.map(({ label, path, icon: Icon }) => {
            const active = isActive(route, path)
            return (
              <Link key={path} to={path} aria-current={active ? 'page' : undefined}
                className={`flex items-center rounded transition-colors focus-visible:outline-white max-md:flex-1 max-md:flex-col max-md:gap-1 max-md:py-2 max-md:text-xs md:gap-3 md:px-3 md:py-2.5 ${active ? 'font-semibold text-white md:bg-plum-bright' : 'text-white/75 hover:text-white md:hover:bg-white/10'}`}>
                <Icon className={`h-5 w-5 ${active ? 'text-plum-pale' : ''}`} aria-hidden /> {label}
              </Link>
            )
          })}
        </nav>
        <div className="flex items-center justify-between gap-3 md:border-t md:border-white/15 md:px-2 md:pt-4">
          <div className="min-w-0 max-md:hidden">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-xs text-white/70">{user.email}</p>
          </div>
          <button onClick={() => api.logout()} aria-label="Keluar" title="Keluar" className="rounded p-2 text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline-white"><LogOut className="h-5 w-5" /></button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  )
}

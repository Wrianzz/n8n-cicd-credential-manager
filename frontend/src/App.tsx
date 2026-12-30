import { useEffect, useRef, useState } from 'react'
import { api } from './api/client'
import { AssignPage } from './components/AssignPage'
import { DashboardPage } from './components/DashboardPage'
import { HistoryPage } from './components/HistoryPage'
import { MappingEditor } from './components/MappingEditor'
import { ErrorBox, Loading } from './components/Page'
import { Shell } from './components/Shell'
import { WorkflowsPage } from './components/WorkflowsPage'
import { ConfirmProvider, useConfirm, type ConfirmOptions } from './lib/confirm'
import { NavigationContext } from './lib/navigation'

type CurrentUser = { id: string; email: string; name: string }

const LEAVE_EDITOR: ConfirmOptions = {
  title: 'Tinggalkan halaman ini?',
  body: <p>Perubahan mapping belum di-commit dan akan hilang.</p>,
  confirmLabel: 'Tinggalkan',
  cancelLabel: 'Tetap di sini'
}
const LEAVE_ASSIGN: ConfirmOptions = {
  title: 'Pemasangan masih berjalan',
  body: <p>Kalau pindah halaman, workflow yang belum diproses tidak akan dipasangi.</p>,
  confirmLabel: 'Pindah halaman',
  cancelLabel: 'Tetap di sini'
}

const locationPath = () => window.location.pathname + window.location.search

export default function App() {
  return <ConfirmProvider><ControlPanel /></ConfirmProvider>
}

function ControlPanel() {
  const confirm = useConfirm()
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [path, setPath] = useState(() => (locationPath() === '/' ? '/dashboard' : locationPath()))
  /** Konfirmasi sebelum pindah halaman; null kalau aman ditinggal. */
  const leaveWarning = useRef<ConfirmOptions | null>(null)
  const currentPath = useRef(path)
  currentPath.current = path
  /** Daftar workflow terakhir beserta filternya, untuk tombol kembali di editor. */
  const lastListPath = useRef('/workflows')
  if (path.startsWith('/workflows')) lastListPath.current = path

  async function confirmLeave() {
    if (leaveWarning.current && !(await confirm(leaveWarning.current))) return false
    leaveWarning.current = null
    return true
  }
  async function navigate(next: string) {
    if (!(await confirmLeave())) return
    window.history.pushState({}, '', next)
    setPath(next)
    window.scrollTo({ top: 0 })
  }
  function replace(next: string) {
    // Safari membatasi jumlah replaceState; kalau ditolak, filter tetap jalan dan hanya URL yang tertinggal.
    try { window.history.replaceState({}, '', next) } catch { /* URL menyusul di perubahan berikutnya */ }
    setPath(next)
  }

  useEffect(() => {
    const handler = async () => {
      if (!leaveWarning.current) { setPath(locationPath()); return }
      // Browser sudah telanjur pindah URL. Kembalikan dulu, lalu mundur lagi kalau user setuju.
      window.history.pushState({}, '', currentPath.current)
      if (await confirmLeave()) window.history.back()
    }
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [])

  useEffect(() => {
    api.me()
      .then((result) => { if (result.authenticated && result.user) setUser(result.user); else api.login() })
      .catch((err) => setError(err?.message ?? 'Sesi login gagal dimuat.'))
  }, [])

  if (error) return <div className="mx-auto max-w-lg px-4 py-20"><ErrorBox message={error} onRetry={() => api.login()} /></div>
  if (!user) return <Loading />

  const route = path.split('?')[0]
  // Workflow yang diedit selalu diambil dari URL, supaya tombol Back/Forward tidak menyisakan workflow lama.
  const editorWorkflowId = route.startsWith('/mappings/') ? decodeURIComponent(route.split('/')[2] ?? '') : ''

  function renderPage() {
    if (editorWorkflowId) {
      return (
        <MappingEditor
          key={editorWorkflowId}
          workflowId={editorWorkflowId}
          onBack={() => navigate(lastListPath.current)}
          onDirtyChange={(dirty) => { leaveWarning.current = dirty ? LEAVE_EDITOR : null }}
        />
      )
    }
    if (route === '/workflows' || route === '/mappings') return <WorkflowsPage path={path} />
    if (route === '/assign') {
      return <AssignPage onBusyChange={(busy) => { leaveWarning.current = busy ? LEAVE_ASSIGN : null }} />
    }
    if (route === '/history') return <HistoryPage key={path} path={path} />
    return <DashboardPage />
  }

  return (
    <NavigationContext.Provider value={{ navigate, replace }}>
      <Shell route={route} user={user}>{renderPage()}</Shell>
    </NavigationContext.Provider>
  )
}

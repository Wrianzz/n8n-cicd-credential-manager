import type { ReactNode } from 'react'

export function PageHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-balance break-words text-3xl leading-tight">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </header>
  )
}

export function Loading({ text = 'Memuat...' }: { text?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-20 text-muted">
      <span aria-hidden className="flex w-28 items-center">
        <span className="h-3 w-3 rounded-full bg-plum" />
        <span className="h-[3px] flex-1 overflow-hidden bg-line"><span className="wire-signal block h-full w-2/5 bg-plum" /></span>
        <span className="h-3 w-3 rounded-full border-[3px] border-plum bg-ground" />
      </span>
      {text}
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return <p className="px-5 py-12 text-center text-muted">{text}</p>
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="notice-bad mb-5">
      {message} {onRetry && <button className="link ml-1" onClick={onRetry}>Coba lagi</button>}
    </div>
  )
}

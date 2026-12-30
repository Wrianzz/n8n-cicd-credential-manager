export function PageHeader({ title, description, action }: { title: string; description: string; action?: any }) {
  return <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-2xl font-semibold tracking-tight text-slate-950">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p></div>{action}</div>
}

export function Loading() { return <div className="cm-card p-10 text-center text-sm text-slate-500">Loading...</div> }
export function Empty({ text }: { text: string }) { return <div className="p-10 text-center text-sm text-slate-500">{text}</div> }
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) { return <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{message}{onRetry && <button className="ml-3 font-medium underline" onClick={onRetry}>Retry</button>}</div> }

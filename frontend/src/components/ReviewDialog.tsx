import { ArrowRight, GitCommit } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { MappingChange } from '../lib/mapping'

export type ReviewGroup = { workflowId: string; title: string; changes: MappingChange[]; blockers: string[] }

type Props = {
  branchName: string
  groups: ReviewGroup[]
  /** Node yang belum diisi di seluruh halaman, termasuk di sub-workflow yang tidak berubah. */
  unfilled: string[]
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ReviewDialog({ branchName, groups, unfilled, busy, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  const blockers = groups.flatMap((group) => group.blockers)

  return (
    <dialog
      ref={dialog}
      aria-labelledby="review-title"
      className="!m-auto w-[min(40rem,calc(100vw-2rem))] rounded-2xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/40"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel() }}
    >
      <div className="flex max-h-[80vh] flex-col">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 id="review-title" className="text-lg font-semibold">Tinjau perubahan</h3>
          <p className="text-sm text-slate-500">Akan di-push ke <span className="font-mono text-xs">{branchName}</span></p>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          {groups.map((group) => (
            <section key={group.workflowId}>
              <h4 className="text-sm font-medium text-slate-600">{group.title}</h4>
              <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {group.changes.map((change) => (
                  <li key={change.nodeName} className="px-4 py-3 text-sm">
                    <p className="font-medium">{change.nodeName}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-slate-600">
                      <span>{change.before ?? 'Belum diisi'}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="menjadi" />
                      <span className="font-medium text-slate-900">{change.after ?? 'Dihapus dari mapping'}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {blockers.length > 0 && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              Belum bisa di-commit. Perbaiki dulu: {blockers.join(', ')}.
            </p>
          )}
          {blockers.length === 0 && unfilled.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Masih ada node yang belum diisi: {unfilled.join(', ')}. Commit tetap bisa dilanjutkan.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <button className="cm-btn-secondary" onClick={onCancel} disabled={busy}>Kembali</button>
          <button className="cm-btn-primary" onClick={onConfirm} disabled={busy || blockers.length > 0}>
            <GitCommit className="h-4 w-4" /> {busy ? 'Mengirim...' : 'Commit & push'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

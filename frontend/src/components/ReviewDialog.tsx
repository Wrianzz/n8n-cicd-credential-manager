import { useEffect, useRef } from 'react'
import type { MappingChange } from '../lib/mapping'
import { ChangeValue } from './HistoryPage'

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
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-md border border-edge bg-panel p-0 text-ink backdrop:bg-black/70"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel() }}
    >
      <div className="flex max-h-[80vh] flex-col">
        <div className="border-b border-line px-6 py-4">
          <h2 id="review-title" className="text-2xl">Tinjau perubahan</h2>
          <p className="text-muted">Akan di-push ke <span className="break-all font-mono text-xs">{branchName}</span></p>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-4">
          {groups.map((group) => (
            <section key={group.workflowId}>
              <h3 className="text-base">{group.title}</h3>
              <ul className="mt-1 divide-y divide-line border-y border-line">
                {group.changes.map((change) => (
                  <li key={change.nodeName} className="grid gap-x-4 py-2.5 sm:grid-cols-2">
                    <span className="break-words font-semibold">{change.nodeName}</span>
                    <ChangeValue change={change} />
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {blockers.length > 0 && <p className="notice-bad">Belum bisa di-commit. Perbaiki dulu: {blockers.join(', ')}.</p>}
          {blockers.length === 0 && unfilled.length > 0 && <p className="notice-warn">Masih ada node yang belum diisi: {unfilled.join(', ')}. Commit tetap bisa dilanjutkan.</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
          <button className="btn-secondary" onClick={onCancel} disabled={busy}>Kembali</button>
          <button className="btn-primary" onClick={onConfirm} disabled={busy || blockers.length > 0}>{busy ? 'Mengirim...' : 'Commit & push'}</button>
        </div>
      </div>
    </dialog>
  )
}

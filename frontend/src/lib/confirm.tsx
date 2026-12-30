import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export type ConfirmOptions = {
  title: string
  body?: ReactNode
  confirmLabel: string
  cancelLabel?: string
}

const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false)

/** Pengganti window.confirm: `if (await confirm({ ... }))`. */
export const useConfirm = () => useContext(ConfirmContext)

function ConfirmDialog({ options, onClose }: { options: ConfirmOptions; onClose: (confirmed: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-md border border-edge bg-panel p-0 text-ink backdrop:bg-black/70"
      onCancel={(event) => { event.preventDefault(); onClose(false) }}
      onClick={(event) => { if (event.target === dialog.current) onClose(false) }}
    >
      <div className="p-6">
        <h2 id="confirm-title" className="text-balance break-words text-2xl leading-tight">{options.title}</h2>
        {options.body && <div className="mt-3 space-y-3 text-muted">{options.body}</div>}
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => onClose(false)}>{options.cancelLabel ?? 'Batal'}</button>
          <button className="btn-primary" autoFocus onClick={() => onClose(true)}>{options.confirmLabel}</button>
        </div>
      </div>
    </dialog>
  )
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{ options: ConfirmOptions; resolve: (confirmed: boolean) => void } | null>(null)
  const confirm = useRef((options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ options, resolve }))).current

  function close(confirmed: boolean) {
    request?.resolve(confirmed)
    setRequest(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && <ConfirmDialog options={request.options} onClose={close} />}
    </ConfirmContext.Provider>
  )
}

import { createContext, useContext, type AnchorHTMLAttributes, type MouseEvent } from 'react'

type Navigation = {
  /** Pindah halaman dan menambah riwayat browser. */
  navigate: (path: string) => void
  /** Mengganti URL saat ini, misalnya saat filter berubah. */
  replace: (path: string) => void
}

export const NavigationContext = createContext<Navigation>({ navigate: () => {}, replace: () => {} })
export const useNavigation = () => useContext(NavigationContext)

/** Tautan biasa, jadi Ctrl+klik dan klik tengah tetap membuka tab baru. */
export function Link({ to, ...props }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate } = useNavigation()
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    props.onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to)
  }
  return <a {...props} href={to} onClick={handleClick} />
}

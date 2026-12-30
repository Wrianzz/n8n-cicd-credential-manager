import { useState } from 'react'
import type { N8nCredentialOption } from '../types'

type Props = {
  credentials: N8nCredentialOption[]
  selectedId: string
  /** Jumlah node per tipe credential. */
  nodeCounts: Map<string, number>
  /** Jumlah node per tipe yang belum punya credential yang berlaku. */
  needCounts: Map<string, number>
  disabled: boolean
  onSelect: (id: string) => void
}

export function CredentialPicker({ credentials, selectedId, nodeCounts, needCounts, disabled, onSelect }: Props) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const usable = credentials.filter((item) => nodeCounts.has(item.type))
  const unusedCount = credentials.length - usable.length
  const matches = usable.filter((item) => !keyword || item.name.toLowerCase().includes(keyword) || item.type.toLowerCase().includes(keyword))
  const types = [...new Set(matches.map((item) => item.type))]
    .sort((a, b) => (needCounts.get(b) ?? 0) - (needCounts.get(a) ?? 0) || a.localeCompare(b))

  return (
    <section aria-label="Pilih credential" className="lg:sticky lg:top-8">
      <input type="search" className="field" aria-label="Cari credential" placeholder="Cari credential atau tipe" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="mt-3 max-h-56 space-y-4 overflow-y-auto pr-1 lg:max-h-[calc(100vh-9rem)]">
        {types.map((type) => (
          <div key={type}>
            <h3 className="flex items-baseline justify-between gap-2 px-3 text-sm">
              <span className="break-all">{type}</span>
              <span className={`shrink-0 font-sans text-xs font-normal ${needCounts.get(type) ? 'text-warn' : 'text-muted'}`}>
                {needCounts.get(type) ? `${needCounts.get(type)} node butuh` : 'semua terisi'}
              </span>
            </h3>
            <ul className="mt-1">
              {matches.filter((item) => item.type === type).map((item) => (
                <li key={item.id}>
                  <button aria-pressed={item.id === selectedId} disabled={disabled} onClick={() => onSelect(item.id)}
                    className={`w-full break-words rounded px-3 py-1.5 text-left ${item.id === selectedId ? 'bg-accent font-semibold text-accent-ink' : 'hover:bg-raised disabled:text-muted'}`}>
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {types.length === 0 && <p className="px-3 text-muted">Tidak ada credential yang cocok.</p>}
        {unusedCount > 0 && !keyword && <p className="px-3 text-xs text-muted">{unusedCount} credential lain disembunyikan karena tidak ada node yang tipenya cocok.</p>}
      </div>
    </section>
  )
}

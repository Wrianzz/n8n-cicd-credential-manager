import type { NodeRow } from '../lib/mapping'
import { Empty } from './Page'
import { Wire } from './Wire'

type Props = {
  rows: NodeRow[]
  /** Keterangan per node, misalnya alasan isi otomatis. */
  notes: Record<string, string>
  disabled: boolean
  onSelect: (nodeName: string, credential: { id: string; name: string } | null) => void
}

const SELECT_BORDER: Partial<Record<NodeRow['status'], string>> = {
  empty: 'border-dashed border-warn text-warn',
  missing: 'border-bad',
  renamed: 'border-warn'
}

function CredentialEnd({ row, note, disabled, onSelect }: { row: NodeRow; note?: string; disabled: boolean; onSelect: Props['onSelect'] }) {
  if (row.status === 'unmappable') {
    return <p className="flex min-h-14 items-center rounded border border-dashed border-bad px-4 py-2 text-xs">Tidak bisa diisi: nama node ini dobel, atau node-nya punya lebih dari satu tipe credential. Perbaiki dulu di n8n.</p>
  }

  if (row.status === 'orphan') {
    return (
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded border border-dashed border-bad px-4 py-2">
        <span className="min-w-0"><span className="block break-words font-semibold">{row.entry?.credentialName}</span><span className="text-xs text-bad">Node-nya sudah dihapus atau di-rename di n8n</span></span>
        <button className="link" disabled={disabled} onClick={() => onSelect(row.nodeName, null)}>Hapus</button>
      </div>
    )
  }

  const selectedId = row.entry?.credentialId ?? ''
  const isListed = row.candidates.some((item) => item.id === selectedId)

  return (
    <div>
      <select
        className={`field h-14 pl-4 font-semibold ${SELECT_BORDER[row.status] ?? ''}`}
        aria-label={`Credential untuk ${row.nodeName}`}
        value={selectedId}
        disabled={disabled}
        onChange={(event) => onSelect(row.nodeName, row.candidates.find((item) => item.id === event.target.value) ?? null)}
      >
        <option value="">{row.status === 'disabled' ? 'Belum diisi, node nonaktif' : 'Belum diisi'}</option>
        {selectedId && !isListed && <option value={selectedId}>{row.entry?.credentialName}</option>}
        {row.candidates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      {row.status === 'missing' && <p className="mt-1 text-xs text-bad">“{row.entry?.credentialName}” tidak ada di n8n atau tipenya tidak cocok. Pilih penggantinya.</p>}
      {row.status === 'renamed' && row.currentName && (
        <p className="mt-1 text-xs text-warn">
          Di file tertulis “{row.entry?.credentialName}”.{' '}
          <button className="link" disabled={disabled} onClick={() => onSelect(row.nodeName, { id: selectedId, name: row.currentName! })}>Perbarui namanya</button>
        </p>
      )}
      {row.status === 'empty' && row.candidates.length === 0 && <p className="mt-1 text-xs text-muted">Tidak ada credential bertipe {row.credentialType} di n8n.</p>}
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  )
}

export function MappingTable({ rows, notes, disabled, onSelect }: Props) {
  if (rows.length === 0) return <Empty text="Workflow ini tidak punya node yang butuh credential." />

  return (
    <ul className="space-y-4 px-5 py-5 md:space-y-2.5">
      {rows.map((row) => (
        <li key={row.nodeName} className="grid md:grid-cols-[minmax(0,1fr)_minmax(6.5rem,0.35fr)_minmax(0,1fr)]">
          <div className={`flex min-h-14 flex-col justify-center self-start rounded border px-4 py-2 ${row.status === 'orphan' ? 'border-dashed border-bad' : 'border-line bg-raised'}`}>
            <p className="break-words font-semibold">{row.nodeName}</p>
            <p className="break-words text-xs text-muted">{[row.credentialType, row.sourceName && `asalnya ${row.sourceName}`].filter(Boolean).join(', ')}</p>
          </div>
          <Wire status={row.status} />
          <CredentialEnd row={row} note={notes[row.nodeName]} disabled={disabled} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  )
}

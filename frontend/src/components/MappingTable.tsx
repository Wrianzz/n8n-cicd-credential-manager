import { Trash2 } from 'lucide-react'
import type { NodeRow, NodeStatus } from '../lib/mapping'

type Props = {
  rows: NodeRow[]
  /** Keterangan per node, misalnya alasan isi otomatis. */
  notes: Record<string, string>
  disabled: boolean
  onSelect: (nodeName: string, credential: { id: string; name: string } | null) => void
}

const STATUS: Record<NodeStatus, { label: string; className: string }> = {
  ready: { label: 'Siap', className: 'bg-emerald-50 text-emerald-700' },
  renamed: { label: 'Nama berubah', className: 'bg-amber-50 text-amber-800' },
  missing: { label: 'Credential hilang', className: 'bg-rose-50 text-rose-700' },
  empty: { label: 'Belum diisi', className: 'bg-amber-50 text-amber-800' },
  disabled: { label: 'Node nonaktif', className: 'bg-slate-100 text-slate-600' },
  unmappable: { label: 'Tidak bisa diisi', className: 'bg-rose-50 text-rose-700' },
  orphan: { label: 'Node tidak ada', className: 'bg-rose-50 text-rose-700' }
}

function CredentialCell({ row, note, disabled, onSelect }: { row: NodeRow; note?: string; disabled: boolean; onSelect: Props['onSelect'] }) {
  if (row.status === 'unmappable') {
    return <p className="text-sm text-slate-600">Nama node ini dobel, atau node-nya punya lebih dari satu tipe credential. Perbaiki dulu di n8n.</p>
  }

  if (row.status === 'orphan') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{row.entry?.credentialName}. Node ini sudah dihapus atau di-rename di n8n.</p>
        <button className="cm-btn-secondary" disabled={disabled} onClick={() => onSelect(row.nodeName, null)}>
          <Trash2 className="h-4 w-4" /> Hapus
        </button>
      </div>
    )
  }

  const selectedId = row.entry?.credentialId ?? ''
  const isListed = row.candidates.some((item) => item.id === selectedId)

  return (
    <div>
      <select
        className="cm-input"
        aria-label={`Credential untuk ${row.nodeName}`}
        value={selectedId}
        disabled={disabled}
        onChange={(event) => onSelect(row.nodeName, row.candidates.find((item) => item.id === event.target.value) ?? null)}
      >
        <option value="">Belum diisi</option>
        {selectedId && !isListed && <option value={selectedId}>{row.entry?.credentialName}</option>}
        {row.candidates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      {row.status === 'missing' && (
        <p className="mt-1 text-xs text-rose-700">“{row.entry?.credentialName}” tidak ada di n8n atau tipenya tidak cocok. Pilih penggantinya.</p>
      )}
      {row.status === 'renamed' && row.currentName && (
        <p className="mt-1 text-xs text-amber-800">
          Di file tertulis “{row.entry?.credentialName}”.{' '}
          <button className="font-medium underline" disabled={disabled} onClick={() => onSelect(row.nodeName, { id: selectedId, name: row.currentName! })}>
            Perbarui namanya
          </button>
        </p>
      )}
      {row.status === 'empty' && row.candidates.length === 0 && (
        <p className="mt-1 text-xs text-slate-500">Tidak ada credential bertipe {row.credentialType} di n8n.</p>
      )}
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  )
}

export function MappingTable({ rows, notes, disabled, onSelect }: Props) {
  if (rows.length === 0) {
    return <p className="px-5 py-8 text-center text-sm text-slate-500">Workflow ini tidak punya node yang butuh credential.</p>
  }

  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((row) => (
        <li key={row.nodeName} className="grid gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_9rem] md:items-center">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-slate-900">{row.nodeName}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-slate-500">
              <span className="font-mono">{row.credentialType}</span>
              {row.sourceName && <span>· asalnya {row.sourceName}</span>}
            </p>
          </div>
          <CredentialCell row={row} note={notes[row.nodeName]} disabled={disabled} onSelect={onSelect} />
          <span className={`cm-badge justify-self-start md:justify-self-end ${STATUS[row.status].className}`}>{STATUS[row.status].label}</span>
        </li>
      ))}
    </ul>
  )
}

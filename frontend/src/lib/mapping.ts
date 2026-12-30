import type { CredentialEntry, CredentialNodeOption, MapItem, N8nCredentialOption } from '../types'

/**
 * ready      credential dipilih dan masih ada di n8n
 * renamed    credential masih ada, tapi namanya di n8n sudah berubah
 * missing    credential sudah tidak ada di n8n, atau tipenya tidak cocok
 * empty      belum dipilih
 * disabled   node nonaktif di n8n, jadi tidak wajib diisi
 * unmappable nama node dobel atau punya lebih dari satu tipe credential
 * orphan     ada di file mapping, tapi node-nya sudah tidak ada di workflow
 */
export type NodeStatus = 'ready' | 'renamed' | 'missing' | 'empty' | 'disabled' | 'unmappable' | 'orphan'

export type NodeRow = {
  nodeName: string
  credentialType: string
  sourceName: string | null
  entry: CredentialEntry | null
  /** Pilihan credential yang tipenya cocok. */
  candidates: N8nCredentialOption[]
  /** Nama credential di n8n sekarang, kalau ditemukan. */
  currentName: string | null
  status: NodeStatus
}

export type MappingChange = { nodeName: string; before: string | null; after: string | null }

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ')
const sameNode = (a: string, b: string) => normalize(a) === normalize(b)

export function cleanEntries(entries: CredentialEntry[]): CredentialEntry[] {
  return entries.map((entry) => ({
    nodeName: entry.nodeName.trim(),
    credentialName: entry.credentialName.trim(),
    credentialId: entry.credentialId.trim()
  }))
}

export function buildRows(map: MapItem, credentials: N8nCredentialOption[], credentialsAvailable: boolean): NodeRow[] {
  const optionsByNode = new Map<string, CredentialNodeOption[]>()
  for (const option of map.credentialNodeOptions) {
    optionsByNode.set(option.nodeName, [...(optionsByNode.get(option.nodeName) ?? []), option])
  }

  const rows = [...optionsByNode].map(([nodeName, options]): NodeRow => {
    const [option] = options
    const entry = map.map.entries.find((item) => sameNode(item.nodeName, nodeName)) ?? null
    const candidates = credentials.filter((item) => item.type === option.credentialType)
    const current = candidates.find((item) => item.id === entry?.credentialId)

    let status: NodeStatus
    if (options.length > 1) status = 'unmappable'
    else if (!entry) status = option.disabled ? 'disabled' : 'empty'
    else if (!credentialsAvailable) status = 'ready'
    else if (!current) status = 'missing'
    else status = normalize(current.name) === normalize(entry.credentialName) ? 'ready' : 'renamed'

    return {
      nodeName,
      credentialType: [...new Set(options.map((item) => item.credentialType))].join(', '),
      sourceName: option.sourceCredentialName,
      entry,
      candidates,
      currentName: current?.name ?? null,
      status
    }
  })

  const orphans = map.map.entries
    .filter((entry) => ![...optionsByNode.keys()].some((nodeName) => sameNode(nodeName, entry.nodeName)))
    .map((entry): NodeRow => ({
      nodeName: entry.nodeName, credentialType: '', sourceName: null, entry, candidates: [], currentName: null, status: 'orphan'
    }))

  return [...rows, ...orphans]
}

/** Mengganti satu mapping. Urutan file asli dipertahankan supaya diff di Git tetap kecil. */
export function setCredential(
  entries: CredentialEntry[],
  original: CredentialEntry[],
  nodeName: string,
  credential: { id: string; name: string } | null
): CredentialEntry[] {
  const existing = entries.find((entry) => sameNode(entry.nodeName, nodeName))
  const others = entries.filter((entry) => !sameNode(entry.nodeName, nodeName))
  if (!credential) return others

  const position = (entry: CredentialEntry) => {
    const index = original.findIndex((item) => sameNode(item.nodeName, entry.nodeName))
    return index === -1 ? original.length : index
  }
  const next = { nodeName: existing?.nodeName ?? nodeName, credentialName: credential.name, credentialId: credential.id }
  return [...others, next].sort((a, b) => position(a) - position(b))
}

export function describeChanges(before: CredentialEntry[], after: CredentialEntry[]): MappingChange[] {
  const names = [...new Set([...before, ...after].map((entry) => normalize(entry.nodeName)))]
  return names.flatMap((nodeName) => {
    const previous = before.filter((entry) => sameNode(entry.nodeName, nodeName))
    const next = after.filter((entry) => sameNode(entry.nodeName, nodeName))
    if (JSON.stringify(previous) === JSON.stringify(next)) return []
    // Dua credential bisa bernama sama, jadi ID ditampilkan kalau namanya saja tidak membedakan.
    const sameNames = previous.map((entry) => entry.credentialName).join() === next.map((entry) => entry.credentialName).join()
    const label = (list: CredentialEntry[]) =>
      list.map((entry) => (sameNames ? `${entry.credentialName} (${entry.credentialId})` : entry.credentialName)).join(' + ') || null
    return [{ nodeName, before: label(previous), after: label(next) }]
  })
}

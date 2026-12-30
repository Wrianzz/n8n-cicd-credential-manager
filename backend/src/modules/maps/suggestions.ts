import type { CredentialMap } from '../../types.js'
import type { N8nCredential } from './credentials.service.js'
import { extractCredentialNodeOptions, type CredentialNodeOption } from './validation.js'

/** Satu keputusan mapping yang sudah pernah di-commit: credential asal X dipetakan ke credential Y. */
export type MappingChoice = {
  workflowId: string
  sourceKey: string
  credentialId: string
}

export type CredentialSuggestion = {
  nodeName: string
  credentialId: string
  credentialName: string
  reason: 'history' | 'name' | 'only_option'
  /** Jumlah workflow yang memakai pilihan ini; hanya diisi untuk reason 'history'. */
  workflowCount?: number
}

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ')

function sourceKey(option: CredentialNodeOption): string | null {
  if (!option.sourceCredentialId) return null
  return JSON.stringify([option.credentialType, option.sourceCredentialId, option.sourceCredentialName])
}

/** Node dengan nama dobel atau lebih dari satu tipe credential tidak bisa di-mapping lewat nodeName. */
function mappableOptions(options: CredentialNodeOption[]): CredentialNodeOption[] {
  const counts = new Map<string, number>()
  for (const option of options) counts.set(option.nodeName, (counts.get(option.nodeName) ?? 0) + 1)
  return options.filter((option) => counts.get(option.nodeName) === 1)
}

export function collectMappingChoices(workflowId: string, workflow: unknown, map: CredentialMap): MappingChoice[] {
  const keyByNode = new Map(mappableOptions(extractCredentialNodeOptions(workflow)).map((option) => [option.nodeName, sourceKey(option)]))
  const choices: MappingChoice[] = []

  for (const entry of map.entries ?? []) {
    const key = keyByNode.get(normalize(String(entry.nodeName ?? '')))
    if (key && entry.credentialId) choices.push({ workflowId, sourceKey: key, credentialId: entry.credentialId })
  }
  return choices
}

/**
 * Urutan: pilihan yang sama di workflow lain, lalu nama yang sama, lalu satu-satunya credential
 * bertipe itu. Kalau workflow lain memilih credential yang berbeda-beda, node dibiarkan kosong.
 */
export function suggestCredentials(input: {
  options: CredentialNodeOption[]
  choices: MappingChoice[]
  credentials: N8nCredential[]
}): CredentialSuggestion[] {
  const suggestions: CredentialSuggestion[] = []

  for (const option of mappableOptions(input.options)) {
    const candidates = input.credentials.filter((credential) => credential.type === option.credentialType)
    const suggest = (credential: N8nCredential, reason: CredentialSuggestion['reason'], workflowCount?: number) => {
      suggestions.push({ nodeName: option.nodeName, credentialId: credential.id, credentialName: credential.name, reason, workflowCount })
    }

    const key = sourceKey(option)
    const history = key
      ? input.choices.filter((choice) => choice.sourceKey === key && candidates.some((item) => item.id === choice.credentialId))
      : []

    if (history.length > 0) {
      if (new Set(history.map((choice) => choice.credentialId)).size > 1) continue
      const credential = candidates.find((item) => item.id === history[0].credentialId)!
      suggest(credential, 'history', new Set(history.map((choice) => choice.workflowId)).size)
      continue
    }

    const sourceName = normalize(option.sourceCredentialName ?? '').toLowerCase()
    const sameName = sourceName ? candidates.filter((item) => normalize(item.name).toLowerCase() === sourceName) : []
    if (sameName.length === 1) suggest(sameName[0], 'name')
    else if (candidates.length === 1) suggest(candidates[0], 'only_option')
  }

  return suggestions
}

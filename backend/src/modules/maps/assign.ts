import type { CredentialEntry } from '../../types.js'
import type { N8nCredential } from './credentials.service.js'
import type { ScannedBranch, ScannedMap } from './repository-scan.js'
import { extractCredentialNodeOptions } from './validation.js'

/** Satu node yang bisa dipasangi credential, beserta isi mapping-nya sekarang. */
export type AssignableNode = {
  mapWorkflowId: string
  /** null kalau node ada di workflow utamanya, bukan di sub-workflow. */
  subworkflowName: string | null
  nodeName: string
  credentialType: string
  sourceName: string | null
  currentId: string | null
  currentName: string | null
}

export type AssignableWorkflow = {
  workflowId: string
  workflowName: string | null
  nodes: AssignableNode[]
}

export type NodeAssignment = {
  mapWorkflowId: string
  nodeName: string
  /** Credential yang dilihat user saat memilih node; null kalau belum diisi. */
  expectedCredentialId: string | null
}

const normalize = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ')

function findEntry(entries: CredentialEntry[], nodeName: string): CredentialEntry | undefined {
  return entries.find((entry) => normalize(entry.nodeName) === normalize(nodeName))
}

/** Node nonaktif, dan node yang namanya dobel atau tipe credential-nya lebih dari satu, tidak disertakan. */
export function listAssignableWorkflows(branches: ScannedBranch[]): AssignableWorkflow[] {
  return branches.map((branch) => ({
    workflowId: branch.workflowId,
    workflowName: branch.workflowName,
    nodes: branch.maps.flatMap((scanned) => {
      const options = extractCredentialNodeOptions(scanned.workflow)
      const counts = new Map<string, number>()
      for (const option of options) counts.set(option.nodeName, (counts.get(option.nodeName) ?? 0) + 1)

      return options.filter((option) => !option.disabled && counts.get(option.nodeName) === 1).map((option): AssignableNode => {
        const entry = findEntry(scanned.map.entries, option.nodeName)
        return {
          mapWorkflowId: scanned.workflowId,
          subworkflowName: scanned.workflowId === branch.workflowId ? null : scanned.workflowName ?? scanned.workflowId,
          nodeName: option.nodeName,
          credentialType: option.credentialType,
          sourceName: option.sourceCredentialName,
          currentId: normalize(entry?.credentialId) || null,
          currentName: normalize(entry?.credentialName) || null
        }
      })
    })
  })).filter((workflow) => workflow.nodes.length > 0)
}

/** Node yang isinya sudah berbeda dari yang dilihat user saat memilih. */
export function findStaleNodes(scanned: ScannedMap, assignments: NodeAssignment[]): string[] {
  return assignments
    .filter((item) => (normalize(findEntry(scanned.map.entries, item.nodeName)?.credentialId) || null) !== item.expectedCredentialId)
    .map((item) => item.nodeName)
}

/** Entri yang sudah ada diganti di tempatnya, yang belum ada ditambahkan di akhir. Entri lain tidak disentuh. */
export function assignCredential(entries: CredentialEntry[], nodeNames: string[], credential: N8nCredential): CredentialEntry[] {
  const pending = new Set(nodeNames.map(normalize))
  const assigned = new Set<string>()
  const result: CredentialEntry[] = []

  for (const entry of entries) {
    const nodeName = normalize(entry.nodeName)
    if (assigned.has(nodeName)) continue
    if (!pending.has(nodeName)) { result.push(entry); continue }
    result.push({ nodeName: entry.nodeName, credentialName: credential.name, credentialId: credential.id })
    assigned.add(nodeName)
  }
  for (const nodeName of pending) {
    if (!assigned.has(nodeName)) result.push({ nodeName, credentialName: credential.name, credentialId: credential.id })
  }
  return result
}

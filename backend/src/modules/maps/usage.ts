import type { CredentialEntry } from '../../types.js'
import type { N8nCredential } from './credentials.service.js'
import type { ScannedBranch, ScannedMap } from './repository-scan.js'
import { extractCredentialNodeOptions } from './validation.js'

export type CredentialUsage = {
  credentialId: string
  credentialName: string
  credentialType: string
  /** null kalau daftar credential n8n tidak bisa dimuat. */
  existsInN8n: boolean | null
  workflows: Array<{
    workflowId: string
    workflowName: string | null
    nodes: Array<{ nodeName: string; subworkflowName: string | null }>
  }>
}

const normalize = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ')

/** Tipe credential per node. Node yang namanya dobel atau tipenya lebih dari satu dilewati. */
function credentialTypeByNode(scanned: ScannedMap): Map<string, string> {
  const types = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const option of extractCredentialNodeOptions(scanned.workflow)) {
    if (types.has(option.nodeName)) ambiguous.add(option.nodeName)
    types.set(option.nodeName, option.credentialType)
  }
  for (const nodeName of ambiguous) types.delete(nodeName)
  return types
}

export function collectCredentialUsage(branches: ScannedBranch[], credentials: N8nCredential[] | null): CredentialUsage[] {
  const usages = new Map<string, CredentialUsage>()

  for (const branch of branches) {
    for (const scanned of branch.maps) {
      const types = credentialTypeByNode(scanned)
      for (const entry of scanned.map.entries) {
        const nodeName = normalize(entry.nodeName)
        const credentialId = normalize(entry.credentialId)
        const credentialType = types.get(nodeName)
        if (!credentialType || !credentialId) continue

        const key = JSON.stringify([credentialId, credentialType])
        const current = credentials?.find((item) => item.id === credentialId)
        const usage = usages.get(key) ?? {
          credentialId,
          credentialName: current?.name ?? entry.credentialName,
          credentialType,
          existsInN8n: credentials ? current?.type === credentialType : null,
          workflows: []
        }
        usages.set(key, usage)

        let workflow = usage.workflows.find((item) => item.workflowId === branch.workflowId)
        if (!workflow) {
          workflow = { workflowId: branch.workflowId, workflowName: branch.workflowName, nodes: [] }
          usage.workflows.push(workflow)
        }
        workflow.nodes.push({
          nodeName,
          subworkflowName: scanned.workflowId === branch.workflowId ? null : scanned.workflowName ?? scanned.workflowId
        })
      }
    }
  }

  return [...usages.values()]
}

/** Mengganti credential di satu mapping. Hanya node yang tipenya cocok dengan credential baru yang diubah. */
export function replaceCredential(scanned: ScannedMap, fromCredentialId: string, to: N8nCredential): { entries: CredentialEntry[]; changedNodes: string[] } {
  const types = credentialTypeByNode(scanned)
  const changedNodes: string[] = []
  const entries = scanned.map.entries.map((entry) => {
    const nodeName = normalize(entry.nodeName)
    if (normalize(entry.credentialId) !== fromCredentialId || types.get(nodeName) !== to.type) return entry
    changedNodes.push(nodeName)
    return { ...entry, credentialId: to.id, credentialName: to.name }
  })
  return { entries, changedNodes }
}

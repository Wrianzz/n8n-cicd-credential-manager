import type { N8nCredential } from './credentials.service.js'
import type { ScannedBranch } from './repository-scan.js'
import { listAssignableWorkflows } from './assign.js'

/**
 * complete    semua node yang butuh credential sudah terisi
 * incomplete  ada node yang belum diisi
 * broken      ada credential yang sudah tidak ada di n8n, atau file di branch tidak bisa dibaca
 * unneeded    tidak ada node yang butuh credential
 */
export type WorkflowStatus = 'complete' | 'incomplete' | 'broken' | 'unneeded'

export type WorkflowSummary = {
  workflowId: string
  status: WorkflowStatus
  ready: number
  empty: number
  missing: number
  unreadable: boolean
}

export function summarizeWorkflow(branch: ScannedBranch, credentials: N8nCredential[] | null): WorkflowSummary {
  const nodes = listAssignableWorkflows([branch])[0]?.nodes ?? []
  const typeById = new Map((credentials ?? []).map((credential) => [credential.id, credential.type]))
  const empty = nodes.filter((node) => !node.currentId).length
  // Tanpa daftar credential n8n, credential yang hilang tidak bisa dibedakan, jadi dianggap siap.
  const missing = credentials ? nodes.filter((node) => node.currentId && typeById.get(node.currentId) !== node.credentialType).length : 0
  const unreadable = !branch.maps.some((map) => map.workflowId === branch.workflowId)

  let status: WorkflowStatus = 'complete'
  if (unreadable || missing > 0) status = 'broken'
  else if (nodes.length === 0) status = 'unneeded'
  else if (empty > 0) status = 'incomplete'

  return { workflowId: branch.workflowId, status, ready: nodes.length - empty - missing, empty, missing, unreadable }
}

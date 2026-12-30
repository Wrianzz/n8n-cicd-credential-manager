import type {
  CredentialMap,
  N8nNode,
  N8nWorkflow,
  ValidationIssue,
  ValidationResponse,
  WorkflowMapInput
} from '../../types.js'
import type { N8nCredential } from './credentials.service.js'
import { CredentialMapSchema } from './map.schema.js'

function countBySeverity(results: ValidationIssue[]): ValidationResponse['summary'] {
  return {
    error: results.filter((r) => r.severity === 'error').length,
    warning: results.filter((r) => r.severity === 'warning').length,
    info: results.filter((r) => r.severity === 'info').length
  }
}

function normalizeName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
}

/**
 * File workflow kamu bentuknya:
 *
 * [
 *   {
 *     "active": false,
 *     "connections": {},
 *     "nodes": []
 *   }
 * ]
 *
 * Jadi nodes bukan di workflow.nodes, tapi di workflow[0].nodes.
 *
 * Function ini dibuat supaya support:
 * - { nodes: [] }
 * - [ { nodes: [] } ]
 * - { data: { nodes: [] } }
 * - { workflow: { nodes: [] } }
 * - { workflowData: { nodes: [] } }
 */
export function extractWorkflowObject(rawWorkflow: unknown): N8nWorkflow {
  if (!rawWorkflow) {
    return {}
  }

  if (Array.isArray(rawWorkflow)) {
    const firstWithNodes = rawWorkflow.find((item) => {
      return item && typeof item === 'object' && Array.isArray((item as any).nodes)
    })

    return (firstWithNodes ?? rawWorkflow[0] ?? {}) as N8nWorkflow
  }

  if (typeof rawWorkflow !== 'object') {
    return {}
  }

  const workflow = rawWorkflow as any

  if (Array.isArray(workflow.nodes)) {
    return workflow
  }

  if (workflow.data && Array.isArray(workflow.data.nodes)) {
    return workflow.data
  }

  if (workflow.workflow && Array.isArray(workflow.workflow.nodes)) {
    return workflow.workflow
  }

  if (workflow.workflowData && Array.isArray(workflow.workflowData.nodes)) {
    return workflow.workflowData
  }

  if (workflow.result && Array.isArray(workflow.result.nodes)) {
    return workflow.result
  }

  return workflow
}

export function extractWorkflowNodes(rawWorkflow: unknown): N8nNode[] {
  const workflow = extractWorkflowObject(rawWorkflow)

  if (Array.isArray(workflow.nodes)) {
    return workflow.nodes
  }

  return []
}

function issue(input: ValidationIssue): ValidationIssue {
  return input
}

/** Credential key yang dipakai node. Lebih dari satu berarti ambigu. */
function effectiveCredentialKeys(node: N8nNode): string[] {
  const keys = Object.keys(node.credentials ?? {})
  const genericAuthType = node.parameters?.genericAuthType
  return keys.length > 1 && typeof genericAuthType === 'string' && keys.includes(genericAuthType)
    ? [genericAuthType]
    : keys
}

export type CredentialNodeOption = {
  nodeName: string
  credentialType: string
  /** Credential yang tersimpan di workflow JSON, yaitu milik environment asal. */
  sourceCredentialId: string | null
  sourceCredentialName: string | null
  disabled: boolean
}

export function extractCredentialNodeOptions(rawWorkflow: unknown): CredentialNodeOption[] {
  const nodes = extractWorkflowNodes(rawWorkflow)
  const options: CredentialNodeOption[] = []

  for (const node of nodes) {
    const nodeName = normalizeName(node?.name)
    if (!nodeName) continue

    const credentialTypes = effectiveCredentialKeys(node)
    if (credentialTypes.length === 0) continue

    for (const credentialType of credentialTypes) {
      const source = node.credentials?.[credentialType]
      options.push({
        nodeName,
        credentialType,
        sourceCredentialId: source?.id ? String(source.id) : null,
        sourceCredentialName: source?.name ? String(source.name) : null,
        disabled: Boolean(node.disabled)
      })
    }
  }

  return options
}

export function validateCredentialMap(input: {
  workflowId: string
  workflow: N8nWorkflow | unknown
  map: CredentialMap
  /** Credential yang ada di n8n; null kalau daftarnya tidak bisa dimuat. */
  credentials: N8nCredential[] | null
}): ValidationResponse {
  const results: ValidationIssue[] = []

  const schema = CredentialMapSchema.safeParse(input.map)

  if (!schema.success) {
    results.push(issue({
      severity: 'error',
      code: 'MAP_SCHEMA_INVALID',
      workflowId: input.workflowId,
      message: 'Credential map tidak sesuai schema.',
      meta: schema.error.flatten()
    }))

    return {
      valid: false,
      summary: countBySeverity(results),
      results
    }
  }

  const nodes = extractWorkflowNodes(input.workflow)

  if (nodes.length === 0) {
    results.push(issue({
      severity: 'error',
      code: 'WORKFLOW_NODES_EMPTY',
      workflowId: input.workflowId,
      message:
        `Tidak bisa menemukan array nodes di workflow ${input.workflowId}. ` +
        `Kemungkinan struktur JSON workflow belum didukung validator.`,
      meta: {
        hint:
          'Workflow file mungkin berbentuk wrapper. Pastikan parser memakai extractWorkflowNodes(), bukan workflow.nodes langsung.'
      }
    }))

    return {
      valid: false,
      summary: countBySeverity(results),
      results
    }
  }

  const nodesByName = new Map<string, N8nNode[]>()

  for (const node of nodes) {
    const normalizedNodeName = normalizeName(node?.name)

    if (!normalizedNodeName) {
      continue
    }

    const list = nodesByName.get(normalizedNodeName) ?? []
    list.push(node)
    nodesByName.set(normalizedNodeName, list)
  }

  const credentialsById = new Map((input.credentials ?? []).map((credential) => [credential.id, credential]))
  const mappedNodeNames = new Set<string>()

  if (input.credentials === null) {
    results.push(issue({
      severity: 'warning',
      code: 'CREDENTIALS_UNVERIFIED',
      workflowId: input.workflowId,
      message: 'Daftar credential n8n tidak bisa dimuat, jadi ID dan tipe credential belum diperiksa.'
    }))
  }

  for (const entry of schema.data.entries) {
    const nodeName = normalizeName(entry.nodeName)
    const credentialName = normalizeName(entry.credentialName)
    const credentialId = normalizeName(entry.credentialId)

    if (!nodeName) {
      results.push(issue({
        severity: 'error',
        code: 'NODE_NAME_REQUIRED',
        workflowId: input.workflowId,
        message: 'nodeName wajib diisi.'
      }))
      continue
    }

    if (!credentialName) {
      results.push(issue({
        severity: 'error',
        code: 'CREDENTIAL_NAME_REQUIRED',
        workflowId: input.workflowId,
        nodeName,
        message: `credentialName wajib diisi untuk node '${nodeName}'.`
      }))
    }

    if (!credentialId) {
      results.push(issue({
        severity: 'error',
        code: 'CREDENTIAL_ID_REQUIRED',
        workflowId: input.workflowId,
        nodeName,
        message: `credentialId wajib diisi untuk node '${nodeName}'.`
      }))
    }

    if (mappedNodeNames.has(nodeName)) {
      results.push(issue({
        severity: 'error',
        code: 'DUPLICATE_NODE_MAPPING',
        workflowId: input.workflowId,
        nodeName,
        message: `Node '${nodeName}' di-mapping lebih dari sekali.`
      }))
      continue
    }
    mappedNodeNames.add(nodeName)

    const matches = nodesByName.get(nodeName) ?? []

    if (matches.length === 0) {
      const similarNodes = Array.from(nodesByName.keys())
        .filter((name) => {
          return (
            name.toLowerCase().includes(nodeName.toLowerCase()) ||
            nodeName.toLowerCase().includes(name.toLowerCase())
          )
        })
        .slice(0, 5)

      results.push(issue({
        severity: 'error',
        code: 'NODE_NOT_FOUND',
        workflowId: input.workflowId,
        nodeName,
        message: `Node '${nodeName}' tidak ditemukan di workflow ${input.workflowId}.`,
        meta: {
          totalNodesLoaded: nodes.length,
          similarNodes
        }
      }))
      continue
    }

    if (matches.length > 1) {
      results.push(issue({
        severity: 'error',
        code: 'NODE_NAME_AMBIGUOUS',
        workflowId: input.workflowId,
        nodeName,
        message:
          `NodeName '${nodeName}' cocok dengan lebih dari 1 node. ` +
          `Rename node di n8n agar nodeName unik.`,
        meta: {
          matchedCount: matches.length,
          nodeIds: matches.map((node) => node.id).filter(Boolean)
        }
      }))
      continue
    }

    const node = matches[0]
    const effectiveKeys = effectiveCredentialKeys(node)

    if (effectiveKeys.length === 0) {
      results.push(issue({
        severity: 'error',
        code: 'NODE_HAS_NO_CREDENTIALS',
        workflowId: input.workflowId,
        nodeName,
        message:
          `Node '${nodeName}' ditemukan, tapi node tersebut tidak memiliki credentials pada workflow JSON.`,
        meta: {
          nodeType: node.type
        }
      }))
      continue
    }
    
    if (effectiveKeys.length > 1) {
      results.push(issue({
        severity: 'error',
        code: 'CREDENTIAL_KEY_AMBIGUOUS',
        workflowId: input.workflowId,
        nodeName,
        message:
          `Node '${nodeName}' memiliki lebih dari satu credential key. ` +
          `Format map minimal tidak cukup untuk menentukan key yang dipakai.`,
        meta: {
          credentialKeys: effectiveKeys,
          nodeType: node.type
        }
      }))
      continue
    }
    
    results.push(issue({
      severity: 'info',
      code: 'CREDENTIAL_KEY_INFERRED',
      workflowId: input.workflowId,
      nodeName,
      message: `Credential key untuk node '${nodeName}' berhasil diinfer.`,
      meta: {
        inferredCredentialKey: effectiveKeys[0],
        nodeType: node.type
      }
    }))

    if (input.credentials === null) continue

    const credential = credentialsById.get(credentialId)

    if (!credential) {
      results.push(issue({
        severity: 'error',
        code: 'CREDENTIAL_NOT_FOUND',
        workflowId: input.workflowId,
        nodeName,
        message: `Credential '${credentialName}' (ID ${credentialId}) untuk node '${nodeName}' tidak ditemukan di n8n.`,
        meta: { credentialId }
      }))
      continue
    }

    if (credential.type !== effectiveKeys[0]) {
      results.push(issue({
        severity: 'error',
        code: 'CREDENTIAL_TYPE_MISMATCH',
        workflowId: input.workflowId,
        nodeName,
        message: `Node '${nodeName}' butuh credential bertipe ${effectiveKeys[0]}, tapi '${credential.name}' bertipe ${credential.type}.`,
        meta: { expectedType: effectiveKeys[0], actualType: credential.type }
      }))
    } else if (normalizeName(credential.name) !== credentialName) {
      results.push(issue({
        severity: 'warning',
        code: 'CREDENTIAL_NAME_MISMATCH',
        workflowId: input.workflowId,
        nodeName,
        message: `Nama credential untuk node '${nodeName}' tertulis '${credentialName}', padahal di n8n sekarang '${credential.name}'.`,
        meta: { credentialId, currentName: credential.name }
      }))
    }
  }

  for (const node of nodes) {
    const nodeName = normalizeName(node?.name)
    if (!nodeName || node.disabled || mappedNodeNames.has(nodeName)) continue
    if (effectiveCredentialKeys(node).length === 0) continue

    results.push(issue({
      severity: 'warning',
      code: 'NODE_NOT_MAPPED',
      workflowId: input.workflowId,
      nodeName,
      message: `Node '${nodeName}' butuh credential tapi belum di-mapping.`,
      meta: { credentialTypes: effectiveCredentialKeys(node) }
    }))
  }

  return {
    valid: results.every((r) => r.severity !== 'error'),
    summary: countBySeverity(results),
    results
  }
}

export function mergeValidationResponses(responses: ValidationResponse[]): ValidationResponse {
  const results = responses.flatMap((response) => response.results)

  return {
    valid: results.every((r) => r.severity !== 'error'),
    summary: countBySeverity(results),
    results
  }
}

/**
 * Referensi workflow di n8n bisa berupa string ID (versi lama) atau resource locator
 * `{ __rl: true, mode: 'list' | 'id' | 'url', value }`. Expression (`={{ ... }}`)
 * tidak bisa ditentukan secara statis, jadi diabaikan.
 */
function resolveWorkflowReference(reference: unknown): string | null {
  if (reference && typeof reference === 'object') {
    const { value, mode, id } = reference as Record<string, unknown>
    if (mode === 'url' && typeof value === 'string') {
      return value.match(/\/workflow\/([A-Za-z0-9_-]+)/)?.[1] ?? null
    }
    return resolveWorkflowReference(value ?? id)
  }

  if (typeof reference !== 'string') return null
  const workflowId = reference.trim()
  return /^[A-Za-z0-9_-]+$/.test(workflowId) ? workflowId : null
}

export function extractSelectedSubworkflowIds(workflow: N8nWorkflow | unknown): string[] {
  const ids = new Set<string>()

  for (const node of extractWorkflowNodes(workflow)) {
    // Node "n8n" juga punya parameter workflowId, tapi itu target API, bukan sub-workflow.
    if (node.type === 'n8n-nodes-base.n8n') continue

    const params = node.parameters ?? {}
    for (const candidate of [params.workflowId, params.workflow, params.workflowIdentifier]) {
      const workflowId = resolveWorkflowReference(candidate)
      if (workflowId) ids.add(workflowId)
    }
  }

  return Array.from(ids)
}

export function assertMapScope(input: {
  mainWorkflowId: string
  selectedSubworkflowIds: string[]
  maps: WorkflowMapInput[]
}): ValidationResponse | null {
  const allowed = new Set([
    input.mainWorkflowId,
    ...input.selectedSubworkflowIds
  ])

  const outOfScope = input.maps
    .filter((map) => !allowed.has(map.workflowId))
    .map((map) => map.workflowId)

  if (outOfScope.length === 0) {
    return null
  }

  const results: ValidationIssue[] = outOfScope.map((workflowId) => ({
    severity: 'error',
    code: 'WORKFLOW_MAP_OUT_OF_SCOPE',
    workflowId,
    message:
      `Workflow map ${workflowId} tidak termasuk workflow utama atau sub-workflow yang dipanggilnya.`
  }))

  return {
    valid: false,
    summary: countBySeverity(results),
    results
  }
}
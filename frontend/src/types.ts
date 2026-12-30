export type BranchInfo = {
  branchName: string
  workflowId: string
  workflowName: string | null
  folderPath: string | null
  teamFolder: string | null
  headSha: string
  status: 'active'
}

export type CredentialEntry = {
  nodeName: string
  credentialName: string
  credentialId: string
}

export type CredentialMap = {
  entries: CredentialEntry[]
}


export type CredentialNodeOption = {
  nodeName: string
  credentialType: string
  sourceCredentialId: string | null
  sourceCredentialName: string | null
  disabled: boolean
}

export type CredentialSuggestion = {
  nodeName: string
  credentialId: string
  credentialName: string
  reason: 'history' | 'name' | 'only_option'
  workflowCount?: number
}

export type MapItem = {
  workflowId: string
  type: 'main' | 'subworkflow'
  path: string
  exists: boolean
  map: CredentialMap
  included?: boolean
  credentialNodeOptions: CredentialNodeOption[]
}

export type N8nCredentialOption = {
  id: string
  name: string
  type: string
}

export type WorkflowMapResponse = {
  branch: {
    branchName: string
    headSha: string
  }
  workflow: {
    workflowId: string
    workflowName: string
    path: string
  }
  selectedSubworkflows: Array<{
    workflowId: string
    workflowName: string
    path: string
    /** own_branch: mapping-nya diedit di halaman sub-workflow itu sendiri. */
    location: 'this_branch' | 'own_branch' | 'missing'
  }>
  maps: MapItem[]
  credentials: N8nCredentialOption[]
  credentialsAvailable: boolean
}

export type ValidationIssue = {
  severity: 'error' | 'warning' | 'info'
  code: string
  workflowId?: string
  nodeName?: string
  message: string
  meta?: Record<string, unknown>
}

export type ValidationResponse = {
  valid: boolean
  summary: {
    error: number
    warning: number
    info: number
  }
  results: ValidationIssue[]
}

export type MapMutationPayload = {
  branchName: string
  workflowId: string
  baseSha?: string
  selectedSubworkflowIds: string[]
  maps: Array<{
    workflowId: string
    entries: CredentialEntry[]
  }>
}

export type AuditLog = {
  id: string
  actorEmail: string
  action: string
  branchName?: string
  workflowId?: string
  workflowName: string | null
  commitSha?: string
  diffJson?: { before: Record<string, CredentialMap>; after: Record<string, CredentialMap> }
  metadata?: { source?: string }
  createdAt: string
}

export type AssignableNode = {
  mapWorkflowId: string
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
  team: string | null
  nodes: AssignableNode[]
}

export type AssignableResponse = {
  workflows: AssignableWorkflow[]
  credentials: N8nCredentialOption[]
  credentialsAvailable: boolean
}

export type AssignPayload = {
  workflowId: string
  credentialId: string
  nodes: Array<{ mapWorkflowId: string; nodeName: string; expectedCredentialId: string | null }>
}

export type AssignResult = {
  status: 'committed' | 'no_changes'
  workflowId: string
  commitSha?: string
  remainingErrors: string[]
}

export type WorkflowStatus = 'complete' | 'incomplete' | 'broken' | 'unneeded'

export type WorkflowSummary = {
  workflowId: string
  workflowName: string | null
  team: string | null
  folderPath: string | null
  status: WorkflowStatus
  ready: number
  empty: number
  missing: number
  unreadable: boolean
  active: boolean | null
}

export type CredentialCount = { credentialId: string; name: string; type: string; nodes: number }

export type Overview = { workflows: WorkflowSummary[]; topCredentials: CredentialCount[]; credentialsAvailable: boolean; checkedAt: string }

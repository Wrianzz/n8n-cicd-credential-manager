import { assertValidBranchName, assertValidWorkflowId } from '../../config.js'
import type { CredentialMap, N8nWorkflow, ValidationIssue } from '../../types.js'
import { AppError } from '../../utils/app-error.js'
import { normalizeMap, sha256Json, stringifyMap } from '../../utils/json.js'
import { auditService } from '../audit/audit.service.js'
import type { DraftPayload } from '../drafts/draft.service.js'
import { gitService } from '../git/git.service.js'
import { credentialsService } from './credentials.service.js'
import { assertMapScope, extractSelectedSubworkflowIds, mergeValidationResponses, validateCredentialMap } from './validation.js'

const branchLocks = new Set<string>()

async function withBranchLock<T>(branchName: string, fn: () => Promise<T>) {
  if (branchLocks.has(branchName)) {
    throw new AppError(423, 'BRANCH_LOCKED', `Branch ${branchName} sedang diproses request lain.`)
  }
  branchLocks.add(branchName)
  try {
    return await fn()
  } finally {
    branchLocks.delete(branchName)
  }
}

export async function loadWorkflow(branchName: string, workflowId: string): Promise<N8nWorkflow> {
  assertValidWorkflowId(workflowId)
  const workflowPath = gitService.workflowJsonPath(workflowId)
  const workflow = await gitService.readJsonFromBranch<N8nWorkflow>(branchName, workflowPath)
  if (!workflow) {
    throw new AppError(404, 'WORKFLOW_NOT_FOUND', `Workflow file ${workflowPath} tidak ditemukan di branch ${branchName}.`, {
      branchName,
      workflowId,
      workflowPath
    })
  }
  return workflow
}

export async function loadMap(branchName: string, workflowId: string): Promise<CredentialMap> {
  const mapPath = gitService.credentialMapPath(workflowId)
  const existing = await gitService.readJsonFromBranch<CredentialMap>(branchName, mapPath)
  return existing ?? { entries: [] }
}

export async function validateMutationPayload(payload: DraftPayload) {
  assertValidBranchName(payload.branchName)
  assertValidWorkflowId(payload.workflowId)

  const mainWorkflow = await loadWorkflow(payload.branchName, payload.workflowId)

  const scopeError = assertMapScope({
    mainWorkflowId: payload.workflowId,
    // Scope selalu dihitung dari isi workflow, bukan dari daftar yang dikirim client.
    selectedSubworkflowIds: extractSelectedSubworkflowIds(mainWorkflow),
    maps: payload.maps
  })
  if (scopeError) return scopeError

  const credentials = await credentialsService.list()
  const responses = []
  for (const mapInput of payload.maps) {
    const workflow = mapInput.workflowId === payload.workflowId
      ? mainWorkflow
      : await loadWorkflow(payload.branchName, mapInput.workflowId)

    responses.push(validateCredentialMap({
      workflowId: mapInput.workflowId,
      workflow,
      map: { entries: mapInput.entries },
      credentials
    }))
  }

  return mergeValidationResponses(responses)
}

export type CommitInput = {
  payload: DraftPayload
  commitMessage?: string
  actorEmail: string
  traceId: string
  /**
   * Kalau diisi (workflowId -> nama node), hanya error di node itu yang menggagalkan commit.
   * Dipakai ganti massal: masalah lama di node lain tidak boleh menghalangi rotasi credential.
   */
  changedNodes?: Map<string, Set<string>>
  auditMetadata?: Record<string, unknown>
}

export async function commitMaps(input: CommitInput) {
  const { payload, commitMessage, actorEmail, traceId } = input

  return withBranchLock(payload.branchName, async () => {
    const remoteHeadSha = await gitService.getRemoteHeadSha(payload.branchName)
    if (payload.baseSha && !remoteHeadSha.startsWith(payload.baseSha) && payload.baseSha !== remoteHeadSha) {
      await auditService.create({
        actorEmail,
        action: 'MAP_CONFLICT',
        branchName: payload.branchName,
        workflowId: payload.workflowId,
        metadata: { requestBaseSha: payload.baseSha, remoteHeadSha },
        traceId
      })

      throw new AppError(409, 'REMOTE_BRANCH_CHANGED', `Branch ${payload.branchName} sudah berubah di remote. Sync ulang sebelum commit.`, {
        requestBaseSha: payload.baseSha,
        remoteHeadSha: remoteHeadSha.slice(0, 12)
      })
    }

    const validation = await validateMutationPayload(payload)
    const isBlocking = (issue: ValidationIssue) => issue.severity === 'error' && (
      !input.changedNodes || !issue.nodeName || Boolean(input.changedNodes.get(issue.workflowId ?? '')?.has(issue.nodeName))
    )
    if (validation.results.some(isBlocking)) {
      throw new AppError(422, 'VALIDATION_FAILED', 'Credential map masih memiliki error validasi.', validation)
    }

    const before: Record<string, CredentialMap> = {}
    const after: Record<string, CredentialMap> = {}
    const filesChanged: string[] = []

    const result = await gitService.withWorktree(remoteHeadSha, async (worktreePath) => {
      for (const mapInput of payload.maps) {
        const filePath = gitService.credentialMapPath(mapInput.workflowId)
        const beforeMap = await loadMap(payload.branchName, mapInput.workflowId)
        const nextMap = normalizeMap({ entries: mapInput.entries })

        before[mapInput.workflowId] = beforeMap
        after[mapInput.workflowId] = nextMap

        await gitService.writeRepoFile(worktreePath, filePath, stringifyMap(nextMap))
        filesChanged.push(filePath)
      }

      const diffText = await gitService.diff(worktreePath)
      const hasChanges = await gitService.hasChanges(worktreePath)
      if (!hasChanges) {
        return {
          status: 'no_changes' as const,
          branchName: payload.branchName,
          workflowId: payload.workflowId,
          headSha: remoteHeadSha.slice(0, 12),
          validation,
          message: 'Tidak ada perubahan credential map untuk di-commit.'
        }
      }

      const message = commitMessage?.trim() || [
        `chore(credentials): update map for workflow ${payload.workflowId}`,
        '',
        `Branch: ${payload.branchName}`,
        `Workflow: ${payload.workflowId}`,
        `Actor: ${actorEmail}`,
        `Trace-Id: ${traceId}`
      ].join('\n')

      const commitSha = await gitService.commitAndPush(worktreePath, payload.branchName, message)

      return {
        status: 'committed' as const,
        branchName: payload.branchName,
        workflowId: payload.workflowId,
        baseSha: payload.baseSha,
        commitSha: commitSha.slice(0, 12),
        pushed: true,
        filesChanged,
        diffText,
        diff: { before, after },
        validation
      }
    })

    if (result.status === 'committed') {
      await auditService.create({
        actorEmail,
        action: 'MAP_COMMIT',
        branchName: payload.branchName,
        workflowId: payload.workflowId,
        commitSha: result.commitSha,
        targetPath: filesChanged.join(','),
        beforeHash: sha256Json(before),
        afterHash: sha256Json(after),
        diffJson: result.diff,
        metadata: { filesChanged, ...input.auditMetadata },
        traceId
      })
    }

    return result
  })
}

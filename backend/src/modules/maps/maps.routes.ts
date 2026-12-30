import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { allowedBranchRegex, assertValidBranchName, assertValidWorkflowId } from '../../config.js'
import type { N8nWorkflow } from '../../types.js'
import { AppError } from '../../utils/app-error.js'
import { booleanFromString } from '../../utils/env.js'
import { normalizeMap } from '../../utils/json.js'
import { auditService } from '../audit/audit.service.js'
import { draftService, type DraftPayload } from '../drafts/draft.service.js'
import { gitService } from '../git/git.service.js'
import { commitMaps, loadMap, loadWorkflow, validateMutationPayload } from './commit.service.js'
import { CommitSchema, MapMutationSchema } from './map.schema.js'
import { credentialsService } from './credentials.service.js'
import { scanRepository } from './repository-scan.js'
import { collectMappingChoices, suggestCredentials } from './suggestions.js'
import { extractCredentialNodeOptions, extractSelectedSubworkflowIds } from './validation.js'

/** Tiap workflow biasanya punya branch sendiri, jadi sub-workflow bisa ada di sana, bukan di branch pemanggilnya. */
async function loadWorkflowFromOwnBranch(workflowId: string): Promise<N8nWorkflow | null> {
  const branchName = `workflow/${workflowId}`
  if (!allowedBranchRegex.test(branchName)) return null
  return gitService.readJsonFromBranch<N8nWorkflow>(branchName, gitService.workflowJsonPath(workflowId))
}

function toDraftPayload(input: z.infer<typeof MapMutationSchema>): DraftPayload {
  return {
    branchName: input.branchName,
    workflowId: input.workflowId,
    baseSha: input.baseSha,
    selectedSubworkflowIds: input.selectedSubworkflowIds,
    maps: input.maps.map((map) => ({
      workflowId: map.workflowId,
      entries: normalizeMap({ entries: map.entries }).entries
    }))
  }
}

export async function registerMapRoutes(app: FastifyInstance) {
  app.get('/api/workflow-maps/:workflowId', async (req) => {
    const params = z.object({ workflowId: z.string() }).parse(req.params)
    const query = z.object({
      branch: z.string().optional(),
      includeSubflows: booleanFromString(true)
    }).parse(req.query)

    const workflowId = params.workflowId
    const branchName = query.branch ?? `workflow/${workflowId}`
    assertValidBranchName(branchName)
    assertValidWorkflowId(workflowId)

    const headSha = await gitService.getRemoteHeadSha(branchName)
    const workflow = await loadWorkflow(branchName, workflowId)
    const selectedSubworkflowIds = query.includeSubflows
      ? extractSelectedSubworkflowIds(workflow).filter((id) => id !== workflowId)
      : []
    const credentials = await credentialsService.list()

    const maps = []
    const mainMap = await loadMap(branchName, workflowId)
    maps.push({
      workflowId,
      type: 'main',
      path: gitService.credentialMapPath(workflowId),
      exists: mainMap.entries.length > 0,
      map: mainMap,
      credentialNodeOptions: extractCredentialNodeOptions(workflow)
    })

    const selectedSubworkflows = []
    for (const subId of selectedSubworkflowIds) {
      const subWorkflow = await gitService.readJsonFromBranch<N8nWorkflow>(branchName, gitService.workflowJsonPath(subId))
      const ownBranchWorkflow = subWorkflow ? null : await loadWorkflowFromOwnBranch(subId)
      selectedSubworkflows.push({
        workflowId: subId,
        workflowName: gitService.extractWorkflowName(subWorkflow ?? ownBranchWorkflow) ?? subId,
        path: gitService.workflowJsonPath(subId),
        location: subWorkflow ? 'this_branch' : ownBranchWorkflow ? 'own_branch' : 'missing'
      })
      // Hanya sub-workflow yang file-nya ada di branch ini yang bisa divalidasi dan di-commit dari sini.
      if (!subWorkflow) continue

      const subMap = await loadMap(branchName, subId)
      maps.push({
        workflowId: subId,
        type: 'subworkflow',
        path: gitService.credentialMapPath(subId),
        exists: subMap.entries.length > 0,
        map: subMap,
        credentialNodeOptions: extractCredentialNodeOptions(subWorkflow)
      })
    }

    return {
      branch: { branchName, headSha: headSha.slice(0, 12) },
      workflow: {
        workflowId,
        workflowName: gitService.extractWorkflowName(workflow) ?? workflowId,
        path: gitService.workflowJsonPath(workflowId)
      },
      selectedSubworkflows,
      maps,
      credentials: credentials ?? [],
      credentialsAvailable: credentials !== null
    }
  })

  app.get('/api/workflow-maps/:workflowId/suggestions', async (req) => {
    const { workflowId } = z.object({ workflowId: z.string() }).parse(req.params)
    assertValidWorkflowId(workflowId)
    const branchName = `workflow/${workflowId}`
    assertValidBranchName(branchName)

    const workflow = await loadWorkflow(branchName, workflowId)
    const [credentials, repository] = await Promise.all([credentialsService.list(), scanRepository()])
    if (!credentials) {
      throw new AppError(503, 'N8N_UNAVAILABLE', 'Daftar credential n8n tidak bisa dimuat, jadi isi otomatis belum bisa dipakai.')
    }

    const choices = repository.flatMap((item) => item.maps.flatMap((map) => collectMappingChoices(item.workflowId, map.workflow, map.map)))
    const targets: Array<{ workflowId: string; workflow: unknown }> = [{ workflowId, workflow }]
    for (const subId of extractSelectedSubworkflowIds(workflow)) {
      if (subId === workflowId) continue
      const subWorkflow = await gitService.readJsonFromBranch<N8nWorkflow>(branchName, gitService.workflowJsonPath(subId))
      if (subWorkflow) targets.push({ workflowId: subId, workflow: subWorkflow })
    }

    return {
      maps: targets.map((target) => ({
        workflowId: target.workflowId,
        suggestions: suggestCredentials({ options: extractCredentialNodeOptions(target.workflow), choices, credentials })
      }))
    }
  })

  app.post('/api/workflow-maps/validate', async (req) => {
    const input = MapMutationSchema.parse(req.body)
    const payload = toDraftPayload(input)
    const validation = await validateMutationPayload(payload)

    await auditService.create({
      actorEmail: req.user.email,
      action: 'MAP_VALIDATE',
      branchName: payload.branchName,
      workflowId: payload.workflowId,
      metadata: validation.summary,
      traceId: req.id
    })

    return validation
  })

  app.post('/api/workflow-maps/drafts', async (req) => {
    const input = MapMutationSchema.parse(req.body)
    const payload = toDraftPayload(input)
    const validation = await validateMutationPayload(payload)
    const draft = draftService.save(payload, req.user.email)

    await auditService.create({
      actorEmail: req.user.email,
      action: 'DRAFT_SAVE',
      branchName: payload.branchName,
      workflowId: payload.workflowId,
      metadata: { draftId: draft.draftId, version: draft.version, validation: validation.summary },
      traceId: req.id
    })

    return {
      draftId: draft.draftId,
      version: draft.version,
      status: draft.status,
      branchName: draft.branchName,
      workflowId: draft.workflowId,
      baseSha: draft.baseSha,
      validation,
      updatedAt: draft.updatedAt
    }
  })

  app.post('/api/workflow-maps/commit', async (req) => {
    const input = CommitSchema.parse(req.body)

    let payload: DraftPayload
    let draftId: string | undefined
    let commitMessage: string | undefined

    if ('draftId' in input) {
      const draft = draftService.get(input.draftId)
      if (!draft) throw new AppError(404, 'DRAFT_NOT_FOUND', `Draft ${input.draftId} tidak ditemukan.`)
      payload = draft
      draftId = draft.draftId
      commitMessage = input.commitMessage
    } else {
      payload = toDraftPayload(input)
      commitMessage = input.commitMessage
    }

    const result = await commitMaps({ payload, commitMessage, actorEmail: req.user.email, traceId: req.id })
    if (result.status === 'committed' && draftId) draftService.markCommitted(draftId)
    return result
  })
}

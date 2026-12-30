import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { assertValidBranchName, assertValidWorkflowId, config } from '../../config.js'
import { AppError } from '../../utils/app-error.js'
import { gitService } from '../git/git.service.js'
import { commitMaps } from './commit.service.js'
import { credentialsService } from './credentials.service.js'
import { scanRepository } from './repository-scan.js'
import { collectCredentialUsage, replaceCredential } from './usage.js'

export async function registerCredentialUsageRoutes(app: FastifyInstance) {
  app.get('/api/credential-usage', async () => {
    await gitService.fetch(config.GIT_FETCH_TTL_SECONDS)
    const [branches, credentials] = await Promise.all([scanRepository(), credentialsService.list()])
    return {
      usages: collectCredentialUsage(branches, credentials),
      credentials: credentials ?? [],
      credentialsAvailable: credentials !== null
    }
  })

  // Satu workflow per request: tiap workflow adalah commit dan push sendiri, jadi yang gagal tidak menghentikan yang lain.
  app.post('/api/credential-usage/replace', async (req) => {
    const input = z.object({
      workflowId: z.string().trim().min(1),
      fromCredentialId: z.string().trim().min(1),
      toCredentialId: z.string().trim().min(1)
    }).parse(req.body)
    assertValidWorkflowId(input.workflowId)
    const branchName = `workflow/${input.workflowId}`
    assertValidBranchName(branchName)

    const credentials = await credentialsService.list()
    if (!credentials) throw new AppError(503, 'N8N_UNAVAILABLE', 'Daftar credential n8n tidak bisa dimuat, jadi penggantian dibatalkan.')
    const to = credentials.find((credential) => credential.id === input.toCredentialId)
    if (!to) throw new AppError(422, 'CREDENTIAL_NOT_FOUND', `Credential pengganti (ID ${input.toCredentialId}) tidak ada di n8n.`)

    const baseSha = await gitService.getRemoteHeadSha(branchName)
    const [branch] = await scanRepository(input.workflowId)
    const replaced = branch.maps
      .map((scanned) => ({ workflowId: scanned.workflowId, ...replaceCredential(scanned, input.fromCredentialId, to), before: scanned.map.entries }))
      .filter((item) => item.changedNodes.length > 0)

    if (replaced.length === 0) {
      return { status: 'no_changes' as const, workflowId: input.workflowId, message: 'Tidak ada lagi node yang cocok untuk diganti di workflow ini.' }
    }

    const fromName = replaced[0].before.find((entry) => entry.credentialId.trim() === input.fromCredentialId)?.credentialName ?? input.fromCredentialId
    const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim()

    const result = await commitMaps({
      payload: {
        branchName,
        workflowId: input.workflowId,
        baseSha,
        selectedSubworkflowIds: [],
        maps: replaced.map(({ workflowId, entries }) => ({ workflowId, entries }))
      },
      commitMessage: [
        `chore(credentials): replace ${oneLine(fromName)} with ${oneLine(to.name)} for workflow ${input.workflowId}`,
        '',
        `Branch: ${branchName}`,
        `Workflow: ${input.workflowId}`,
        `Actor: ${req.user.email}`,
        `Trace-Id: ${req.id}`
      ].join('\n'),
      actorEmail: req.user.email,
      traceId: req.id,
      changedNodes: new Map(replaced.map((item) => [item.workflowId, new Set(item.changedNodes)])),
      auditMetadata: { source: 'bulk_replace' }
    })

    return {
      status: result.status,
      workflowId: input.workflowId,
      commitSha: result.status === 'committed' ? result.commitSha : undefined,
      /** Masalah lama di node lain. Tidak menghalangi penggantian, tapi perlu dibereskan. */
      remainingErrors: result.validation.results.filter((issue) => issue.severity === 'error').map((issue) => issue.message)
    }
  })
}

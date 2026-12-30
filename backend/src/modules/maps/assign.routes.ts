import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { assertValidBranchName, assertValidWorkflowId } from '../../config.js'
import { AppError } from '../../utils/app-error.js'
import { gitService } from '../git/git.service.js'
import { assignCredential, findStaleNodes, listAssignableWorkflows } from './assign.js'
import { commitMaps } from './commit.service.js'
import { credentialsService } from './credentials.service.js'
import { scanRepository } from './repository-scan.js'

const AssignSchema = z.object({
  workflowId: z.string().trim().min(1),
  credentialId: z.string().trim().min(1),
  nodes: z.array(z.object({
    mapWorkflowId: z.string().trim().min(1),
    nodeName: z.string().trim().min(1),
    expectedCredentialId: z.string().nullable()
  })).min(1)
})

export async function registerAssignRoutes(app: FastifyInstance) {
  app.get('/api/assignable-nodes', async () => {
    const teams = new Map((await gitService.listWorkflowBranches()).map((branch) => [branch.workflowId, branch.teamFolder]))
    const [branches, credentials] = await Promise.all([scanRepository(), credentialsService.list()])
    return {
      workflows: listAssignableWorkflows(branches).map((workflow) => ({ ...workflow, team: teams.get(workflow.workflowId) ?? null })),
      credentials: credentials ?? [],
      credentialsAvailable: credentials !== null
    }
  })

  // Satu workflow per request: tiap workflow adalah commit dan push sendiri, jadi yang gagal tidak menghentikan yang lain.
  app.post('/api/assignable-nodes/assign', async (req) => {
    const input = AssignSchema.parse(req.body)
    assertValidWorkflowId(input.workflowId)
    const branchName = `workflow/${input.workflowId}`
    assertValidBranchName(branchName)

    const credentials = await credentialsService.list()
    if (!credentials) throw new AppError(503, 'N8N_UNAVAILABLE', 'Daftar credential n8n tidak bisa dimuat, jadi pemasangan dibatalkan.')
    const credential = credentials.find((item) => item.id === input.credentialId)
    if (!credential) throw new AppError(422, 'CREDENTIAL_NOT_FOUND', `Credential dengan ID ${input.credentialId} tidak ada di n8n.`)

    const baseSha = await gitService.getRemoteHeadSha(branchName)
    const [branch] = await scanRepository(input.workflowId)

    const maps = [...new Set(input.nodes.map((node) => node.mapWorkflowId))].map((mapWorkflowId) => {
      const scanned = branch.maps.find((item) => item.workflowId === mapWorkflowId)
      if (!scanned) {
        throw new AppError(422, 'MAP_UNREADABLE', `File workflow atau mapping ${mapWorkflowId} tidak ada atau rusak di branch ${branchName}.`)
      }
      const nodes = input.nodes.filter((node) => node.mapWorkflowId === mapWorkflowId)
      const stale = findStaleNodes(scanned, nodes)
      if (stale.length > 0) {
        throw new AppError(409, 'MAPPING_CHANGED', `Mapping sudah berubah sejak halaman dibuka: ${stale.join(', ')}. Muat ulang halaman ini.`)
      }
      const nodeNames = nodes.map((node) => node.nodeName)
      return { workflowId: mapWorkflowId, nodeNames, entries: assignCredential(scanned.map.entries, nodeNames, credential) }
    })

    const result = await commitMaps({
      payload: {
        branchName,
        workflowId: input.workflowId,
        baseSha,
        selectedSubworkflowIds: [],
        maps: maps.map(({ workflowId, entries }) => ({ workflowId, entries }))
      },
      commitMessage: [
        `chore(credentials): set ${credential.name.replace(/\s+/g, ' ').trim()} on ${input.nodes.length} node(s) for workflow ${input.workflowId}`,
        '',
        `Branch: ${branchName}`,
        `Workflow: ${input.workflowId}`,
        `Actor: ${req.user.email}`,
        `Trace-Id: ${req.id}`
      ].join('\n'),
      actorEmail: req.user.email,
      traceId: req.id,
      changedNodes: new Map(maps.map((map) => [map.workflowId, new Set(map.nodeNames)])),
      auditMetadata: { source: 'bulk_assign' }
    })

    return {
      status: result.status,
      workflowId: input.workflowId,
      commitSha: result.status === 'committed' ? result.commitSha : undefined,
      /** Masalah lama di node lain. Tidak menghalangi pemasangan, tapi perlu dibereskan. */
      remainingErrors: result.validation.results.filter((issue) => issue.severity === 'error').map((issue) => issue.message)
    }
  })
}

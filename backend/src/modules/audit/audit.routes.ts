import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { gitService } from '../git/git.service.js'
import { auditService } from './audit.service.js'

export async function registerAuditRoutes(app: FastifyInstance) {
  app.get('/api/audit-logs', async (req) => {
    const query = z.object({
      q: z.string().optional(),
      workflowId: z.string().optional(),
      /** Daftar action dipisah koma. Kosong berarti semua. */
      actions: z.string().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(200).default(20)
    }).parse(req.query)

    const nameById = new Map((await gitService.listWorkflowBranches()).map((branch) => [branch.workflowId, branch.workflowName]))
    const actions = query.actions?.split(',').filter(Boolean)
    const keyword = query.q?.trim().toLowerCase()

    const result = await auditService.list({
      page: query.page,
      limit: query.limit,
      matches: (log) => {
        if (query.workflowId && log.workflowId !== query.workflowId) return false
        if (actions?.length && !actions.includes(log.action)) return false
        return !keyword || [log.workflowId, nameById.get(log.workflowId ?? ''), log.commitSha, log.actorEmail]
          .some((value) => value?.toLowerCase().includes(keyword))
      }
    })
    return {
      ...result,
      data: result.data.map((log) => ({ ...log, workflowName: nameById.get(log.workflowId ?? '') ?? null }))
    }
  })
}

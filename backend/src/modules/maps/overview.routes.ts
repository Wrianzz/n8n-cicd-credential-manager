import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { booleanFromString } from '../../utils/env.js'
import { gitService } from '../git/git.service.js'
import { credentialsService } from './credentials.service.js'
import { countCredentialUsage, summarizeWorkflow } from './overview.js'
import { scanRepository } from './repository-scan.js'

export async function registerOverviewRoutes(app: FastifyInstance) {
  app.get('/api/overview', async (req) => {
    const query = z.object({ refresh: booleanFromString(false) }).parse(req.query)
    if (query.refresh) await gitService.fetch()
    const branches = new Map((await gitService.listWorkflowBranches()).map((branch) => [branch.workflowId, branch]))
    const [scanned, credentials] = await Promise.all([scanRepository(), credentialsService.list()])

    return {
      workflows: scanned.map((item) => {
        const branch = branches.get(item.workflowId)
        return {
          ...summarizeWorkflow(item, credentials),
          workflowName: branch?.workflowName ?? item.workflowName,
          team: branch?.teamFolder ?? null,
          folderPath: branch?.folderPath ?? null
        }
      }),
      topCredentials: countCredentialUsage(scanned, credentials ?? [], 8),
      credentialsAvailable: credentials !== null,
      checkedAt: new Date().toISOString()
    }
  })
}

import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { booleanFromString } from '../../utils/env.js'
import { gitService } from '../git/git.service.js'

export async function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/api/dashboard', async (req) => {
    const query = z.object({ refresh: booleanFromString(false) }).parse(req.query)
    if (query.refresh) await gitService.fetch()
    const branches = await gitService.listWorkflowBranches()
    const teams = new Set(branches.map((branch) => branch.teamFolder).filter(Boolean))
    const configuredMappings = branches.filter((branch) => branch.entryCount > 0).length

    return {
      summary: {
        teams: teams.size,
        workflows: branches.length,
        mappings: configuredMappings,
        active: branches.length,
        attention: branches.length - configuredMappings
      },
      repository: {
        remote: gitService.getRemoteName(),
        workflowCount: branches.length,
        teamCount: teams.size,
        syncedAt: new Date().toISOString()
      }
    }
  })
}

import type { CredentialMap, N8nWorkflow } from '../../types.js'
import { gitService } from '../git/git.service.js'
import { extractSelectedSubworkflowIds } from './validation.js'

export type ScannedMap = { workflowId: string; workflowName: string | null; workflow: N8nWorkflow; map: CredentialMap }
export type ScannedBranch = { branchName: string; workflowId: string; workflowName: string | null; maps: ScannedMap[] }

// File rusak di satu workflow tidak boleh menggagalkan pembacaan workflow lain.
function parseJsonOrNull(content: string | null): unknown {
  if (!content) return null
  try { return JSON.parse(content) } catch { return null }
}

/** Membaca workflow dan mapping untuk pasangan (branch, workflow). Workflow tanpa file mapping dianggap berisi mapping kosong. */
async function readMaps(targets: Array<{ branchName: string; workflowId: string }>) {
  const files = await gitService.readFilesFromBranches(targets.flatMap(({ branchName, workflowId }) => [
    { branchName, filePath: gitService.workflowJsonPath(workflowId) },
    { branchName, filePath: gitService.credentialMapPath(workflowId) }
  ]))

  return targets.map(({ branchName, workflowId }, index) => {
    const workflow = parseJsonOrNull(files[index * 2]) as N8nWorkflow | null
    const mapContent = files[index * 2 + 1]
    const map = (mapContent === null ? { entries: [] } : parseJsonOrNull(mapContent)) as CredentialMap | null
    const workflowName = gitService.extractWorkflowName(workflow)
    // File mapping yang ada tapi rusak dilewati, supaya tidak tertimpa seolah-olah kosong.
    const scanned: ScannedMap | null = workflow && Array.isArray(map?.entries) ? { workflowId, workflowName, workflow, map } : null
    return { branchName, workflowId, workflowName, workflow, scanned }
  })
}

/** Semua workflow dan mapping-nya, termasuk sub-workflow yang disimpan di branch pemanggilnya. */
export async function scanRepository(onlyWorkflowId?: string): Promise<ScannedBranch[]> {
  const workflowIds = onlyWorkflowId ? [onlyWorkflowId] : await gitService.listWorkflowIds()
  const mains = await readMaps(workflowIds.map((workflowId) => ({ branchName: `workflow/${workflowId}`, workflowId })))
  const subs = await readMaps(mains.flatMap(({ branchName, workflowId, workflow }) => (
    extractSelectedSubworkflowIds(workflow)
      .filter((subId) => subId !== workflowId)
      .map((subId) => ({ branchName, workflowId: subId }))
  )))

  const subsByBranch = new Map<string, ScannedMap[]>()
  for (const { branchName, scanned } of subs) {
    if (scanned) subsByBranch.set(branchName, [...(subsByBranch.get(branchName) ?? []), scanned])
  }

  return mains.map(({ branchName, workflowId, workflowName, scanned }) => ({
    branchName,
    workflowId,
    workflowName,
    maps: [...(scanned ? [scanned] : []), ...(subsByBranch.get(branchName) ?? [])]
  }))
}

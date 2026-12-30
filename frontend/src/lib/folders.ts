import type { WorkflowSummary } from '../types'
import { nameOf, NO_TEAM, teamOf } from './overview'

export type Folder = { path: string; name: string; children: Folder[]; workflows: WorkflowSummary[] }

export const needsWork = (workflow: WorkflowSummary) => workflow.status === 'broken' || workflow.status === 'incomplete'

/** Folder lengkap sebuah workflow; segmen pertamanya adalah tim. */
export const folderOf = (workflow: WorkflowSummary) => workflow.folderPath?.split('/').map((part) => part.trim()).filter(Boolean).join('/') || teamOf(workflow)
export const isInside = (folder: string, parent: string) => folder === parent || folder.startsWith(`${parent}/`)
export const readable = (path: string) => path.split('/').join(' / ')

/** Semua workflow di folder ini dan di bawahnya. */
export const allWorkflows = (folder: Folder): WorkflowSummary[] => [...folder.workflows, ...folder.children.flatMap(allWorkflows)]

/** Satu pohon per tim. Folder dan workflow diurutkan menurut nama, "Tanpa tim" paling akhir. */
export function buildFolders(workflows: WorkflowSummary[]): Folder[] {
  const root: Folder = { path: '', name: '', children: [], workflows: [] }
  for (const workflow of workflows) {
    let current = root
    for (const name of folderOf(workflow).split('/')) {
      let child = current.children.find((item) => item.name === name)
      if (!child) {
        child = { path: current.path ? `${current.path}/${name}` : name, name, children: [], workflows: [] }
        current.children.push(child)
      }
      current = child
    }
    current.workflows.push(workflow)
  }
  const sort = (folder: Folder) => {
    folder.children.sort((a, b) => Number(a.path === NO_TEAM) - Number(b.path === NO_TEAM) || a.name.localeCompare(b.name))
    folder.workflows.sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    folder.children.forEach(sort)
  }
  sort(root)
  return root.children
}

export function flattenFolders(folders: Folder[], depth = 0): Array<{ folder: Folder; depth: number }> {
  return folders.flatMap((folder) => [{ folder, depth }, ...flattenFolders(folder.children, depth + 1)])
}

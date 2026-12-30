import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { N8nNode } from '../src/types.js'
import type { ScannedMap } from '../src/modules/maps/repository-scan.js'
import { assignCredential, findStaleNodes, listAssignableWorkflows } from '../src/modules/maps/assign.js'

const node = (name: string, extra: Partial<N8nNode> = {}): N8nNode => ({ name, credentials: { postgres: { id: 'dev', name: 'PG Dev' } }, ...extra })
const entry = (nodeName: string, credentialId: string) => ({ nodeName, credentialName: `nama-${credentialId}`, credentialId })
const scanned = (workflowId: string, nodes: N8nNode[], entries: ReturnType<typeof entry>[] = []): ScannedMap =>
  ({ workflowId, workflowName: `WF ${workflowId}`, workflow: [{ nodes }] as any, map: { entries } })
const baru = { id: 'baru', name: 'PG Baru', type: 'postgres' }

test('daftar node berisi yang kosong dan yang terisi, termasuk di sub-workflow', () => {
  const [workflow] = listAssignableWorkflows([{
    branchName: 'workflow/a', workflowId: 'a', workflowName: 'WF a',
    maps: [scanned('a', [node('Isi'), node('Kosong')], [entry('Isi', 'x')]), scanned('sub', [node('Anak')])]
  }])
  assert.deepEqual(workflow.nodes.map((item) => [item.nodeName, item.subworkflowName, item.currentId, item.sourceName]), [
    ['Isi', null, 'x', 'PG Dev'], ['Kosong', null, null, 'PG Dev'], ['Anak', 'WF sub', null, 'PG Dev']
  ])
})

test('node nonaktif, nama dobel, dan tipe ganda tidak ditawarkan', () => {
  const twoTypes = node('Ganda', { credentials: { postgres: {}, slackApi: {} } })
  assert.deepEqual(listAssignableWorkflows([{
    branchName: 'workflow/a', workflowId: 'a', workflowName: null,
    maps: [scanned('a', [node('Mati', { disabled: true }), node('Dobel'), node('Dobel'), twoTypes])]
  }]), [])
})

test('mengganti di tempat, menambah di akhir, dan tidak menyentuh node lain', () => {
  const result = assignCredential([entry('A', 'x'), entry('B', 'y'), entry('A', 'z')], ['A', 'C'], baru)
  assert.deepEqual(result, [
    { nodeName: 'A', credentialName: 'PG Baru', credentialId: 'baru' },
    entry('B', 'y'),
    { nodeName: 'C', credentialName: 'PG Baru', credentialId: 'baru' }
  ])
})

test('node yang berubah sejak halaman dibuka terdeteksi', () => {
  const map = scanned('a', [node('A'), node('B'), node('C')], [entry('A', 'x'), entry('B', 'y')])
  const pick = (nodeName: string, expectedCredentialId: string | null) => ({ mapWorkflowId: 'a', nodeName, expectedCredentialId })
  assert.deepEqual(findStaleNodes(map, [pick('A', 'x'), pick('B', null), pick('C', null)]), ['B'])
})

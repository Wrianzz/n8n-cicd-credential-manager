import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { N8nNode } from '../src/types.js'
import type { ScannedBranch, ScannedMap } from '../src/modules/maps/repository-scan.js'
import { collectCredentialUsage, replaceCredential } from '../src/modules/maps/usage.js'

const node = (name: string, type = 'postgres'): N8nNode => ({ name, credentials: { [type]: { id: 'dev' } } })
const entry = (nodeName: string, credentialId: string) => ({ nodeName, credentialName: `nama-${credentialId}`, credentialId })
const scanned = (workflowId: string, nodes: N8nNode[], entries: ReturnType<typeof entry>[]): ScannedMap =>
  ({ workflowId, workflowName: `WF ${workflowId}`, workflow: [{ nodes }] as any, map: { entries } })
const branch = (workflowId: string, maps: ScannedMap[]): ScannedBranch =>
  ({ branchName: `workflow/${workflowId}`, workflowId, workflowName: `WF ${workflowId}`, maps })

const baru = { id: 'baru', name: 'PG Baru', type: 'postgres' }

test('pemakaian dikelompokkan per credential, termasuk mapping sub-workflow', () => {
  const usages = collectCredentialUsage([
    branch('a', [scanned('a', [node('DB')], [entry('DB', 'lama')]), scanned('sub', [node('DB2')], [entry('DB2', 'lama')])]),
    branch('b', [scanned('b', [node('DB')], [entry('DB', 'baru')])])
  ], [baru])

  assert.deepEqual(usages.map((usage) => [usage.credentialId, usage.credentialName, usage.existsInN8n, usage.workflows.length]), [
    ['lama', 'nama-lama', false, 1], ['baru', 'PG Baru', true, 1]
  ])
  assert.deepEqual(usages[0].workflows[0].nodes, [
    { nodeName: 'DB', subworkflowName: null }, { nodeName: 'DB2', subworkflowName: 'WF sub' }
  ])
})

test('n8n tidak bisa dihubungi: status credential tidak diketahui, bukan hilang', () => {
  const [usage] = collectCredentialUsage([branch('a', [scanned('a', [node('DB')], [entry('DB', 'lama')])])], null)
  assert.equal(usage.existsInN8n, null)
})

test('hanya node dengan credential dan tipe yang cocok yang diganti', () => {
  const map = scanned('a', [node('DB'), node('Lain'), node('Slack', 'slackApi'), node('Dobel'), node('Dobel')],
    [entry('DB', 'lama'), entry('Lain', 'x'), entry('Slack', 'lama'), entry('Dobel', 'lama'), entry('Hilang', 'lama')])
  const result = replaceCredential(map, 'lama', baru)
  assert.deepEqual(result.changedNodes, ['DB'])
  assert.deepEqual(result.entries.map((item) => item.credentialId), ['baru', 'x', 'lama', 'lama', 'lama'])
  assert.equal(result.entries[0].credentialName, 'PG Baru')
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { N8nNode } from '../src/types.js'
import { countCredentialUsage, summarizeWorkflow } from '../src/modules/maps/overview.js'

const node = (name: string): N8nNode => ({ name, credentials: { postgres: { id: 'dev' } } })
const branch = (nodes: N8nNode[], mapped: Record<string, string> = {}) => ({
  branchName: 'workflow/a', workflowId: 'a', workflowName: 'A',
  maps: [{ workflowId: 'a', workflowName: 'A', workflow: [{ nodes }] as any, map: { entries: Object.entries(mapped).map(([nodeName, credentialId]) => ({ nodeName, credentialId, credentialName: 'x' })) } }]
})
const credentials = [{ id: 'c1', name: 'PG', type: 'postgres' }, { id: 'c3', name: 'Slack', type: 'slackApi' }]
const statusOf = (input: Parameters<typeof summarizeWorkflow>[0], list: typeof credentials | null = credentials) => {
  const { status, ready, empty, missing } = summarizeWorkflow(input, list)
  return [status, ready, empty, missing]
}

test('status workflow mengikuti kondisi node-nya', () => {
  assert.deepEqual(statusOf(branch([node('A')], { A: 'c1' })), ['complete', 1, 0, 0])
  assert.deepEqual(statusOf(branch([node('A'), node('B')], { A: 'c1' })), ['incomplete', 1, 1, 0])
  assert.deepEqual(statusOf(branch([node('A'), node('B')], { A: 'dihapus' })), ['broken', 0, 1, 1])
  assert.deepEqual(statusOf(branch([node('A')], { A: 'c3' })), ['broken', 0, 0, 1])
  assert.deepEqual(statusOf(branch([{ name: 'Set' }])), ['unneeded', 0, 0, 0])
})

test('n8n tidak bisa dihubungi: tidak ada yang dituduh hilang', () => {
  assert.deepEqual(statusOf(branch([node('A')], { A: 'dihapus' }), null), ['complete', 1, 0, 0])
})

test('file yang tidak bisa dibaca dianggap bermasalah', () => {
  assert.deepEqual(statusOf({ ...branch([]), maps: [] }), ['broken', 0, 0, 0])
})

test('status aktif dibaca dari file, dan null kalau tidak tercatat', () => {
  const withActive = (active?: unknown) => {
    const item = branch([])
    item.maps[0].workflow = [{ nodes: [], active }] as any
    return summarizeWorkflow(item, credentials).active
  }
  assert.deepEqual([withActive(true), withActive(false), withActive(undefined)], [true, false, null])
})

test('pemakaian credential dihitung per node, tanpa yang hilang atau salah tipe', () => {
  const usage = countCredentialUsage([
    branch([node('A'), node('B')], { A: 'c1', B: 'dihapus' }),
    branch([node('A'), node('B')], { A: 'c1', B: 'c3' })
  ], credentials, 8)
  assert.deepEqual(usage.map((item) => [item.name, item.nodes]), [['PG', 2]])
})

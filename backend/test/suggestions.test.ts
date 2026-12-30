import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { N8nNode } from '../src/types.js'
import { collectMappingChoices, suggestCredentials } from '../src/modules/maps/suggestions.js'
import { extractCredentialNodeOptions } from '../src/modules/maps/validation.js'

const pg = (name: string, id = 'dev1', credentialName = 'PG Dev'): N8nNode => ({ name, credentials: { postgres: { id, name: credentialName } } })
const prod = { id: 'c1', name: 'PG Prod', type: 'postgres' }
const replica = { id: 'c2', name: 'PG Replica', type: 'postgres' }
const slack = { id: 'c3', name: 'Slack Prod', type: 'slackApi' }

const committed = (workflowId: string, credentialId: string) =>
  collectMappingChoices(workflowId, [{ nodes: [pg('DB')] }], { entries: [{ nodeName: 'DB', credentialName: 'x', credentialId }] })

function suggest(nodes: N8nNode[], choices = committed('a', 'c1').slice(0, 0), credentials = [prod, replica, slack]) {
  return suggestCredentials({ options: extractCredentialNodeOptions([{ nodes }]), choices, credentials })
    .map(({ nodeName, credentialId, reason, workflowCount }) => [nodeName, credentialId, reason, workflowCount])
}

test('memakai pilihan yang sama seperti workflow lain', () => {
  assert.deepEqual(suggest([pg('Baca')], [...committed('a', 'c2'), ...committed('b', 'c2')]), [['Baca', 'c2', 'history', 2]])
})

test('pilihan workflow lain diutamakan di atas nama yang sama', () => {
  assert.deepEqual(suggest([pg('Baca')], committed('a', 'c2'), [{ ...prod, name: 'PG Dev' }, replica]), [['Baca', 'c2', 'history', 1]])
})

test('pilihan yang berbeda-beda dibiarkan kosong', () => {
  assert.deepEqual(suggest([pg('Baca')], [...committed('a', 'c1'), ...committed('b', 'c2')]), [])
})

test('credential lama yang sudah dihapus di n8n tidak disarankan', () => {
  assert.deepEqual(suggest([pg('Baca')], [...committed('a', 'dihapus'), ...committed('b', 'c1')]), [['Baca', 'c1', 'history', 1]])
})

test('credential asal yang berbeda tidak ikut terpengaruh', () => {
  assert.deepEqual(suggest([pg('Baca', 'dev2', 'PG Lain')], committed('a', 'c1')), [])
})

test('nama yang sama dipakai kalau belum ada riwayat', () => {
  assert.deepEqual(suggest([pg('Baca', 'dev9', 'pg  replica')]), [['Baca', 'c2', 'name', undefined]])
})

test('satu-satunya credential bertipe itu dipakai', () => {
  assert.deepEqual(suggest([pg('Baca')], [], [prod, slack]), [['Baca', 'c1', 'only_option', undefined]])
})

test('node ambigu tidak pernah diisi', () => {
  const twoTypes: N8nNode = { name: 'HTTP', credentials: { postgres: { id: '1' }, slackApi: { id: '2' } } }
  assert.deepEqual(suggest([pg('Dobel'), pg('Dobel'), twoTypes], [], [prod, slack]), [])
})

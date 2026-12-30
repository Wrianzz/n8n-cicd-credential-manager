import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CredentialEntry, N8nNode } from '../src/types.js'
import { extractCredentialNodeOptions, extractSelectedSubworkflowIds, validateCredentialMap } from '../src/modules/maps/validation.js'

const nodes: N8nNode[] = [
  { name: 'DB', type: 'n8n-nodes-base.postgres', credentials: { postgres: {} } },
  { name: 'Slack', type: 'n8n-nodes-base.slack', credentials: { slackApi: {} } },
  { name: 'Set', type: 'n8n-nodes-base.set' }
]
const credentials = [
  { id: 'c1', name: 'PG Prod', type: 'postgres' },
  { id: 'c3', name: 'Slack Prod', type: 'slackApi' }
]
const db: CredentialEntry = { nodeName: 'DB', credentialName: 'PG Prod', credentialId: 'c1' }
const slack: CredentialEntry = { nodeName: 'Slack', credentialName: 'Slack Prod', credentialId: 'c3' }

function validate(entries: CredentialEntry[], options: { nodes?: N8nNode[]; credentials?: typeof credentials | null } = {}) {
  const result = validateCredentialMap({
    workflowId: 'wf',
    workflow: [{ nodes: options.nodes ?? nodes }],
    map: { entries },
    credentials: options.credentials === undefined ? credentials : options.credentials
  })
  const codes = result.results.filter((item) => item.severity !== 'info').map((item) => item.code)
  return { valid: result.valid, codes }
}

test('mapping lengkap dan benar lolos tanpa peringatan', () => {
  assert.deepEqual(validate([db, slack]), { valid: true, codes: [] })
})

test('credential ID yang tidak ada di n8n ditolak', () => {
  assert.deepEqual(validate([{ ...db, credentialId: 'ngawur' }, slack]), { valid: false, codes: ['CREDENTIAL_NOT_FOUND'] })
})

test('tipe credential yang tidak cocok ditolak', () => {
  assert.deepEqual(validate([{ ...db, credentialId: 'c3' }, slack]), { valid: false, codes: ['CREDENTIAL_TYPE_MISMATCH'] })
})

test('node yang di-mapping dua kali ditolak', () => {
  assert.deepEqual(validate([db, slack, db]), { valid: false, codes: ['DUPLICATE_NODE_MAPPING'] })
})

test('node yang belum di-mapping hanya peringatan', () => {
  assert.deepEqual(validate([db]), { valid: true, codes: ['NODE_NOT_MAPPED'] })
})

test('node nonaktif tidak perlu di-mapping', () => {
  assert.deepEqual(validate([db], { nodes: [nodes[0], { ...nodes[1], disabled: true }] }), { valid: true, codes: [] })
})

test('credential yang sudah di-rename hanya peringatan', () => {
  assert.deepEqual(validate([{ ...db, credentialName: 'Nama Lama' }, slack]), { valid: true, codes: ['CREDENTIAL_NAME_MISMATCH'] })
})

test('n8n tidak bisa dihubungi: commit tidak diblokir, tapi ada peringatan', () => {
  assert.deepEqual(validate([db, slack], { credentials: null }), { valid: true, codes: ['CREDENTIALS_UNVERIFIED'] })
})

test('n8n memang tidak punya credential: tetap ditolak', () => {
  assert.equal(validate([db, slack], { credentials: [] }).valid, false)
})

test('genericAuthType menentukan tipe yang dipakai validator dan pilihan di UI', () => {
  const http: N8nNode = { name: 'HTTP', parameters: { genericAuthType: 'httpHeaderAuth' }, credentials: { httpHeaderAuth: {}, httpBasicAuth: {} } }
  assert.deepEqual(extractCredentialNodeOptions([{ nodes: [http] }]).map((option) => option.credentialType), ['httpHeaderAuth'])
})

test('sub-workflow terdeteksi dari semua format referensi', () => {
  const call = (workflowId: unknown, type = 'n8n-nodes-base.executeWorkflow'): N8nNode => ({ name: 'x', type, parameters: { workflowId } })
  assert.deepEqual(extractSelectedSubworkflowIds([{
    nodes: [
      call('lama01'),
      call({ __rl: true, mode: 'list', value: 'list01' }),
      call({ __rl: true, mode: 'id', value: 'id01' }),
      call({ __rl: true, mode: 'url', value: 'https://n8n.local/workflow/url01?x=1' }),
      call({ __rl: true, mode: 'id', value: 'tool01' }, '@n8n/n8n-nodes-langchain.toolWorkflow'),
      call({ __rl: true, mode: 'id', value: '={{ $json.id }}' }),
      call({ __rl: true, mode: 'id', value: '' }),
      call({ __rl: true, mode: 'id', value: 'target01' }, 'n8n-nodes-base.n8n')
    ]
  }]), ['lama01', 'list01', 'id01', 'url01', 'tool01'])
})

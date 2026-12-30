import assert from 'node:assert/strict'
import { appendFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

process.env.REPO_PATH ??= tmpdir()
const { AuditService } = await import('../src/modules/audit/audit.service.js')
const dir = await mkdtemp(path.join(tmpdir(), 'audit-test-'))
after(() => rm(dir, { recursive: true, force: true }))

const entry = (workflowId: string) => ({ actorEmail: 'a@b.c', action: 'MAP_COMMIT' as const, workflowId, traceId: 't' })

test('log tetap ada setelah restart, terbaru di atas, dan bisa difilter', async () => {
  const file = path.join(dir, 'sub', 'audit.jsonl')
  const first = new AuditService(file)
  await first.init()
  await Promise.all(['w1', 'w2', 'w1'].map((id) => first.create(entry(id))))

  const restarted = new AuditService(file)
  await restarted.init()
  await restarted.create(entry('w3'))
  assert.deepEqual((await restarted.list({})).data.map((log) => log.workflowId), ['w3', 'w1', 'w2', 'w1'])
  assert.equal((await restarted.list({ matches: (log) => log.workflowId === 'w1' })).pagination.total, 2)
  assert.deepEqual((await restarted.list({ page: 2, limit: 3 })).data.map((log) => log.workflowId), ['w1'])
})

test('baris yang terpotong dilewati dan tidak merusak log berikutnya', async () => {
  const file = path.join(dir, 'rusak.jsonl')
  const audit = new AuditService(file)
  await audit.init()
  await audit.create(entry('w1'))
  await appendFile(file, '{"id":"aud_terpot')
  assert.equal((await audit.list({})).pagination.total, 1)

  const restarted = new AuditService(file)
  await restarted.init()
  await restarted.create(entry('w2'))
  assert.deepEqual((await restarted.list({})).data.map((log) => log.workflowId), ['w2', 'w1'])
})

test('folder yang tidak bisa ditulis membuat start gagal dengan pesan jelas', async () => {
  const file = path.join(dir, 'file-biasa')
  await appendFile(file, 'x')
  await assert.rejects(new AuditService(path.join(file, 'audit.jsonl')).init(), /AUDIT_LOG_PATH/)
})

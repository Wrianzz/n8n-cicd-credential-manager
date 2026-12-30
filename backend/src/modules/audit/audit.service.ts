import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { config } from '../../config.js'

export type AuditAction =
  | 'BRANCH_SYNC'
  | 'MAP_VALIDATE'
  | 'DRAFT_SAVE'
  | 'MAP_COMMIT'
  | 'MAP_CONFLICT'

export type AuditLog = {
  id: string
  actorEmail: string
  action: AuditAction
  branchName?: string
  workflowId?: string
  targetPath?: string
  beforeHash?: string
  afterHash?: string
  commitSha?: string
  diffJson?: unknown
  metadata?: unknown
  traceId: string
  createdAt: string
}

/** Audit log append-only, satu JSON per baris, supaya tetap ada setelah restart. */
export class AuditService {
  private writes: Promise<void> = Promise.resolve()

  constructor(private readonly filePath: string) {}

  /** Dipanggil saat start, supaya folder yang tidak bisa ditulis ketahuan sebelum ada commit. */
  async init() {
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true })
      // Baris baru memisahkan log berikutnya dari baris yang mungkin terpotong saat server mati.
      await appendFile(this.filePath, '\n')
    } catch (error) {
      throw new Error(`Audit log ${this.filePath} tidak bisa ditulis. Cek AUDIT_LOG_PATH dan izin foldernya.`, { cause: error })
    }
  }

  /** Tidak pernah melempar error: commit yang sudah di-push tidak boleh dilaporkan gagal hanya karena log. */
  async create(input: Omit<AuditLog, 'id' | 'createdAt'>): Promise<AuditLog> {
    const log: AuditLog = { id: `aud_${randomUUID()}`, createdAt: new Date().toISOString(), ...input }
    const line = `${JSON.stringify(log)}\n`
    this.writes = this.writes.then(() => appendFile(this.filePath, line)).catch((error) => {
      console.error('[audit] gagal menulis audit log:', error, line)
    })
    await this.writes
    return log
  }

  async list(filter: { branchName?: string; workflowId?: string; limit?: number; page?: number }) {
    const page = filter.page ?? 1
    const limit = filter.limit ?? 20
    const rows: AuditLog[] = []

    for await (const line of createInterface({ input: createReadStream(this.filePath, 'utf8'), crlfDelay: Infinity })) {
      if (!line) continue
      let log: AuditLog
      // Baris terakhir bisa terpotong kalau server mati saat menulis.
      try { log = JSON.parse(line) as AuditLog } catch { continue }
      if (filter.branchName && log.branchName !== filter.branchName) continue
      if (filter.workflowId && log.workflowId !== filter.workflowId) continue
      rows.push(log)
    }

    rows.reverse()
    return {
      data: rows.slice((page - 1) * limit, page * limit),
      pagination: { page, limit, total: rows.length }
    }
  }
}

export const auditService = new AuditService(config.AUDIT_LOG_PATH)

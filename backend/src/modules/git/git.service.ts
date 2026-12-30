import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { allowedBranchRegex, config, assertValidBranchName, assertValidWorkflowId } from '../../config.js'
import { AppError } from '../../utils/app-error.js'

const execFileAsync = promisify(execFile)

export type BranchInfo = {
  branchName: string
  workflowId: string
  workflowName: string | null
  folderPath: string | null
  teamFolder: string | null
  headSha: string
  status: 'active'
  /** Jumlah entri di file mapping; 0 kalau belum ada. */
  entryCount: number
}

type ExecOptions = {
  cwd?: string
  allowFailure?: boolean
}

function parseJsonOrNull(content: string | null): unknown {
  if (!content) return null
  try { return JSON.parse(content) } catch { return null }
}

export class GitService {
  private lastFetchAt = 0
  private fetching: Promise<void> | null = null
  /** Isi branch hanya berubah kalau SHA-nya berubah, jadi hasil baca aman disimpan per SHA. */
  private branchCache = new Map<string, { sha: string; info: BranchInfo }>()

  constructor(
    private readonly repoPath = config.REPO_PATH,
    private readonly remote = config.GIT_REMOTE
  ) {}

  getRemoteName() {
    return this.remote
  }

  private async git(args: string[], options: ExecOptions = {}) {
    try {
      const { stdout, stderr } = await execFileAsync('git', args, {
        cwd: options.cwd ?? this.repoPath,
        maxBuffer: 20 * 1024 * 1024
      })
      return { stdout: String(stdout), stderr: String(stderr) }
    } catch (err: any) {
      if (options.allowFailure) {
        return { stdout: String(err.stdout ?? ''), stderr: String(err.stderr ?? err.message ?? '') }
      }
      throw new AppError(500, 'GIT_COMMAND_FAILED', `Git command gagal: git ${args.join(' ')}`, {
        stderr: String(err.stderr ?? err.message ?? '')
      })
    }
  }

  /** Dilewati kalau fetch terakhir belum lebih tua dari maxAgeSeconds. Panggilan bersamaan berbagi satu proses. */
  async fetch(maxAgeSeconds = 0) {
    if (!this.fetching && Date.now() - this.lastFetchAt < maxAgeSeconds * 1000) return
    this.fetching ??= this.git(['fetch', '--prune', this.remote])
      .then(() => { this.lastFetchAt = Date.now() })
      .finally(() => { this.fetching = null })
    await this.fetching
  }

  async listWorkflowBranches(query?: string): Promise<BranchInfo[]> {
    await this.fetch(config.GIT_FETCH_TTL_SECONDS)
    const { stdout } = await this.git([
      'for-each-ref',
      `refs/remotes/${this.remote}/workflow`,
      '--format=%(refname:lstrip=3)|%(objectname)'
    ])
    const heads = stdout.split('\n').filter(Boolean).map((line) => {
      const [branchName, sha] = line.split('|')
      return { branchName, sha }
    }).filter(({ branchName }) => allowedBranchRegex.test(branchName))

    const stale = heads.filter(({ branchName, sha }) => this.branchCache.get(branchName)?.sha !== sha)
    const files = await this.readFilesFromBranches(stale.flatMap(({ branchName }) => {
      const workflowId = branchName.replace('workflow/', '')
      return [this.workflowJsonPath(workflowId), this.workflowMetadataPath(workflowId), this.credentialMapPath(workflowId)]
        .map((filePath) => ({ branchName, filePath }))
    }))

    const fresh = stale.map(({ branchName, sha }, index) => {
      const [workflow, metadata, map] = files.slice(index * 3, index * 3 + 3)
      const folderPath = metadata?.trim() || null
      const entries = (parseJsonOrNull(map) as { entries?: unknown } | null)?.entries
      const info: BranchInfo = {
        branchName,
        workflowId: branchName.replace('workflow/', ''),
        workflowName: this.extractWorkflowName(parseJsonOrNull(workflow)),
        folderPath,
        teamFolder: this.extractTeamFolder(folderPath),
        headSha: sha.slice(0, 12),
        status: 'active',
        entryCount: Array.isArray(entries) ? entries.length : 0
      }
      return [branchName, { sha, info }] as const
    })

    // Disusun ulang dari daftar branch terbaru, supaya branch yang sudah dihapus tidak tertinggal.
    const updated = new Map([...this.branchCache, ...fresh])
    this.branchCache = new Map(heads.flatMap(({ branchName }) => {
      const cached = updated.get(branchName)
      return cached ? [[branchName, cached] as const] : []
    }))
    const branches = [...this.branchCache.values()].map(({ info }) => info)

    const normalizedQuery = query?.trim().toLowerCase()

    return branches.filter((branch) => !normalizedQuery || [
      branch.workflowId,
      branch.branchName,
      branch.workflowName,
      branch.folderPath,
      branch.teamFolder
    ].some((value) => value?.toLowerCase().includes(normalizedQuery)))
  }

  async getRemoteHeadSha(branchName: string): Promise<string> {
    assertValidBranchName(branchName)
    await this.fetch()
    const { stdout } = await this.git(['rev-parse', '--verify', '--quiet', `${this.remote}/${branchName}`], { allowFailure: true })
    const headSha = stdout.trim()
    if (!headSha) throw new AppError(404, 'BRANCH_NOT_FOUND', `Branch ${branchName} tidak ditemukan di remote.`, { branchName })
    return headSha
  }

  async readFileFromBranch(branchName: string, filePath: string): Promise<string | null> {
    assertValidBranchName(branchName)
    const safeFilePath = this.assertSafeRepoRelativePath(filePath)
    const { stdout, stderr } = await this.git(['show', `${this.remote}/${branchName}:${safeFilePath}`], {
      allowFailure: true
    })

    if (stderr.includes('exists on disk, but not in') || stderr.includes('does not exist') || stderr.includes('Path')) return null
    if (stderr && !stdout) return null
    return stdout
  }

  async readJsonFromBranch<T>(branchName: string, filePath: string): Promise<T | null> {
    const content = await this.readFileFromBranch(branchName, filePath)
    if (!content) return null
    try { return JSON.parse(content) as T } catch {
      throw new AppError(422, 'REPO_JSON_INVALID', `File ${filePath} bukan JSON valid.`, { filePath })
    }
  }

  /** Daftar workflow dari data lokal, tanpa fetch. */
  async listWorkflowIds(): Promise<string[]> {
    const { stdout } = await this.git(['for-each-ref', `refs/remotes/${this.remote}/workflow`, '--format=%(refname:lstrip=3)'])
    return stdout.split('\n').filter((name) => allowedBranchRegex.test(name)).map((name) => name.replace('workflow/', ''))
  }

  /** Membaca banyak file lewat satu proses git, jauh lebih ringan daripada satu `git show` per file. */
  async readFilesFromBranches(files: Array<{ branchName: string; filePath: string }>): Promise<Array<string | null>> {
    if (files.length === 0) return []
    const names = files.map(({ branchName, filePath }) => {
      assertValidBranchName(branchName)
      return `${this.remote}/${branchName}:${this.assertSafeRepoRelativePath(filePath)}`
    })

    const output = await new Promise<Buffer>((resolve, reject) => {
      const child = spawn('git', ['cat-file', '--batch'], { cwd: this.repoPath })
      const chunks: Buffer[] = []
      let stderr = ''
      const fail = (reason: string) => reject(new AppError(500, 'GIT_COMMAND_FAILED', 'Git command gagal: git cat-file --batch', { stderr: reason }))
      child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
      child.stderr.on('data', (chunk) => { stderr += String(chunk) })
      child.on('error', (error) => fail(error.message))
      child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : fail(stderr)))
      child.stdin.on('error', () => {})
      child.stdin.end(`${names.join('\n')}\n`)
    })

    // Tiap jawaban: "<sha> blob <ukuran>\n<isi>\n", atau "<nama> missing\n".
    let offset = 0
    return names.map(() => {
      const headerEnd = output.indexOf(10, offset)
      const header = output.toString('utf8', offset, headerEnd)
      offset = headerEnd + 1
      const size = header.match(/^[0-9a-f]+ blob (\d+)$/)?.[1]
      if (size === undefined) return null
      const content = output.toString('utf8', offset, offset + Number(size))
      offset += Number(size) + 1
      return content
    })
  }

  workflowJsonPath(workflowId: string) { assertValidWorkflowId(workflowId); return `workflows/${workflowId}.json` }
  credentialMapPath(workflowId: string) { assertValidWorkflowId(workflowId); return `workflows/credential-maps/${workflowId}.credentials.json` }
  workflowMetadataPath(workflowId: string) { assertValidWorkflowId(workflowId); return `workflows/metadata/${workflowId}.meta` }

  async readWorkflowFolderPath(branchName: string, workflowId: string): Promise<string | null> {
    const content = await this.readFileFromBranch(branchName, this.workflowMetadataPath(workflowId))
    const folderPath = content?.trim()
    return folderPath || null
  }

  private extractTeamFolder(folderPath: string | null) {
    return folderPath?.split('/').map((segment) => segment.trim()).filter(Boolean)[0] ?? null
  }

  extractWorkflowName(workflow: unknown): string | null {
    if (Array.isArray(workflow)) return workflow.map((item) => this.extractWorkflowName(item)).find(Boolean) ?? null
    if (!workflow || typeof workflow !== 'object') return null
    const record = workflow as Record<string, unknown>
    const directName = record.name
    if (typeof directName === 'string' && directName.trim()) return directName.trim()
    return this.extractWorkflowName(record.workflow) ?? this.extractWorkflowName(record.data)
  }

  /** Memakai SHA yang sudah diperiksa pemanggil. Kalau remote berubah setelahnya, push yang akan menolak. */
  async withWorktree<T>(commitSha: string, handler: (worktreePath: string) => Promise<T>): Promise<T> {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'credential-manager-'))
    const worktreePath = path.join(tempDir, 'repo')
    try {
      await this.git(['worktree', 'add', '--detach', worktreePath, commitSha])
      await this.git(['config', 'user.name', 'Credential Manager'], { cwd: worktreePath })
      await this.git(['config', 'user.email', 'credential-manager@example.local'], { cwd: worktreePath })
      return await handler(worktreePath)
    } finally {
      await this.git(['worktree', 'remove', '--force', worktreePath], { allowFailure: true })
      await rm(tempDir, { recursive: true, force: true })
    }
  }

  async writeRepoFile(worktreePath: string, repoRelativePath: string, content: string) {
    const safePath = this.assertSafeRepoRelativePath(repoRelativePath)
    const absolute = path.join(worktreePath, safePath)
    await mkdir(path.dirname(absolute), { recursive: true })
    await writeFile(absolute, content, 'utf8')
  }
  async readWorktreeFile(worktreePath: string, repoRelativePath: string): Promise<string | null> {
    const safePath = this.assertSafeRepoRelativePath(repoRelativePath)
    try { return await readFile(path.join(worktreePath, safePath), 'utf8') } catch { return null }
  }
  async diff(worktreePath: string): Promise<string> {
    const { stdout } = await this.git(['diff', '--', 'workflows/credential-maps'], { cwd: worktreePath }); return stdout
  }
  async hasChanges(worktreePath: string): Promise<boolean> {
    const { stdout } = await this.git(['status', '--porcelain', '--', 'workflows/credential-maps'], { cwd: worktreePath }); return stdout.trim().length > 0
  }
  async commitAndPush(worktreePath: string, branchName: string, message: string): Promise<string> {
    assertValidBranchName(branchName)
    await this.git(['add', 'workflows/credential-maps'], { cwd: worktreePath })
    await this.git(['commit', '-m', message], { cwd: worktreePath })
    const { stdout } = await this.git(['rev-parse', 'HEAD'], { cwd: worktreePath })
    const commitSha = stdout.trim()
    try {
      await this.git(['push', this.remote, `HEAD:${branchName}`], { cwd: worktreePath })
    } catch (error) {
      if (error instanceof AppError && /non-fast-forward|fetch first|cannot lock ref/.test(JSON.stringify(error.details))) {
        throw new AppError(409, 'REMOTE_BRANCH_CHANGED', `Branch ${branchName} baru saja berubah di remote. Muat ulang lalu coba lagi.`)
      }
      throw error
    }
    return commitSha
  }
  private assertSafeRepoRelativePath(repoRelativePath: string) {
    const normalized = path.posix.normalize(repoRelativePath).replace(/^\/+/, '')
    if (normalized.startsWith('..') || path.isAbsolute(normalized)) throw new AppError(400, 'INVALID_REPO_PATH', 'Path repository tidak valid.', { repoRelativePath })
    return normalized
  }
}

export const gitService = new GitService()

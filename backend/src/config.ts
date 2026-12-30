import 'dotenv/config'
import { z } from 'zod'
import { booleanFromString } from './utils/env.js'

const EnvSchema = z.object({
  PORT: z.coerce.number().default(8080),
  HOST: z.string().default('0.0.0.0'),

  REPO_PATH: z.string().min(1, 'REPO_PATH wajib diisi'),
  GIT_REMOTE: z.string().default('origin'),
  ALLOWED_BRANCH_REGEX: z.string().default('^workflow/[A-Za-z0-9_-]+$'),

  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().optional(),

  N8N_API_BASE_URL: z.string().optional(),
  N8N_API_KEY: z.string().optional(),
  N8N_ALLOW_SELF_SIGNED_TLS: booleanFromString(false),

  AUTH_MODE: z.enum(['dev', 'keycloak']).default('dev'),
  DEV_USER_EMAIL: z.string().email().default('operator@example.com'),
  DEV_USER_NAME: z.string().default('Development Operator'),

  APP_PUBLIC_URL: z.string().default('http://localhost:5173'),

  OIDC_ISSUER_URL: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  OIDC_CLIENT_SECRET: z.string().optional(),

  OIDC_REQUIRED_CLIENT_ROLE: z.string().optional(),

  AUDIT_LOG_PATH: z.string().default('./data/audit.jsonl'),
  /** Halaman daftar memakai hasil git fetch terakhir selama belum lewat batas ini. */
  GIT_FETCH_TTL_SECONDS: z.coerce.number().min(0).default(30),

  SESSION_COOKIE_NAME: z.string().default('ccp_session'),
  SESSION_COOKIE_SECRET: z.string().min(32).optional(),
  SESSION_COOKIE_SECURE: booleanFromString(false),
  SESSION_TTL_SECONDS: z.coerce.number().default(60 * 60 * 8)
})

export const config = EnvSchema.parse(process.env)

export const allowedBranchRegex = new RegExp(config.ALLOWED_BRANCH_REGEX)
export const workflowIdRegex = /^[A-Za-z0-9_-]+$/

export function assertValidWorkflowId(workflowId: string) {
  if (!workflowIdRegex.test(workflowId)) {
    throw new Error(`Invalid workflowId: ${workflowId}`)
  }
}

export function assertValidBranchName(branchName: string) {
  if (!allowedBranchRegex.test(branchName)) {
    throw new Error(`Invalid branchName: ${branchName}`)
  }
}

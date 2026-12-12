import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'

const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
  path.resolve(process.cwd(), '..', '..', '.env'),
]
for (const p of candidateEnvPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p })
    break
  }
}

function required(name) {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}. Set it in .env before starting the server.`)
  }
  return value
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'production',
  PORT: Number(process.env.PORT) || 5000,
  SUPABASE_DB_URL: process.env.USE_PGLITE === 'true' ? (process.env.SUPABASE_DB_URL || '') : required('SUPABASE_DB_URL'),
  SUPABASE_SYSTEM_DB_URL: process.env.USE_PGLITE === 'true' ? (process.env.SUPABASE_SYSTEM_DB_URL || '') : required('SUPABASE_SYSTEM_DB_URL'),
  JWT_SECRET: required('JWT_SECRET'),
  TOTP_ENCRYPTION_KEY: required('TOTP_ENCRYPTION_KEY'),
  ALLOWED_ORIGINS: (process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  OCR_SPACE_API_KEY: process.env.USE_PGLITE === 'true' ? (process.env.OCR_SPACE_API_KEY || '') : required('OCR_SPACE_API_KEY'),
  SUPABASE_URL: process.env.USE_PGLITE === 'true' ? (process.env.SUPABASE_URL || '') : required('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: process.env.USE_PGLITE === 'true' ? (process.env.SUPABASE_SERVICE_ROLE_KEY || '') : required('SUPABASE_SERVICE_ROLE_KEY'),
  SUPABASE_RECEIPTS_BUCKET: process.env.SUPABASE_RECEIPTS_BUCKET || 'receipts',

  RESEND_API_KEY: process.env.USE_PGLITE === 'true' ? (process.env.RESEND_API_KEY || '') : required('RESEND_API_KEY'),
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
  APP_URL: (process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN || 'http://localhost:3000').split(',')[0].trim(),

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  FCM_SERVICE_ACCOUNT_JSON: process.env.FCM_SERVICE_ACCOUNT_JSON || '',

  GROQ_API_KEY: process.env.USE_PGLITE === 'true' ? (process.env.GROQ_API_KEY || '') : required('GROQ_API_KEY'),
  GROQ_MODEL: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-flash-latest',

  PROACTIVE_AGENT_INTERVAL_MINUTES: Number(process.env.PROACTIVE_AGENT_INTERVAL_MINUTES) || 30,
  // Users or households handled at the same time by the background checks. Each one holds a database connection,
  // so keep this well below the pool size (10) or ordinary requests will queue behind the job.
  PROACTIVE_AGENT_CONCURRENCY: Number(process.env.PROACTIVE_AGENT_CONCURRENCY) || 2,
  // Set to 'false' on web instances when the background jobs run in their own worker process.
  RUN_BACKGROUND_JOBS: process.env.RUN_BACKGROUND_JOBS !== 'false',

  SENTRY_DSN: process.env.SENTRY_DSN || '',
  SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT || '',
  SENTRY_TRACES_SAMPLE_RATE: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
}

import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

// -- Project root (always derived from source location, never cwd) --
const THIS_DIR = dirname(fileURLToPath(import.meta.url))   // server/src/
export const PROJECT_ROOT = resolve(THIS_DIR, '..', '..')  // project root

// -- Load .env (project-root/.env) into process.env (lowest priority) --
const ENV_PATH = resolve(PROJECT_ROOT, '.env')
if (existsSync(ENV_PATH)) {
  const text = readFileSync(ENV_PATH, 'utf-8')
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    const value = line.slice(eq + 1).trim()
    // Only set if not already in process.env (env vars take precedence)
    if (key && !(key in process.env)) {
      process.env[key] = value
    }
  }
}

// -- Resolve helpers --
// .env values are RELATIVE paths (resolved against PROJECT_ROOT).
// process.env values that happen to be absolute are used as-is.
// Default paths stay inside the project for backward compatibility.

function resolvePath(envKey: string, defaultRel: string): string {
  const val = process.env[envKey]
  if (!val) return resolve(PROJECT_ROOT, defaultRel)
  return resolve(PROJECT_ROOT, val)
}

// -- Exported paths (lazy so tests can set env vars before first access) --
export const STORAGE_DIR = (): string => resolvePath('IMAGE_CONFUSION_STORAGE_DIR', 'storage')
export const LOGS_DIR    = (): string => resolvePath('IMAGE_CONFUSION_LOGS_DIR', 'logs')
export const PUBLIC_DIR  = (): string => resolvePath('IMAGE_CONFUSION_PUBLIC_DIR', 'public')
export const TMP_DIR     = (): string => resolvePath('IMAGE_CONFUSION_TMP_DIR', 'tmp')
export const PORT        = parseInt(process.env.PORT || '3000', 10)

// The exact module and runtime version that both the tests and production use.
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

export const script = stripTypeScriptTypes(readFileSync(new URL('worker.ts', import.meta.url), 'utf8'))
export const compatibilityDate = '2026-10-01'

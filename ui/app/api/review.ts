import type { Impact } from './schema'
import type { Write } from './contract'

export type Prompt = {
  label: string
  detail: string
  danger?: boolean
  present?: (decision: Decision) => void
}
export type Decision = { report: Impact; prompt: Prompt; settle: (ok: boolean) => void }
const requests = new EventTarget()

export function listenForReviews(receive: (decision: Decision) => void) {
  function ask(event: Event) {
    event.preventDefault()
    receive((event as CustomEvent<Decision>).detail)
  }
  requests.addEventListener('review', ask)
  return () => requests.removeEventListener('review', ask)
}

export async function consent(report: Impact, prompt: Prompt) {
  const approved = await new Promise<boolean>((settle) => {
    if (prompt.present) {
      prompt.present({ report, prompt, settle })
      return
    }
    if (
      requests.dispatchEvent(
        new CustomEvent('review', { cancelable: true, detail: { report, prompt, settle } }),
      )
    )
      settle(false)
  })
  if (!approved) throw new DOMException('Review cancelled.', 'AbortError')
}

// Only the presence of a private input belongs in a review. The final request
// is the only one that authenticates the supplied values.
export function publicInput(key: Write, value: unknown) {
  if (value == null) return null
  const body = value as Record<string, unknown>
  if (key === 'PUT owner') return { end_keys: !!body.end_keys }
  if (key === 'POST questions/:id' && 'password' in body) return { password: true }
  if (key === 'POST setup/import') {
    const choices = body.choices as { links: { key: string }[] }[]
    return {
      action: 'apply',
      choices: choices.map((choice) => ({
        ...choice,
        links: choice.links.map((link) => ({ ...link, key: !!link.key })),
      })),
    }
  }
  return value
}

const subjects: Partial<Record<Write, string>> = {
  'PUT owner': 'Change password',
  'POST keys': 'Create full access key',
  'DELETE music/artists/:id': 'Forget artist',
  'PUT music/settings': 'Change music tracking',
  'PUT folders': 'Change library folders',
  'PUT quality': 'Resume score holds',
  'PUT advanced': 'Allow automatic replacements',
  'PUT backups': 'Keep fewer backups',
  'POST connections': 'Connect',
  'PUT connections/:id': 'Save connection',
  'POST titles': 'Update existing title',
  'POST titles/:id/monitor': 'Change monitoring',
  'PUT titles/:id/quality': 'Replace quality rules',
  'POST titles/:id/match': 'Match videos',
  'POST questions/:id': 'Apply answer',
  'POST setup/step': 'Finish setup',
}
export function promptFor(key: Write): Prompt {
  const detail =
    key === 'PUT folders'
      ? 'Saving can permanently forget matches for files missing from the selected folders.'
      : 'Check what will change before continuing.'
  return { label: subjects[key] ?? 'Apply change', detail }
}

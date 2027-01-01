import { z } from 'zod'
import { application, importChoice, importSite, type ImportChoice } from '../api/contract.ts'

const storageKey = 'arrtery.imports'
// Keep the chosen search mode on reload. Never persist credentials or address and folder overrides.
const saved = z
  .array(
    z.object({
      app: application,
      choice: importChoice
        .omit({ links: true })
        .extend({ links: z.array(importSite.extend({ index: z.number().int().nonnegative() })) }),
    }),
  )
  .max(application.options.length)

export function clearImports() {
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    /* Private browsing may disable storage. */
  }
}

export function saveImports(plans: { app: z.infer<typeof application>; choice: ImportChoice }[]) {
  if (!plans.length) return clearImports()
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(saved.parse(plans)))
  } catch {
    clearImports()
  }
}

export function loadImports() {
  try {
    const plans = saved.parse(JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'))
    return plans.map(({ app, choice }) => ({
      app,
      choice: {
        ...choice,
        links: choice.links.map((link) => ({ ...link, address: '', folder: '', key: '' })),
      },
    }))
  } catch {
    clearImports()
    return []
  }
}

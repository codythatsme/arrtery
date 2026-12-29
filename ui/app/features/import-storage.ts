import { z } from 'zod'
import { application, importChoice, type ImportChoice } from '../api/contract.ts'

const storageKey = 'arrtery.imports'
// Re-fetch the previews. Never persist source settings or connection overrides.
const saved = z
  .array(
    z.object({
      app: application,
      choice: importChoice
        .omit({ links: true })
        .extend({ links: z.array(z.object({ index: z.number().int().nonnegative() })) }),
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
        links: choice.links.map(({ index }) => ({ index, address: '', folder: '', key: '' })),
      },
    }))
  } catch {
    clearImports()
    return []
  }
}

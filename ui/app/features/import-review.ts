import type { ImportChoice } from '../api/contract.ts'
import type { ImportSummary } from '../api/schema.ts'

export const pageSize = 25

export function titlesForReview(titles: ImportSummary[], words: string, missingOnly: boolean) {
  const search = words.trim().toLocaleLowerCase()
  const partial = (t: ImportSummary) => Number(t.present > 0 && t.missing > 0)
  return titles
    .filter((t) => (!missingOnly || t.missing > 0) && t.name.toLocaleLowerCase().includes(search))
    .sort((a, b) => partial(b) - partial(a) || a.name.localeCompare(b.name))
}

export function qualityGroups(titles: ImportSummary[]) {
  const groups = new Map<string, ImportSummary[]>()
  for (const title of titles) {
    if (!title.warnings.length) continue
    const key = JSON.stringify([title.profile_id, title.allowed, title.warnings])
    const group = groups.get(key)
    if (group) group.push(title)
    else groups.set(key, [title])
  }
  return groups
}

export function heldCount(
  titles: ImportSummary[],
  choice: Pick<ImportChoice, 'quality' | 'root' | 'relaxed'>,
) {
  if (!choice.quality || !choice.root) return 0
  const relaxed = new Set(choice.relaxed)
  return titles.filter((t) => t.root === choice.root && t.warnings.length && !relaxed.has(t.id)).length
}

export function setGroup(relaxed: number[], group: ImportSummary[], enabled: boolean) {
  const selection = new Set(relaxed)
  for (const title of group) {
    if (enabled) selection.add(title.id)
    else selection.delete(title.id)
  }
  return [...selection]
}

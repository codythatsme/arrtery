import type { ImportChoice } from '../api/contract.ts'
import type { ImportPreview, ImportSummary } from '../api/schema.ts'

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

export type SourceApp = 'sonarr' | 'radarr' | 'prowlarr' | 'lidarr'
export const sources = { sonarr: 'Sonarr', radarr: 'Radarr', prowlarr: 'Prowlarr', lidarr: 'Lidarr' }
export type ImportPlan = {
  app: SourceApp
  preview: ImportPreview
  choice: ImportChoice
  reviewed?: boolean
}

export function newPlan(app: SourceApp, preview: ImportPreview, local?: string): ImportPlan {
  const root = preview.roots[0] ?? ''
  return {
    app,
    preview,
    choice: {
      ticket: preview.ticket,
      root,
      local: root ? local || root : '',
      history: false,
      tracking: true,
      quality: app !== 'lidarr',
      naming: false,
      upcoming: true,
      missing: [],
      paused: [],
      stop_future: [],
      relaxed: [],
      blocks: [],
      links: [],
    },
  }
}

export function revise(plan: ImportPlan, part: Partial<ImportChoice>): ImportPlan {
  const choice = { ...plan.choice, ...part }
  if ('root' in part) {
    choice.local =
      !part.root || plan.choice.local === plan.choice.root ? (part.root ?? '') : plan.choice.local
    choice.blocks = []
  }
  if ('root' in part || 'local' in part) choice.retention_days = undefined
  if ('root' in part || 'tracking' in part) {
    choice.missing = []
    choice.paused = []
    choice.stop_future = []
  }
  if ('root' in part || 'quality' in part) choice.relaxed = []
  if ('paused' in part) choice.missing = choice.missing.filter((id) => !choice.paused.includes(id))
  const rulesChanged = 'relaxed' in part || 'quality' in part || 'root' in part
  return { ...plan, choice, reviewed: plan.reviewed && !rulesChanged }
}

export function selectedTitles({ preview, choice }: ImportPlan) {
  return choice.root ? preview.titles.filter((t) => t.root === choice.root) : []
}

export function olderGaps(plan: ImportPlan) {
  const paused = new Set(plan.choice.paused)
  const eligible = plan.choice.tracking
    ? selectedTitles(plan).filter((t) => t.monitored && t.missing > 0 && !paused.has(t.id))
    : []
  return { ids: eligible.map((t) => t.id), total: eligible.reduce((sum, t) => sum + t.missing, 0) }
}

export function selectBlocks(ids: number[], rows: { index: number }[], on: boolean) {
  const selected = new Set(ids)
  for (const { index } of rows) {
    if (on) selected.add(index)
    else selected.delete(index)
  }
  return [...selected]
}

export function needsQualityReview({ preview, choice, reviewed }: ImportPlan) {
  return !reviewed && heldCount(preview.titles, choice) > 0
}

export function hasTracking(plan: ImportPlan) {
  return (
    plan.choice.tracking &&
    !!plan.choice.root &&
    plan.preview.titles.some((t) => t.root === plan.choice.root && t.monitored)
  )
}

export function trackingCounts(plan: ImportPlan) {
  const { choice } = plan
  const paused = new Set(choice.paused)
  const requested = new Set(choice.missing)
  let following = 0,
    missing = 0
  if (choice.tracking && choice.root) {
    for (const title of plan.preview.titles) {
      if (title.root !== choice.root || !title.monitored || paused.has(title.id)) continue
      if (
        choice.upcoming &&
        (plan.app !== 'lidarr' || (title.future && !choice.stop_future.includes(title.id)))
      )
        following++
      if (requested.has(title.id)) missing += title.missing
    }
  }
  return { following, missing }
}

export function importProblem({ choice, preview, app }: ImportPlan) {
  if (
    !choice.root &&
    !choice.links.length &&
    !choice.notifications?.length &&
    !choice.history &&
    !choice.naming
  )
    return 'Choose something to import or discard this preview.'
  if (app !== 'lidarr' && choice.root && !choice.local.trim()) return 'Choose a local folder.'
  for (const link of choice.links) {
    const item = preview.links[link.index]
    if (!item) return 'Read this preview again.'
    for (const cap of [link.hourly_limit, link.daily_limit]) {
      if (cap !== undefined && (!Number.isInteger(cap) || cap < 1 || cap > 10000))
        return 'Enter a whole number from 1 to 10,000 for each limit on ' + item.name + '.'
    }
    if ((item.needs_key || link.address) && !link.key.trim())
      return 'Enter the credential for ' + item.name + ' or leave it out.'
  }
}

export function requiredFolder(plan: ImportPlan) {
  if (!plan.choice.root || plan.app === 'prowlarr') return
  return plan.app === 'lidarr' ? 'music' : plan.app === 'sonarr' ? 'tv' : 'films'
}

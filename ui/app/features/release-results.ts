import type { Offer } from '../api/schema.ts'

export const releaseOrders = [
  ['rank', 'Recommended'],
  ['new', 'Newest first'],
  ['small', 'Smallest first'],
  ['large', 'Largest first'],
  ['seeders', 'Most seeders'],
  ['source', 'Indexer'],
] as const
export type ReleaseOrder = (typeof releaseOrders)[number][0]

export function releaseResults(offers: Offer[], filter: string, order: ReleaseOrder) {
  const terms = filter.trim().toLowerCase().split(/\s+/)
  const results = offers.filter((o) => {
    const m = o.media
    const text = [
      o.name,
      o.source,
      o.way,
      o.resolution,
      o.said,
      m.format,
      m.video,
      m.audio,
      m.group,
      ...m.languages,
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => text.includes(term))
  })
  switch (order) {
    case 'rank':
      return results
    case 'new':
      return results.sort((a, b) => (b.posted ?? 0) - (a.posted ?? 0))
    case 'small':
      return results.sort((a, b) => (a.bytes || Infinity) - (b.bytes || Infinity))
    case 'large':
      return results.sort((a, b) => b.bytes - a.bytes)
    case 'seeders':
      return results.sort((a, b) => (b.seeders ?? -1) - (a.seeders ?? -1))
    case 'source':
      return results.sort((a, b) => a.source.localeCompare(b.source))
  }
}

export function releaseAge(posted: number | null, now: number) {
  if (!posted) return '—'
  const minutes = Math.max(0, Math.floor((now - posted) / 60))
  if (minutes < 60) return minutes ? minutes + 'm' : '<1m'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h'
  return Math.floor(minutes / 1440).toLocaleString() + 'd'
}

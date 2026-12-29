import type { Params } from '../api/contract.ts'

export const filters = {
  action: '',
  outcome: '',
  period: '',
  from: '',
  to: '',
  source: '',
  title: '',
  job: '',
  trace: '',
  id: '',
  q: '',
}
export type Filters = typeof filters

export type ActivityTarget = { event?: number; title?: number; job?: string; trace?: string; action?: string }
export function activityTarget(q: Record<string, unknown>): ActivityTarget {
  const id = (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
  const key = (value: unknown) =>
    typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value) ? value : undefined
  return {
    event: id(q.event),
    title: id(q.title),
    job: key(q.job),
    trace: key(q.trace),
    action: key(q.action),
  }
}

export function activityQuery(f: Filters, now: number): Params<'history'> | string {
  const params: Params<'history'> = { limit: 40 }
  for (const key of ['action', 'source', 'outcome', 'job', 'trace', 'q'] as const) {
    const value = f[key].trim()
    if (new TextEncoder().encode(value).length > 128) return 'Shorten the search or filter to 128 bytes.'
    if (value) params[key] = value
  }
  for (const key of ['title', 'id'] as const) {
    const value = f[key].trim()
    if (!value) continue
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
      return 'Enter a positive whole number for the ID.'
    params[key] = Number(value)
  }
  if (f.period === 'custom') {
    if (f.from) params.since = new Date(f.from + 'T00:00:00').getTime() / 1000
    if (f.to) {
      const end = new Date(f.to + 'T00:00:00')
      end.setDate(end.getDate() + 1)
      params.until = end.getTime() / 1000
    }
    if (
      !Number.isFinite(params.since ?? 0) ||
      !Number.isFinite(params.until ?? 0) ||
      (params.since ?? 0) < 0 ||
      (params.until ?? Infinity) <= (params.since ?? 0)
    )
      return 'Choose dates from 1970 onwards, with the end on or after the start.'
  } else if (f.period) params.since = Math.floor(now / 1000) - Number(f.period)
  return params
}

export function elapsed(ms: number) {
  if (ms < 1000) return ms === 0 ? '<1 ms' : ms + ' ms'
  return ms < 60000
    ? Number((ms / 1000).toFixed(2)) + ' s'
    : Math.floor(ms / 60000) + 'm ' + Math.floor((ms % 60000) / 1000) + 's'
}

export function bounds(offset: number, duration: number, total: number) {
  const max = Math.max(total, 1)
  return { start: Math.min(99, (offset * 100) / max), end: Math.min(100, ((offset + duration) * 100) / max) }
}

// A catalogue day has no time zone. Format it as a local calendar date.
export function day(value: string | null | undefined) {
  if (!value) return ''
  const d = new Date(value + 'T12:00')
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { dateStyle: 'medium' })
}

export function duration(minutes: number) {
  if (minutes > 0 && minutes < 1) return '<1m'
  const hours = Math.floor(minutes / 60)
  const rest = Math.floor(minutes % 60)
  return hours ? hours + 'h' + (rest ? ' ' + rest + 'm' : '') : rest + 'm'
}

export function count(n: number, noun: string) {
  return n.toLocaleString() + ' ' + noun + (n === 1 ? '' : 's')
}

export function resolution(value: string | null | undefined) {
  if (value === 'sd' || value === '4k') return value.toUpperCase()
  if (value === 'unknown') return 'Unknown resolution'
  return value ?? ''
}

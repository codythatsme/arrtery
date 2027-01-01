// URL parses and normalises IP literals before these checks.
function local(host: string) {
  if (host.startsWith('[')) return /^\[(?:f[cd][\da-f]{2}|fe[89ab][\da-f]):/.test(host)
  if (!host.includes('.') || host.endsWith('.local')) return true
  const [a, b] = host.split('.').map(Number)
  return (
    /^\d+\.\d+\.\d+\.\d+$/.test(host) &&
    (a === 10 ||
      (a === 172 && b! >= 16 && b! <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b! >= 64 && b! <= 127))
  )
}

// Only consider an explicit public address or the page the owner actually opened.
// A remembered Host header can be stale and cannot tell us the proxy path.
export function clientBase(address: string | null, page: string) {
  const raw = address ?? page
  if (!URL.canParse(raw) || raw.includes('\\')) return null
  const u = new URL(raw)
  const host = u.hostname.replace(/\.$/, '')
  if (!host || u.username || u.password || u.port === '0') return null
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.startsWith('127.') ||
    host === '0.0.0.0' ||
    host === '[::]' ||
    host === '[::1]' ||
    host.startsWith('[::ffff:')
  )
    return null
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local(host))) return null
  const path = address ? u.pathname : u.pathname.replace(/\/settings\/keys\/?$/, '')
  const base = u.origin + path.replace(/\/+$/, '')
  return base.length <= 1024 ? base : null
}

export function pairingPayload(url: string, code: string) {
  return JSON.stringify({ type: 'arrtery.connect', url, code })
}

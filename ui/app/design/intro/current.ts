import { clamp, disc, ease, fraction, halo, mix, out, random, tau, type Frame } from './scene'

// The same paths carry a wavefront, bright packets and the destinations.
// Rotate the whole flow for portrait so the long runs still have room.
const stops = [
  ['#ff962e', 'M-8 -12H0L8 0 0 12H-8L0 0Z'],
  ['#fc276c', 'M-13 -6Q-13 -9 -10 -9H0Q3 -9 3 -6V6Q3 9 0 9H-10Q-13 9 -13 6ZM5 -4 12 -8V8L5 4Z'],
  ['#ae62ff', 'M0 -13Q-2 -14 -12 9Q-14 13 0 13Q14 13 12 9Q2 -14 0 -13ZM0 -6 6 8H-6ZM0 -1 3 6H-3Z'],
  ['#53dfff', 'M-12 -7Q-12 -10 -9 -10H-4L-1 -7H9Q12 -7 12 -4V6Q12 9 9 9H-9Q-12 9 -12 6ZM-10 -3H10V-2H-10Z'],
  ['#ff4662', 'M-2 -12H2V1H8L0 9 -8 1H-2ZM-11 10H11V13H-11Z'],
  [
    '#ffba66',
    'M-12 -3A9 9 0 1 1 5 2L12 9Q14 13 9 12L2 5A9 9 0 0 1 -12 -3M-9 -3A6 6 0 1 0 3 -3A6 6 0 1 0 -9 -3Z',
  ],
].map(([color, d]) => ({ color: color!, icon: new Path2D(d!) }))

const rng = random(8293)
const filaments = Array.from({ length: 21 }, () => [rng() * 2 - 1, rng(), rng() * tau] as const)

export function current({ c, w, h, time: t, x, y, detail }: Frame, posters: HTMLImageElement) {
  const vertical = h > w
  const length = Math.max(w, h)
  const short = Math.min(w, h)
  const steps = Math.ceil(69 * detail)
  const strands = filaments.slice(0, Math.ceil(filaments.length * detail))
  const spin = ease(4.03, 5.87, t)
  const advance = ease(1.42, 2.73, t)
  const alpha = 1 - ease(4.38, 5.5, t)
  const px = length * (vertical ? y : x) * 0.019,
    py = short * (vertical ? x : y) * 0.026
  const unit = Math.min(1.8, Math.max(0.6, short / 810))
  c.save()
  c.translate(w / 2, h / 2)
  if (vertical) c.rotate(Math.PI / 2)
  c.rotate(spin * 0.54)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.scale(1 + spin ** 2 * 0.67, 1 + spin ** 2 * 0.67)
  for (const [index, stop] of stops.entries()) {
    const side = index < 3 ? -1 : 1
    const lane = (index % 3) - 1
    // Search → download → library. The players answer on the next beat.
    const start = [2.07, 1.92, 2.145, 1.74, 1.568, 1.396][index]!
    const front = out(start, start + 1.8, t)
    if (front <= 0) continue
    const drift = Math.sin(t * 1.2 + index) * 0.021
    const dx = side * length * (0.215 + 0.095 * (1 - Math.abs(lane)) + drift) + px
    const dy = short * (lane * 0.318 + Math.sin(t * 1.33 + index * 0.6) * 0.04) + py
    const bend = side * short * (0.072 + 0.023 * Math.cos(index * 1.5 + t * 1.45))
    function at(p: number, offset = 0, phase = 0) {
      const a = p * Math.PI
      const wave = Math.sin(a) * Math.cos(a * 1.26 + t * 1.3 + lane) * bend
      const flutter =
        offset * short * (0.028 + 0.05 * Math.sin(a + phase) ** 2) * Math.sin(a * 1.55 + phase * 0.25)
      const cx =
        p * dx +
        side * short * (0.033 * Math.sin(a * 1.34 + lane) * Math.sin(a)) -
        wave * lane * 0.41 +
        flutter * 0.27
      const cy = p * dy + wave + flutter + Math.sin(a) * short * 0.055 * lane
      return [cx, cy] as const
    }
    function line(stopAt: number, offset = 0, phase = 0) {
      const path = new Path2D()
      for (let k = 0; k <= steps; k++) {
        const p = (k * stopAt) / steps
        const [xx, yy] = at(p, offset, phase)
        path.lineTo(xx, yy)
      }
      return path
    }

    c.globalCompositeOperation = 'lighter'
    const path = line(2.85 * front)
    c.globalAlpha = alpha
    for (const [size, opacity] of [
      [58, '06'],
      [28, '08'],
      [14, '0c'],
      [7, '15'],
      [2, '74'],
    ] as const) {
      c.lineWidth = size * unit
      c.strokeStyle = stop.color + opacity
      c.stroke(path)
    }
    c.lineWidth = (0.85 * unit) / detail
    for (const [delta, b, phase] of strands) {
      const distance = Math.min(3, front * (1.42 + b * 1.9))
      c.strokeStyle = stop.color + (b < 0.2 ? '30' : b < 0.6 ? '5f' : '9a')
      c.stroke(line(distance, delta, phase))
      const p = (t * 0.72 + 0.5 * b + phase) % 2.2
      if (p >= distance) continue
      const [sx, sy] = at(p, delta, phase)
      const [ex, ey] = at(p + 0.017, delta, phase)
      c.beginPath()
      c.moveTo(sx, sy)
      c.lineTo(ex, ey)
      c.lineWidth = unit * (0.68 + b * 2)
      c.strokeStyle = b < 0.45 ? '#ffe9dcc0' : stop.color
      c.stroke()
      c.lineWidth = (0.85 * unit) / detail
    }
    const arrival = start + 0.31
    const lit = out(arrival, arrival + 0.534, t)
    const answer = 3.022 + (start - 1.396) * 0.592
    // Each newly stocked title sends a pulse home on its own filament.
    const send = fraction(start, arrival, t)
    const receive = fraction(answer, answer + 0.643, t)
    if (send < 1 || (receive > 0 && receive < 1)) {
      const progress = send < 1 ? send : 1 - receive ** 1.65
      const [ax, ay] = at(progress)
      const [bx, by] = at(Math.max(0, progress - (send < 1 ? 0.12 : -0.118)))
      c.globalAlpha = alpha
      halo(c, ax, ay, short * 0.123, stop.color + 'cc')
      halo(c, ax, ay, short * 0.039, stop.color)
      c.strokeStyle = stop.color + 'a8'
      c.lineCap = 'round'
      c.lineWidth = 3.9 * unit
      c.beginPath()
      c.moveTo(ax, ay)
      c.lineTo(bx, by)
      c.stroke()
      disc(c, ax, ay, short * 0.0055, '#ffeacc')
    }
    if (lit === 0) continue
    const flash = (1 - lit) * lit * 4
    const r = short * (vertical ? 0.063 : 0.049) * lit
    c.save()
    c.translate(dx, dy)
    if (vertical) c.rotate(-Math.PI / 2)
    c.rotate(-spin * 0.54)
    const flip = ease(answer, answer + 0.449, t)
    c.save()
    c.scale(1 - flip, 1 - flip)
    halo(c, 0, 0, r * (4 + flash), stop.color + '82')
    halo(c, 0, 0, r * 1.8, stop.color + 'c1')
    c.globalCompositeOperation = 'source-over'
    c.scale(r / 21, r / 21)
    disc(c, 0, 0, 21.5, stop.color)
    const dark = c.createLinearGradient(-14, -21, 14, 21)
    dark.addColorStop(0, '#4d4055')
    dark.addColorStop(0.33, '#100b1a')
    dark.addColorStop(0.69, '#070710')
    dark.addColorStop(1, stop.color + '9c')
    disc(c, 0, 0, 20.5, dark)
    c.fillStyle = stop.color
    c.fill(stop.icon, 'evenodd')
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = alpha * clamp(0.13 + flash)
    halo(c, 0, 0, 53, stop.color)
    c.restore()
    if (flip > 0) {
      const fly = ease(4.28 + 0.025 * index, 5.63, t)
      const size = short * (vertical ? 0.235 : 0.248) * flip * (1 + fly)
      c.rotate(Math.sin(index * 5.17 + t * 0.46) * (0.1 + fly * 0.46))
      c.translate(side * length * 0.35 * fly, lane * short * 0.19 * fly)
      c.scale(Math.max(0.015, flip), 1)
      c.globalAlpha = (1 - fly ** 3) * alpha
      poster(c, posters, [6, 5, 4, 1, 3, 7][index]!, size, stop.color)
    }
    c.restore()
  }
  c.globalAlpha = alpha * advance
  halo(c, 0, 0, short * 0.32, '#f419425f')
  c.restore()
}

export function poster(
  c: CanvasRenderingContext2D,
  art: HTMLImageElement,
  id: number,
  size: number,
  tint: string,
) {
  const cw = (size * 2) / 3
  const pw = art.width / 4,
    ph = art.height / 2
  c.save()
  c.globalCompositeOperation = 'lighter'
  halo(c, 0, 0, size * 0.94, tint + '75')
  c.globalCompositeOperation = 'source-over'
  c.beginPath()
  c.roundRect(-cw / 2, -size / 2, cw, size, size * 0.035)
  c.strokeStyle = '#fff7f0c5'
  c.lineWidth = 1.38
  c.stroke()
  c.clip()
  c.drawImage(
    art,
    (id % 4) * pw + 1,
    Math.floor(id / 4) * ph + 1,
    pw - 2,
    ph - 2,
    -cw / 2,
    -size / 2,
    cw,
    size,
  )
  const coat = c.createLinearGradient(-cw, -size / 2, cw, size)
  coat.addColorStop(0, '#fffaff65')
  coat.addColorStop(0.48, '#fcdeed00')
  coat.addColorStop(1, '#14071c62')
  c.fillStyle = coat
  c.fillRect(-cw / 2, -size / 2, cw, size)
  c.restore()
}

const stars = Array.from({ length: 690 }, () => [rng(), rng(), rng(), rng()] as const)
export function atmosphere({ c, w, h, time, idle, x, y }: Frame) {
  const t = Math.max(0, time)
  const open = ease(1.05, 2, t)
  const close = ease(5.26, 6.23, t)
  const lit = open * (1 - close)
  const rush = ease(3, 6.3, t)
  const s = Math.min(w, h)
  const L = Math.hypot(w, h)
  c.fillStyle = '#030407'
  c.fillRect(0, 0, w, h)
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.translate(w * 0.5 + x * s * 0.016, h * 0.47 + y * s * 0.016)
  c.globalAlpha = 1 - close
  halo(c, 0, -s * 0.05, s * 0.54, '#6489a019')
  halo(c, 0, 0, s * 0.35, '#a4c4ff0e')
  if (t > 0) {
    c.globalAlpha = lit
    halo(c, -0.25 * w, 0, L * 0.53, '#d400325f')
    halo(c, 0.31 * w, -h * 0.04, L * 0.46, '#151ddb60')
    halo(c, 0, s * 0.28, s * 0.69, '#e0002431')
  }
  if (close === 1) {
    c.restore()
    return
  }
  // Glints and dust move in depth. The perspective speeds up as the lens opens.
  const clock = idle * 0.012 + t * 0.009 + open * 0.07 * t + 1.7 * rush
  c.globalAlpha = 1 - close
  for (const [seed, angle, b, dist] of stars) {
    const z = (seed + clock) % 1
    const radius = (L * 0.076 * (0.34 + dist)) / (1.058 - z)
    const a = angle * tau + t * 0.046 + idle * 0.011 + 1.4 * rush
    const xx = Math.cos(a) * radius + x * (z - 0.3) * 39,
      yy = Math.sin(a) * radius + y * (z - 0.3) * 39
    if (Math.abs(xx) > w * 0.62 || Math.abs(yy) > h * 0.69) continue
    c.globalAlpha =
      (0.24 + 0.56 * lit) *
      b *
      (1 - close) *
      (0.58 + 0.42 * Math.sin(seed * 42 + t * 3 + idle)) *
      (1 - z ** 14)
    const r = 0.21 + Math.max(0.8, s * 0.0011) * z ** 3 * (b > 0.95 ? 4 : 1.6)
    if (lit > 0.1) {
      c.strokeStyle = b > 0.62 ? '#ffb088' : b > 0.34 ? '#ff679f' : '#99ecff'
      c.lineWidth = r
      c.beginPath()
      c.moveTo(xx, yy)
      c.lineTo(xx * (1 + lit * 0.065 * z), yy * (1 + lit * 0.065 * z))
      c.stroke()
    } else disc(c, xx, yy, r, '#c2daff')
  }
  c.globalAlpha = 1 - ease(1.27, 2, t)
  if (t < 2) {
    const base = Math.min(w * 0.75, h * 0.46)
    const color = t <= 0 ? '#b3cffc' : '#ff2247'
    c.save()
    c.translate(0, base * 0.536)
    halo(c, 0, 0, base * 0.41, color + '43', 0.082)
    halo(c, 0, 0, base * 0.27, color + '25', 0.042)
    for (let j = 0; j < 12; j++) {
      const f = (j / 12 + idle * 0.073 + t * 0.162) % 1
      c.globalAlpha = (1 - ease(1.27, 2, t)) * (1 - f) ** 3 * 0.26
      c.lineWidth = 0.82
      c.strokeStyle = color
      c.beginPath()
      c.ellipse(0, 0, base * (0.19 + f * 0.94), base * (0.017 + f * 0.113), 0, 0, tau)
      c.stroke()
    }
    c.restore()
  }
  c.restore()
}

export function burst(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const phase = fraction(0, 1, t)
  if (phase === 0 || phase === 1) return
  const r = Math.hypot(w, h) * mix(0.035, 0.84, 1 - (1 - phase) ** 2)
  c.save()
  c.translate(w / 2, h / 2)
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = (1 - phase) ** 1.45
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, r)
  gradient.addColorStop(0, '#ff073800')
  gradient.addColorStop(0.69, '#ff0f3520')
  gradient.addColorStop(0.9, '#ea136547')
  gradient.addColorStop(0.957, '#ff996d7a')
  gradient.addColorStop(0.962, '#ff87913e')
  gradient.addColorStop(0.99, '#ee107500')
  disc(c, 0, 0, r, gradient)
  c.restore()
}

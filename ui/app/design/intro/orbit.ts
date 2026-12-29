import { disc, ease, fraction, mix, out, random, tau, type Frame } from './scene'
import {
  dish,
  ink,
  navy,
  paper,
  red,
  ring,
  satellite,
  star,
  teal,
  words,
  yellow,
  type Ink,
  type Paper,
} from './print'

const rng = random(491)
const points = Array.from({ length: 156 }, () => [rng(), rng(), rng()] as const)
const mountains = Array.from({ length: 25 }, () => [rng(), rng()] as const)

function hills(c: Ink, w: number, h: number, t: number, stock: Paper) {
  const span = w * 0.078
  const offset = (t * 0.02 * w) % span
  c.save()
  c.translate(-offset, h * 0.765)
  c.fillStyle = navy
  c.fillRect(0, 0, w * 1.15, h * 0.35)
  for (let i = 0; i < 25; i++) {
    const [a, b] = mountains[i]!
    const x = i * span * 0.8
    const peak = h * (0.04 + a * 0.098)
    const path = new Path2D()
    path.moveTo(x - span * (1 + b), 0)
    path.lineTo(x - span * 0.28, -peak * 0.68)
    path.lineTo(x, -peak)
    path.lineTo(x + span, -peak * 0.16)
    path.lineTo(x + span * (1 + b), 0)
    path.closePath()
    ink(c, path, navy)
    const snow = new Path2D()
    snow.moveTo(x - span * (1 + b), 0)
    snow.lineTo(x, -peak)
    snow.lineTo(x + span * 0.29, -peak * 0.75)
    snow.lineTo(x, -peak * 0.84)
    snow.lineTo(x - span * 0.27, -peak * 0.46)
    snow.lineTo(x - span * 0.26, -peak * 0.58)
    ink(c, snow, paper)
    c.save()
    c.clip(path)
    c.globalAlpha = 0.65
    c.fillStyle = stock.dots
    c.fillRect(x, -peak, span, peak)
    c.restore()
  }
  c.fillStyle = red
  c.fillRect(0, 0.012 * h, 1.16 * w, h)
  for (let i = 0; i < 84; i++) {
    const [x, y, v] = points[i]!
    const f = y ** 2
    c.fillStyle = i % 2 === 0 ? paper : navy
    c.fillRect((x * 1.29 - 0.1) * w, (0.014 + f * 0.23) * h, w * (0.025 + 0.21 * v), h * (0.002 + 0.009 * f))
  }
  c.restore()
}

// One drawing, seen first through the moving film gate and then at the
// scale of the room. The radio dish here is the one printed on the ticket.
function orbit(c: Ink, stock: Paper, w: number, h: number, t: number) {
  const s = Math.min(w, h)
  const wide = ease(0.66, 1.33, w / h)
  const track = ease(5.27, 8.56, t)
  const land = out(8.57, 9.14, t)
  const fly = fraction(5.34, 8.84, t)
  const horizon = h * 0.765
  const sun = s * (0.325 + track * 0.116 + land * 0.2)
  const cx = w * mix(0.57, 0.658, wide) - track * w * 0.084
  const cy = h * (0.532 - 0.08 * track)
  c.save()
  c.fillStyle = navy
  c.fillRect(0, 0, w, h)
  for (const [x, y, r] of points) {
    const px = ((x + 1.1 - 0.011 * t) % 1) * w,
      py = y * h * 0.763
    const size = (0.55 + 0.35 * Math.sin(t * 4 + r * 42)) * s * 0.012
    if (r < 0.2) star(c, px, py, size, paper)
    else disc(c, px, py, Math.max(0.55, r * s * 0.0028), r > 0.74 ? yellow : paper)
  }
  disc(c, cx + 4, cy + 2, sun, yellow)
  disc(c, cx, cy, sun, red)
  ring(c, cx, cy, sun * 1.05, s * 0.0021, paper)
  c.save()
  c.beginPath()
  c.arc(cx, cy, sun, 0, tau)
  c.clip()
  c.globalAlpha = 0.49
  c.fillStyle = stock.dots
  c.fillRect(cx - sun, cy, sun * 2, sun)
  c.globalAlpha = 1
  for (let i = 0; i < 26; i++) {
    c.fillStyle = i % 3 ? yellow : paper
    c.fillRect(cx - sun, cy + sun * (0.13 + i * 0.037), sun * 2, sun * (0.007 + i * 0.00072))
  }
  c.restore()
  c.save()
  c.translate(cx, cy)
  c.rotate(-0.46)
  for (let i = 0; i < 3; i++) {
    c.beginPath()
    c.ellipse(0, 0, sun * (1.65 + i * 0.2), sun * (0.28 + 0.08 * i), 0, 0, tau)
    c.lineWidth = Math.max(1, s * 0.002)
    c.strokeStyle = paper
    c.stroke()
  }
  c.restore()
  disc(c, w * 0.866, h * 0.101, s * 0.055, teal)
  ring(c, w * 0.866, h * 0.101, s * 0.065, s * 0.002, paper)
  hills(c, w, h, t, stock)
  c.save()
  const base = s * mix(0.68, 0.535, wide) * (1 + 0.24 * track - 0.43 * land)
  const location = w * mix(0.439, 0.316, wide) - track * 0.035 * w - land * w * mix(0.143, 0.118, wide)
  const aiming = 0.82 - track * 1.26 + 0.79 * land
  c.translate(location, horizon + 0.055 * h + land * h * 0.063)
  c.fillStyle = navy
  c.fillRect(-base * 0.34, -base * 0.017, base * 0.68, base * 0.055)
  c.fillStyle = paper
  c.fillRect(-base * 0.33, -base * 0.012, base * 0.65, base * 0.008)
  for (let i = 0; i < 4; i++) {
    const p = (t * 1.59 + i * 0.25) % 1
    c.save()
    c.translate(0, -base * 0.36)
    c.rotate(aiming)
    c.translate(0, -base * 0.73)
    c.strokeStyle = paper
    c.lineWidth = base * 0.008 * (1 - p)
    c.beginPath()
    c.arc(0, 0, base * (0.1 + p * 0.34), -2.37, -0.77)
    c.stroke()
    c.restore()
  }
  dish(c, 0, 0, base, aiming, paper, navy, true)
  c.restore()
  const sx = mix(w * 1.19, -w * 0.21, fly)
  const sy = h * (0.392 - 0.198 * Math.sin(fly * Math.PI))
  if (fly > 0) {
    satellite(c, sx, sy, s * (0.066 + 0.26 * fly), -2.63 + fly * 0.84)
    star(c, sx + s * 0.053, sy - s * 0.056, s * (0.027 + 0.022 * Math.sin(t * 8)), yellow)
  }
  if (land > 0) {
    const hit = 1 + Math.sin(fraction(8.66, 9.09, t) * Math.PI) * 0.078
    const mark = Math.min(w * 0.72, h * 0.93)
    c.translate(w * (0.5 + wide * 0.082), h * (0.432 - 0.027 * wide))
    c.rotate(-0.09)
    c.scale(land * hit, land * hit)
    star(c, 0, 0, mark * 0.401, yellow, 24, 0.85)
    c.scale(1, 0.96)
    for (const dir of [-1, 1])
      words(
        c,
        'arrtery',
        dir * mark * 0.008,
        mark * (-0.059 + dir * 0.006),
        mark,
        mark * 0.24,
        navy,
        890,
        -0.081,
      )
    for (let i = 8; i >= 0; i--) {
      words(
        c,
        'arrtery',
        mark * i * 0.0019,
        mark * (0.0025 * i - 0.059),
        mark,
        mark * 0.24,
        i ? navy : paper,
        890,
        -0.081,
      )
    }
    c.fillStyle = navy
    c.fillRect(-mark * 0.339, mark * 0.126, mark * 0.678, mark * 0.086)
    words(c, 'MOVIE NIGHT AT HOME', 0, mark * 0.17, mark * 0.604, mark * 0.046, paper, 800, 0.045)
    for (const d of [-1, 1]) star(c, d * mark * 0.427, mark * 0.118, mark * 0.051, paper)
  }
  c.restore()
}

export function projection({ c, w, h, time: t }: Frame, stock: Paper) {
  const appear = out(4.1, 5.15, t)
  const fill = ease(5.02, 5.97, t)
  if (fill === 1) {
    orbit(c, stock, w, h, t)
    return
  }
  const large = Math.max(w, h)
  const fw = mix(Math.min(w * 0.54, h * 0.78), w, fill)
  const fh = mix(fw * 0.645, h, fill)
  const pitch = fh * 1.06
  const rolling = 0.92 * (1 - ease(4.28, 5.12, t)) ** 2
  const margin = fw * 0.115
  c.save()
  c.translate(w * 0.5 + large * (1 - appear), h * 0.5 + Math.sin(t * 24) * 3 * (1 - fill))
  c.rotate((-0.165 + (1 - appear) * 0.44) * (1 - fill))
  c.fillStyle = navy
  c.fillRect(-fw * 0.5 - margin, -large, fw + margin * 2, large * 2)
  const radius = Math.ceil((h * 0.5 + fw * 0.21) / pitch + 0.5)
  for (let i = -radius; i <= radius; i++) {
    const offset = i + ((rolling * 6) % 1)
    const top = offset * pitch - fh * 0.5
    for (let j = 0; j < 5; j++) {
      c.fillStyle = paper
      for (const d of [-1, 1]) {
        c.fillRect(
          d * (fw + margin) * 0.5 - margin * 0.255,
          top + (j * pitch) / 5 + pitch * 0.035,
          margin * 0.51,
          pitch * 0.086,
        )
      }
    }
    c.save()
    c.translate(-fw * 0.5, top)
    c.beginPath()
    c.roundRect(0, 0, fw, fh, fw * 0.04 * (1 - fill))
    c.clip()
    orbit(c, stock, fw, fh, t + offset * 0.51)
    c.restore()
  }
  c.restore()
}

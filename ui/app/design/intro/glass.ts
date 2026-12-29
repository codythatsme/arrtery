import { clamp, disc, drop, ease, halo, mix, play, random, tau, type Frame } from './scene'

const dice = random(88)
const bubbles = Array.from({ length: 82 }, () => ({
  x: dice() * 45 + 9.5,
  y: dice(),
  phase: dice() * tau,
  size: 0.06 + dice() ** 3 * 0.51,
}))

function liquid(c: CanvasRenderingContext2D, t: number, ruby: HTMLImageElement) {
  // The front and back edges have different phase and height. The overshoot at
  // the sides gives the meniscus a little kick as it passes the play aperture.
  const wave = (x: number, side: number) => {
    const level = 67 - ease(-0.15, 1.68, t) * 72
    const shift = x - 32
    return (
      level +
      side +
      Math.sin(shift * 0.13 + t * 9 + side * 0.32) * 1.86 +
      Math.cos(shift * 0.29 - t * 10.7) * 0.84 -
      (shift / 24) ** 4 * 3.4 +
      (2.4 * Math.sin(t * 10 - 0.85) * shift) / 24
    )
  }
  function pool(side: number) {
    const p = new Path2D()
    p.moveTo(6, 65)
    for (let x = 6; x <= 58; x += 0.5) p.lineTo(x, wave(x, side))
    p.lineTo(58, 65)
    p.closePath()
    return p
  }
  if (t > 1.66) {
    c.drawImage(ruby, 0, 0, 64, 64)
    return
  }
  c.save()
  c.clip(drop)
  const surface = pool(0)
  const back = pool(-1.7)
  c.fillStyle = '#ac052d'
  c.fill(back)
  c.lineWidth = 0.16
  c.strokeStyle = '#ff94aa'
  c.stroke(back)
  c.save()
  c.clip(surface)
  c.drawImage(ruby, 0, 0, 64, 64)
  for (const b of bubbles) {
    const travel = (b.y + t * (0.43 + b.size * 0.51)) % 1
    const y = 62 - travel * 59
    const x = b.x + Math.cos(b.phase + travel * 12) * 1.12
    const r = b.size * clamp((y - wave(x, 0)) * 0.6)
    disc(c, x, y, r, '#65001d96')
    disc(c, x - r * 0.25, y - r * 0.32, r * 0.41, '#ffd7dfbb')
  }
  c.restore()
  c.strokeStyle = '#ff3e5a'
  c.lineWidth = 1.45
  c.stroke(surface)
  c.strokeStyle = '#fff2dc'
  c.lineWidth = 0.22
  c.stroke(surface)
  for (const b of bubbles.slice(0, 19)) {
    const y = wave(b.x, 0) - Math.max(0, Math.sin(b.phase + t * 6)) * 5.2
    disc(c, b.x, y, b.size, '#ed103cff')
    disc(c, b.x - b.size * 0.2, y - b.size * 0.4, b.size * 0.35, '#ffb8ca')
  }
  c.restore()
}

export function glass({ c, w, h, time, idle, x, y }: Frame, empty: HTMLImageElement, ruby: HTMLImageElement) {
  const t = Math.max(0, time)
  const retreat = ease(1.51, 2.66, t)
  const beat = (peak: number, d = 0.08) => Math.exp(-(((t - peak) / d) ** 2))
  const kick = beat(0.13) * -0.055 + beat(0.32, 0.14) * 0.035 + beat(0.84) * 0.048 + beat(1.58) * 0.09
  const dissolve = ease(3.87, 4.35, t)
  const size =
    mix(Math.min(w * 0.75, h * 0.46), Math.min(w * 0.325, h * 0.249), retreat) *
    (1 + kick + 0.014 * Math.sin(idle * 1.77)) *
    (1 - dissolve * 0.93)
  const energy = ease(0, 1.33, t)
  const float = Math.sin(idle * 1.45) * 0.015 * (1 - retreat)
  c.save()
  c.translate(w / 2 + x * size * 0.038, h / 2 + size * (float - 0.039 + y * 0.025))
  c.scale(size / 64, size / 64)
  c.translate(-32, -32)
  c.globalAlpha = 1 - dissolve
  c.globalCompositeOperation = 'lighter'
  halo(c, 32, 40, 44, '#91bcfa16')
  if (t > 0) {
    c.globalAlpha = energy * (1 - dissolve)
    halo(c, 32, 39, 48, '#e9003359')
    halo(c, 32, 37, 36, '#ff0a1e59')
  }
  c.globalAlpha = 1 - dissolve
  c.globalCompositeOperation = 'source-over'
  if (t < 1.66) c.drawImage(empty, 0, 0, 64, 64)
  if (t > 0) liquid(c, t, ruby)
  c.save()
  c.clip(drop)
  const gloss = c.createLinearGradient(0, 0, 57, 13)
  const center = 0.42 + x * 0.12 + Math.sin(idle * 1.24 + t * 3) * 0.3
  gloss.addColorStop(0, '#e6f4ff00')
  gloss.addColorStop(center, '#e6f4ff12')
  gloss.addColorStop(center + 0.058, '#e6f4ff00')
  c.fillStyle = gloss
  c.fillRect(0, 0, 64, 64)
  c.restore()
  // A beveled luminous inset, aligned with the negative space in the mark.
  c.translate(32, 38)
  const press = 0.85 + kick * 0.8
  c.scale(press, press)
  c.translate(-32, -38)
  c.lineWidth = 1.35
  c.strokeStyle = '#09050b70'
  c.stroke(play)
  c.lineWidth = 0.56
  c.strokeStyle = '#ffffff'
  c.stroke(play)
  const shade = c.createLinearGradient(25, 26, 34, 48)
  shade.addColorStop(0, '#ffffff')
  shade.addColorStop(0.52, '#e4e7f2')
  shade.addColorStop(1, energy > 0.5 ? '#fff6f0' : '#aab3c6')
  c.fillStyle = shade
  c.fill(play)
  c.globalCompositeOperation = 'lighter'
  halo(c, 30, 37, 19, '#fff4ef32')
  c.restore()
}

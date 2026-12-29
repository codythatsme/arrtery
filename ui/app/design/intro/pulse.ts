import emptyUrl from './media/still.webp'
import filledUrl from './media/filled.webp'
import postersUrl from './media/posters.webp'
import { atmosphere, burst, current, poster } from './current'
import { glass } from './glass'
import {
  disc,
  ease,
  fraction,
  halo,
  lettering,
  mix,
  out,
  picture,
  play,
  tau,
  type Frame,
  type Scene,
} from './scene'

export { default as sound } from './media/pulse.mp3'
export const duration = 9.6

// Pull through the lit fibres into a single title. The other films fly
// past the camera and the heartbeat draws the one in front down to a point.
function feature({ c, w, h, time: t, detail }: Frame, posters: HTMLImageElement) {
  const open = out(4.08, 4.689, t)
  const spiral = ease(4.23, 5.9, t)
  const collapse = ease(5.838, 6.223, t)
  const energy = ease(4.03, 5.1, t) * (1 - collapse)
  const span = Math.hypot(w, h)
  const size = Math.min(h * 0.522, w * 0.616) * (open + 0.12 * spiral) * (1 - collapse)
  const s = Math.min(w, h)
  c.save()
  c.translate(w / 2, h / 2)
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = energy
  halo(c, 0, 0, s * 0.76, '#ed154064')
  const colors = ['#fd8538', '#f03b40', '#fd195f', '#8d50ea', '#337ffe', '#6cf9f4', '#d62888']
  for (let i = 0; i < 112; i++) {
    if (detail < 1 && i % 3 === 1) continue
    const a = (i / 112) * tau + spiral * 2
    const radius = span * (0.55 + 0.105 * Math.sin(i * 0.53)) * (1 - collapse * 0.9)
    const width = 1.06 + 0.1 * Math.sin(i * 19) + spiral * 0.5
    c.save()
    c.rotate(a)
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(0, radius * 0.58, radius * 0.37, radius * -0.47, radius * width, radius * 0.22)
    const color = colors[Math.floor(i / 16)]!
    c.strokeStyle = color + (i % 5 === 0 ? 'a7' : '66')
    c.lineWidth = (i % 7 === 0 ? 1.9 : 0.67) / detail
    c.stroke()
    if (i % 4 === 0) {
      c.strokeStyle = color + '17'
      c.lineWidth = s * 0.016
      c.stroke()
    }
    c.restore()
  }
  c.globalAlpha = 1 - collapse
  c.globalCompositeOperation = 'source-over'
  if (size > 1) {
    c.scale(open, 1)
    c.rotate((1 - open) * -0.4)
    poster(c, posters, 0, size, '#ff5c51')
    const ready = ease(4.416, 4.716, t) * (1 - ease(5.759, 6.02, t))
    if (ready > 0) {
      const n = Math.max(14, s * 0.024)
      c.translate(0, size / 2 + n * (2.2 + 0.4 * (1 - ready)))
      c.scale(ready, ready)
      c.beginPath()
      c.roundRect(-n * 5.35, -n * 1.12, n * 10.7, n * 2.24, n * 1.12)
      c.fillStyle = '#fff'
      c.fill()
      disc(c, -n * 4, 0, n * 0.66, '#c7093f')
      c.beginPath()
      c.moveTo(-n * 4.32, 0)
      c.lineTo(-n * 4.07, n * 0.24)
      c.lineTo(-n * 3.69, -n * 0.23)
      c.strokeStyle = '#fff'
      c.lineWidth = n * 0.115
      c.lineCap = 'round'
      c.stroke()
      lettering(c, 'Ready to watch', n * 0.63, 0, n, '#1a101a', 610, -0.034)
    }
  }
  c.restore()
}

// The converging posters leave one point of light. It becomes the aperture
// in the closing title on the downbeat.
function reveal({ c, w, h, time: t, detail }: Frame, ruby: HTMLImageElement) {
  const show = out(6.83, 7.63, t)
  const world = Math.hypot(w, h)
  const aperture = 1 - ease(5.29, 6.18, t)
  const close = fraction(6.29, 6.93, t)
  const glow = 1 - ease(7.07, 8.63, t)
  const size = Math.min(w * 0.219, h * 0.205)
  const scale = w > h ? 1 : 0.93
  c.save()
  c.translate(w / 2, h / 2)
  c.globalCompositeOperation = 'lighter'
  const energy = ease(5.956, 6.149, t) * (1 - ease(7.12, 7.68, t))
  const white = close ** 7
  c.globalAlpha = energy
  if (energy > 0) {
    const r = size * (0.032 + aperture * 0.28)
    halo(c, 0, 0, r * (4 + white * 55), '#ff053acc')
    halo(c, 0, 0, r * (9 + white * 70), '#ff4b6a8a', 0.09)
    halo(c, 0, 0, r * 2, '#ffd2bfa9')
    disc(c, 0, 0, r * 0.63, '#fff9f6')
  }
  if (t > 6.82) {
    const speed = out(6.83, 8.57, t)
    c.globalAlpha = show
    const r = world * (0.035 + speed * 0.68)
    for (let j = 0; j < 7; j++) {
      const a = (j * tau) / 7 + t * 0.076
      const tint = ['#ec155a', '#ff2b14', '#ff9d24', '#fd083b', '#5a20e8', '#118bea', '#f629b5'][j]!
      halo(c, Math.cos(a) * r * 0.71, Math.sin(a) * r * 0.71, r * 0.91, tint + (j % 2 ? '89' : '66'))
    }
    c.globalAlpha = show * (0.32 + 0.68 * glow)
    const rings = Math.round(84 * detail)
    for (let j = 0; j < rings; j++) {
      const f = (j + 0.4) / rings
      const angle = (f - 0.5) * 1.23 + t * 0.057
      c.beginPath()
      c.ellipse(0, 0, r * (0.74 - 0.34 * f), r * (0.29 + 0.16 * f), angle, 0, tau)
      c.lineWidth = 0.64 / detail
      c.strokeStyle = j % 3 ? '#f72d6c59' : '#7168f373'
      c.stroke()
    }
    c.globalAlpha = show
    c.globalCompositeOperation = 'source-over'
    c.scale(scale * mix(0.56, 1, show), scale * mix(0.56, 1, show))
    const icon = size * 0.83
    const rise = out(6.84, 7.435, t)
    c.save()
    c.translate(0, -size * 1.046 * rise)
    c.rotate((rise - 1) * 0.42)
    c.drawImage(ruby, -icon / 2, -icon / 2, icon, icon)
    c.scale(icon / 64, icon / 64)
    c.translate(-32, -32)
    c.fillStyle = '#ffffff'
    c.fill(play)
    c.restore()
    c.globalAlpha = ease(7.022, 7.38, t)
    lettering(c, 'arrtery', 0, size * 0.043, size, '#ffffff', 735, -0.078)
    const tagline = ease(7.27, 7.77, t)
    c.globalAlpha = tagline
    lettering(
      c,
      'From watchlist to living room.',
      0,
      size * (0.846 + 0.095 * (1 - tagline)),
      Math.max(15, size * 0.174),
      '#fff5f6',
      470,
      -0.017,
    )
  }
  c.restore()
}

export async function prepare(): Promise<Scene> {
  const [empty, ruby, posters] = await Promise.all([
    picture(emptyUrl),
    picture(filledUrl),
    picture(postersUrl),
  ])
  return {
    draw(f) {
      const { c, w, h, time: t } = f
      atmosphere(f)
      if (t > 1.37 && t <= 5.57) current(f, posters)
      if (t > 1.55) burst(c, w, h, t - 1.55)
      if (t < 4.35) glass(f, empty, ruby)
      if (t > 4.08 && t < 6.224) feature(f, posters)
      if (t > 5.74) reveal(f, ruby)
      if (t > 6.83) burst(c, w, h, (t - 6.83) * 0.84)
    },
  }
}

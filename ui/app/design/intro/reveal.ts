import { disc, ease, fraction, halo, lettering, mix, out, play, tau, type Frame } from './scene'

// A pin of light becomes the play aperture on the downbeat.
export function reveal({ c, w, h, time: t, detail }: Frame, ruby: HTMLImageElement) {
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
  if (t > 6.83) burst(c, w, h, (t - 6.83) * 0.84)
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

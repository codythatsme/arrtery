import emptyUrl from './media/still.webp'
import filledUrl from './media/filled.webp'
import postersUrl from './media/posters.webp'
import { atmosphere, current, poster } from './current'
import { glass } from './glass'
import { burst, reveal } from './reveal'
import { disc, ease, halo, lettering, out, picture, tau, type Frame, type Scene } from './scene'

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
    },
  }
}

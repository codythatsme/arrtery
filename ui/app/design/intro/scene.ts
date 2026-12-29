// Every shot is a function of elapsed seconds. A slow frame or a change in
// aspect ratio must leave the next cue in exactly the same place.
export type Frame = {
  c: CanvasRenderingContext2D
  w: number
  h: number
  time: number
  idle: number
  x: number
  y: number
}
export type Scene = {
  draw: (frame: Frame) => void
  play?: () => void
  pause?: () => void
}
export type Cut = {
  duration: number
  sound: string
  prepare: (signal: AbortSignal) => Promise<Scene>
}

export const tau = 2 * Math.PI
export const clamp = (n: number) => Math.max(0, Math.min(1, n))
export const mix = (a: number, b: number, f: number) => a + f * (b - a)
export const fraction = (a: number, b: number, t: number) => clamp((t - a) / (b - a))
export function ease(a: number, b: number, t: number) {
  const p = fraction(a, b, t)
  return p * p * (3 - 2 * p)
}
export const out = (a: number, b: number, t: number) => 1 - (1 - fraction(a, b, t)) ** 3

// Stable placement for dust, paper fibres and stars, including on replay.
export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export async function picture(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}

export function surface(w: number, h = w) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w)
  canvas.height = Math.ceil(h)
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable')
  return c
}

export function disc(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string | CanvasGradient,
) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = color
  c.fill()
}

export function halo(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  aspect = 1,
) {
  c.save()
  c.translate(x, y)
  c.scale(r, r * aspect)
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  glow.addColorStop(0, color)
  glow.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = glow
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// The two contours in the app icon. Keeping them separate lets the play
// aperture light up independently of the glass.
export const drop = new Path2D(
  'M30 3C30.95 1.25 33.05 1.25 34 3C41.8 17.25 55.25 25.35 55.25 38.75A23.25 23.25 0 0 1 8.75 38.75C8.75 25.35 22.2 17.25 30 3Z',
)
export const play = new Path2D(
  'M24.721 29.191v17.618a2.616 2.616 0 0 0 3.935 2.258l15.086 -8.809a2.616 2.616 0 0 0 0 -4.515l-15.086 -8.809a2.616 2.616 0 0 0 -3.935 2.258Z',
)

export function lettering(
  c: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 700,
  spacing = -0.05,
  face = '"Inter Variable", sans-serif',
) {
  c.fillStyle = color
  c.font = weight + ' ' + size + 'px ' + face
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.letterSpacing = size * spacing + 'px'
  c.fillText(value, x, y)
}

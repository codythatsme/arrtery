import { disc, lettering, random, surface, tau } from './scene'

export type Ink = CanvasRenderingContext2D
export const navy = '#101b35',
  blue = '#2441c1',
  paper = '#fff1cf',
  red = '#fa4535',
  yellow = '#ffc33b',
  teal = '#41c4b3'

export function ink(c: Ink, path: string | Path2D, color: string, width = 0) {
  const p = typeof path === 'string' ? new Path2D(path) : path
  if (width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(p)
  } else {
    c.fillStyle = color
    c.fill(p)
  }
}

export function words(
  c: Ink,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  weight = 920,
  spacing = -0.066,
  face?: string,
) {
  c.save()
  c.translate(x, y)
  c.font = Math.min(weight, 900) + ' 100px ' + (face || '"Inter Variable", sans-serif')
  c.letterSpacing = 100 * spacing + 'px'
  const width = c.measureText(text).width
  c.scale(w / width, h / 75)
  lettering(c, text, 0, 0, 100, color, Math.min(weight, 900), spacing, face)
  c.restore()
}

export function star(
  c: Ink,
  x: number,
  y: number,
  size: number,
  color: string,
  points = 4,
  inner = 0.21,
  angle = 0,
) {
  const path = new Path2D()
  for (let i = 0; i < 2 * points; i++) {
    const a = (i * Math.PI) / points + angle
    const r = size * (i % 2 ? inner : 1)
    path.lineTo(x + r * Math.cos(a), y + r * Math.sin(a))
  }
  path.closePath()
  ink(c, path, color)
}
export function ring(c: Ink, x: number, y: number, r: number, width: number, color: string) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

export function stock() {
  // A small, repeating sheet of flecked paper and a separate halftone plate.
  const noise = surface(490)
  const image = noise.createImageData(490, 490)
  const rng = random(42)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = rng() < 0.5 ? 0 : 255
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value
    image.data[i + 3] = rng() ** 2 * 46 + (rng() > 0.995 ? 61 : 0)
  }
  noise.putImageData(image, 0, 0)
  for (let i = 0; i < 360; i++) {
    const x = rng() * 490,
      y = rng() * 490
    noise.fillStyle = i % 4 ? '#ffefcd27' : '#0315314a'
    noise.fillRect(x, y, 0.5 + rng() * 1.7, 0.6 + rng() ** 3 * 3)
  }
  const dots = surface(10)
  disc(dots, 2.5, 2.5, 1.65, navy)
  disc(dots, 7.5, 7.5, 1.65, navy)
  return {
    dots: dots.createPattern(dots.canvas, 'repeat')!,
    grain: noise.createPattern(noise.canvas, 'repeat')!,
  }
}
export type Paper = ReturnType<typeof stock>

// Along its hinge the receiver can follow the satellite. The open wire
// structure is visible both on the ticket and in the projected film.
export function dish(
  c: Ink,
  x: number,
  y: number,
  size: number,
  angle: number,
  light: string,
  dark: string,
  edge = false,
) {
  c.save()
  c.translate(x, y)
  c.scale(size / 100, size / 100)
  ink(c, 'M-20 0L-8 -35H8L20 0Z', dark)
  ink(c, 'M-13 -3L-6 -32H1L-2 -3Z', light)
  ink(c, 'M4 -29L11 -4H7Z', light)
  ink(c, 'M-27 0H27M-15 -13H15', dark, 4)
  c.translate(0, -36)
  disc(c, 0, 0, 9, dark)
  disc(c, 0, 0, 4, light)
  c.rotate(angle)
  ink(c, 'M-53 -33Q-48 -7 0 1Q48 -7 53 -33Z', dark)
  ink(c, 'M-49 -33Q-44 -11 0 -3Q44 -11 49 -33Z', light)
  for (let i = -4; i <= 4; i++) {
    const path = new Path2D()
    path.moveTo(0, -2)
    path.quadraticCurveTo(i * 8, -10, i * 10.8, -33)
    ink(c, path, dark, 1.2)
  }
  ink(c, 'M-41 -16Q0 0 41 -16M-50 -25Q0 -12 50 -25', dark, 1.5)
  c.beginPath()
  c.ellipse(0, -33, 53, 10, 0, 0, tau)
  c.fillStyle = light
  c.fill()
  c.strokeStyle = dark
  c.lineWidth = 2.8
  c.stroke()
  const poles = 'M-44 -32L0 -64 42 -31M-23 -30L0 -64 22 -30M0 -64V-27'
  const aerial = 'M-3 -73H3V-63H7V-59H-7V-63H-3Z'
  if (edge) {
    ink(c, poles, light, 2.44)
    ink(c, aerial, light, 1.17)
  }
  ink(c, poles, dark, 1.65)
  ink(c, aerial, dark)
  c.restore()
}

export function satellite(c: Ink, x: number, y: number, size: number, angle: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 100, size / 100)
  c.rotate(angle)
  ink(c, 'M-50 21L9 -2M-41 37L8 1M-23 48L11 0M-33 -19L4 1', navy, 5.4)
  ink(c, 'M-50 21L9 -2M-41 37L8 1M-23 48L11 0M-33 -19L4 1', paper, 2.3)
  disc(c, 13, -9, 29, navy)
  disc(c, 13, -9, 26, paper)
  ink(c, 'M-10 1Q26 13 34 -23Q46 -1 26 12Q1 26 -10 1', teal)
  ink(c, 'M-11 0Q14 19 35 -24M-14 -5Q14 14 32 -27', navy, 2)
  disc(c, 5, -20, 5, red)
  disc(c, 14, -25, 2.6, red)
  c.restore()
}

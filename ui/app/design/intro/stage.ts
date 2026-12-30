import posters from './media/posters.webp'

export type Album = { url: string; columns: number; rows: number; count: number }
export const album: Album = { url: posters, columns: 8, rows: 4, count: 31 }
export const gridSize = 160
// Scene uniforms occupy four 16-byte rows on both backends.
export const frameBytes = 64
export type Textures = { posters: HTMLImageElement; marks: HTMLCanvasElement }
export type Renderer = {
  draw: (scene: Float32Array, steps: number) => void
  melt: (lettering: HTMLCanvasElement) => (scene: Float32Array) => void
  dispose: () => void
  software: boolean
}

// Print the two HTML elements once so the same flow can pull their
// lettering, the glass drop and the lights in the last frame together.
export function lettering(screen: HTMLCanvasElement, title: HTMLElement, button: HTMLButtonElement) {
  const print = document.createElement('canvas')
  print.width = screen.width
  print.height = screen.height
  const c = print.getContext('2d')!
  const bounds = screen.getBoundingClientRect()
  c.scale(print.width / bounds.width, print.height / bounds.height)
  c.translate(-bounds.x, -bounds.y)
  for (const el of [title, button]) {
    const style = getComputedStyle(el)
    const { x, y, width, height } = el.getBoundingClientRect()
    c.save()
    c.globalAlpha = Number(style.opacity)
    c.translate(x, y)
    c.scale(width / el.offsetWidth, height / el.offsetHeight)
    if (el === button) {
      c.fillStyle = style.backgroundColor
      c.beginPath()
      c.roundRect(0, 0, el.offsetWidth, el.offsetHeight, el.offsetHeight / 2)
      c.fill()
    }
    c.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    c.letterSpacing = style.letterSpacing
    c.fillStyle = style.color
    const text = el.textContent!.trim()
    const metrics = c.measureText(text)
    const baseline = (el.offsetHeight + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2
    c.fillText(text, parseFloat(style.paddingLeft), baseline)
    c.restore()
  }
  const arrow = button.querySelector('svg')!
  const rect = arrow.getBoundingClientRect()
  c.globalAlpha = Number(getComputedStyle(button).opacity)
  c.translate(rect.x, rect.y)
  c.scale(rect.width / arrow.viewBox.baseVal.width, rect.height / arrow.viewBox.baseVal.height)
  c.strokeStyle = getComputedStyle(arrow).color
  c.lineCap = c.lineJoin = 'round'
  c.lineWidth = 2
  for (const path of arrow.querySelectorAll('path')) c.stroke(new Path2D(path.getAttribute('d')!))
  return print
}

export async function textures(prints: Album): Promise<Textures> {
  const posters = new Image()
  posters.src = prints.url
  await posters.decode()
  // One narrow edge print per frame, drawn once, including the emulsion
  // number, footage counter and the short machine-readable bars.
  const marks = document.createElement('canvas')
  marks.width = 772
  marks.height = 24 * 32
  const c = marks.getContext('2d')!
  c.fillStyle = 'white'
  c.textBaseline = 'middle'
  for (let i = 0; i < 32; i++) {
    const y = i * 24 + 11
    c.font = 'bold 12px sans-serif'
    c.fillText('A R R T E R Y    •    5 2 1 9', 92, y)
    c.fillText('4 0 0', 466, y)
    c.font = 'bold 18px sans-serif'
    c.fillText(String(i + 1).padStart(2, '0') + ' A', 637, y)
    let x = 266
    for (let n = 0; n < 36; n++) {
      const width = 1 + ((n * n + 13 * i + n * i + i ** 3) % 3)
      c.fillRect(x, y - 5, width, 10)
      x += width + 1 + (n % 2)
    }
    c.beginPath()
    c.moveTo(597, y - 6)
    c.lineTo(597, y + 6)
    c.lineTo(612, y)
    c.fill()
  }
  return { posters, marks }
}

// A regular grid shares vertices across cells. Positions, normals and
// projection are evaluated on the GPU for each row, strand or particle.
function grid(columns: number, rows: number) {
  const indices = new Uint16Array(columns * rows * 6)
  let offset = 0
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x
      const b = a + columns + 1
      indices.set([a, a + 1, b, a + 1, b + 1, b], offset)
      offset += 6
    }
  }
  return indices
}

type Layer = {
  vertex: string
  fragment: string
  instances: number
  indices?: Uint16Array
  additive?: boolean
  vertices?: number
}

export const layers: Record<string, Layer> = {
  sky: { vertex: 'screen', fragment: 'atmosphere', instances: 1, vertices: 3 },
  reel: { vertex: 'film', fragment: 'emulsion', instances: 7, indices: grid(288, 16) },
  strands: { vertex: 'thread', fragment: 'streak', instances: 105, indices: grid(216, 1), additive: true },
  drop: { vertex: 'reservoir', fragment: 'chrome', instances: 1, indices: grid(160, 112) },
  impact: { vertex: 'splash', fragment: 'aniline', instances: 3, indices: grid(384, 24) },
  drops: { vertex: 'spray', fragment: 'bead', instances: 224, vertices: 4 },
  halo: { vertex: 'ring', fragment: 'shine', instances: 84, vertices: 514, additive: true },
}

export function compose(frame: Float32Array, draw: (layer: string) => void) {
  const t = frame[2]!
  draw('sky')
  if (t >= 2.286 && t < 8.06) draw('reel')
  if (t >= 6.796 && t < 8.3) draw('strands')
  if (t >= 3.7 && t < 4.188) draw('impact')
  if (t >= 3.7 && t < 4.4) draw('drops')
  if (frame[12]! >= 8.93) draw('halo')
  if (t < 3.7 || t >= 8.93) draw('drop')
}

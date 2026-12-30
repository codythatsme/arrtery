import { disc, ease, halo, random, tau, type Cut, type Frame, type Scene } from './scene'
import bathSound from './media/silver.mp3'
import bathWide from './media/silver-wide.webm'
import bathTall from './media/silver-tall.webm'
import pressSound from './media/paper.mp3'
import pressWide from './media/paper-wide.webm'
import pressTall from './media/paper-tall.webm'
import homeSound from './media/window.mp3'
import homeWide from './media/window-wide.webm'
import homeTall from './media/window-tall.webm'
import reelSound from './media/reel.mp3'
import reelWide from './media/reel-wide.webm'
import reelTall from './media/reel-tall.webm'

export const silver = cut('silver', 10.4, bathSound, bathWide, bathTall)
export const paper = cut('paper', 11.5, pressSound, pressWide, pressTall)
export const home = cut('window', 11.8, homeSound, homeWide, homeTall)
export const reel = cut('reel', 10.5, reelSound, reelWide, reelTall)
type Stage = 'exposure' | 'silver' | 'paper' | 'window' | 'reel'

function cut(set: Stage, duration: number, sound: string, wide: string, tall: string): Cut {
  return { duration, sound, prepare: (signal, canvas) => project(set, wide, tall, signal, canvas) }
}

// Fetch one camera angle on demand. Both angles have the same edit and mix.
function load(src: string, signal: AbortSignal, canvas: HTMLCanvasElement) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const film = document.createElement('video')
    film.setAttribute('aria-hidden', 'true')
    film.style.opacity = '0'
    film.muted = true
    film.playsInline = true
    film.preload = 'auto'
    film.oncanplay = () => resolve(film)
    film.onerror = () => reject(film.error)
    signal.addEventListener('abort', () => {
      film.pause()
      film.removeAttribute('src')
      film.load()
      film.remove()
      reject(signal.reason)
    })
    // WebKit only advances the decoder while the video is in the document.
    canvas.before(film)
    film.src = src
  })
}

export async function project(
  set: Stage,
  landscape: string,
  portrait: string,
  signal: AbortSignal,
  canvas: HTMLCanvasElement,
): Promise<Scene> {
  const screen = matchMedia('(min-aspect-ratio: 10/9)')
  const wide = screen.matches
  const initial = await load(wide ? landscape : portrait, signal, canvas)
  initial.style.opacity = ''
  let film = initial
  let interrupted = false
  let playing = false
  async function play() {
    playing = true
    const take = film
    try {
      await take.play()
    } catch {
      if (playing && film === take && !signal.aborted) interrupted = true
    }
    return take.currentTime
  }

  // Keep the current frame through rotation. Join the opposite camera at
  // the same point in the action once that angle has buffered.
  let other: Promise<HTMLVideoElement> | undefined
  async function rotate() {
    const target = screen.matches
    const next =
      target === wide
        ? initial
        : await (other ??= load(wide ? portrait : landscape, signal, canvas)).catch(() => null)
    if (!next || signal.aborted || next === film || target !== screen.matches) return
    next.currentTime = film.currentTime
    film.pause()
    film.style.opacity = '0'
    film = next
    film.style.opacity = ''
    if (playing) void play()
  }
  screen.addEventListener('change', rotate, { signal })
  if (wide !== screen.matches) void rotate()

  // Keep the composition inside a 2.4:1 frame, even on a panoramic display.
  // Spill the reflected light of the same frame into any space beyond it.
  let surround: CanvasRenderingContext2D | null = null
  let lastLight = -1
  function lightEdges(w: number, h: number) {
    if (Math.max(w, h) <= 2.4 * Math.min(w, h)) {
      surround?.canvas.remove()
      surround = null
      return
    }
    if (!surround) {
      const light = document.createElement('canvas')
      light.className = 'intro-surround'
      light.setAttribute('aria-hidden', 'true')
      light.width = light.height = 16
      surround = light.getContext('2d')
      if (!surround) return
      surround.filter = 'blur(1.5px)'
      canvas.parentElement?.prepend(light)
      lastLight = -1
    }
    if (Math.abs(film.currentTime - lastLight) >= 1 / 12) {
      surround.drawImage(film, -2, -2, 20, 20)
      lastLight = film.currentTime
    }
  }
  signal.addEventListener('abort', () => surround?.canvas.remove())

  return {
    overlay: true,
    play,
    pause() {
      playing = false
      film.pause()
    },
    draw(frame) {
      const { c, w, h, time, x, y, idle } = frame
      if (interrupted || film.error) throw new Error('Cannot play film')
      if (film.readyState < 2) return
      lightEdges(w, h)
      if (time > 0 && !film.seeking && !film.paused) {
        const lag = time - film.currentTime
        if (Math.abs(lag) > 0.28 && film.seekable.length) film.currentTime = time
        // Keep one correction going to the far side of the target. Repeated
        // rate changes close to the threshold can stall a mobile decoder.
        const rate = film.playbackRate
        if (rate === 1 && Math.abs(lag) > 0.07) film.playbackRate = 1 + 0.14 * Math.sign(lag)
        if (rate !== 1 && lag * Math.sign(rate - 1) < -0.018) film.playbackRate = 1
      }

      // Render the interactive lead-in over the native video. Once the
      // projection starts the browser can composite the movie directly.
      const wait = 1 - ease(0, 0.36, time)
      if (!wait) {
        if (film.style.transform) film.style.transform = ''
        if (!canvas.hidden) canvas.hidden = true
        return
      }
      const tall = film.videoHeight > film.videoWidth
      const zoom = 1 + wait * (0.027 + 0.004 * Math.sin(idle * 1.87))
      const span = Math.min(tall ? h : w, (tall ? w : h) * 2.4)
      const s = Math.max(tall ? w : h, (span * 9) / 16) * zoom
      const dx = wait * w * x * 0.009,
        dy = wait * h * y * 0.008
      film.style.transform = 'translate(' + dx + 'px, ' + dy + 'px) scale(' + zoom + ')'
      c.clearRect(0, 0, w, h)
      c.translate(dx, dy)
      foyer(set, frame, s, tall, wait)
    },
  }
}

// The scene can wait indefinitely for the first gesture. Let the glass
// catch the pointer and carry the room's movement into the opening frames.
const rand = random(105)
const dust = Array.from({ length: 95 }, () => ({ x: rand(), y: rand(), depth: rand(), speed: rand() }))
function foyer(set: Stage, { c, w, h, idle, time, x, y }: Frame, s: number, tall: boolean, wait: number) {
  const now = idle + Math.max(0, time)
  const pulse = 0.5 + 0.5 * Math.sin(now * 2.14)
  const px = w / 2 + s * 0.057 * x,
    py = h / 2 + s * (0.05 * y + 0.053)
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = wait * (0.23 + 0.77 * pulse)
  if (set === 'exposure') {
    const unit = s * (tall ? 1.218 : 1)
    halo(c, px, py, unit * 0.27, '#ddebff22')
    const shine = unit * (0.134 - 0.03 * pulse)
    halo(c, px - shine, py - shine, unit * 0.058, '#e7f5ff66')
    return
  }
  if (set === 'silver') {
    halo(c, px, py, s * 0.218, '#dde9ff46')
    const surface = h / 2 + s * (tall ? 0.349 : 0.207)
    for (let i = 0; i < 4; i++) {
      const phase = (now * 0.221 + i / 4) % 1
      c.globalAlpha = wait * 0.42 * Math.sin(phase * Math.PI) * (1 - phase)
      c.beginPath()
      c.ellipse(
        w / 2,
        surface + s * 0.124 * phase,
        s * (0.023 + 0.681 * phase),
        s * (0.008 + 0.092 * phase),
        0,
        0,
        tau,
      )
      c.strokeStyle = '#f5f3ff'
      c.lineWidth = Math.max(0.7, s * 0.0011)
      c.stroke()
    }
    return
  }
  if (set === 'paper') {
    halo(c, px, py, s * 0.171, '#ff97266e')
    halo(c, px, py, s * 0.122, '#ffdcb44f')
  } else if (set === 'window') {
    halo(c, px, py, s * 0.249, '#ffbf8365')
  } else {
    halo(c, px, py, s * 0.153, '#ff592a86')
  }
  for (const d of dust) {
    const z = d.depth * d.depth
    if (set === 'window') {
      const length = s * (0.009 + 0.042 * z)
      const y0 = ((d.y + now * (0.27 + d.speed * 0.456)) % 1) * (h + length)
      const x0 = ((d.x + 1.13 - (y0 / h) * 0.126) % 1) * w
      c.globalAlpha = wait * (0.08 + z * 0.29)
      c.beginPath()
      c.moveTo(x0, y0)
      c.lineTo(x0 + length * 0.147, y0 - length)
      c.strokeStyle = '#e0edff'
      c.lineWidth = s * (0.00075 + 0.0018 * z)
      c.stroke()
    } else {
      c.globalAlpha = wait * z * (0.24 + 0.53 * Math.abs(Math.sin(d.x * 31 + now)))
      disc(
        c,
        (d.x + 0.021 * Math.sin(now * 0.47 + d.y * 7)) * w + x * z * 17,
        ((1 + d.y - ((now * 0.019 * (1 + d.speed)) % 1)) % 1) * h + y * z * 13,
        ((0.41 + z * 1.98) * s) / 750,
        set === 'paper' ? '#ffdc83' : '#ffd8cf',
      )
    }
  }
}

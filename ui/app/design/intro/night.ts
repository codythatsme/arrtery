import landscape from './media/night-wide.webm'
import portrait from './media/night-tall.webm'
import { disc, ease, halo, random, type Scene } from './scene'

export { default as sound } from './media/night.mp3'
export const duration = 12.5

// Two cameras on the same set. Only fetch the angle the viewer will see.
function load(src: string, signal: AbortSignal) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const film = document.createElement('video')
    film.muted = true
    film.playsInline = true
    film.preload = 'auto'
    film.oncanplay = () => resolve(film)
    film.onerror = () => reject(film.error)
    signal.addEventListener('abort', () => {
      film.pause()
      film.removeAttribute('src')
      film.load()
      reject(signal.reason)
    })
    film.src = src
  })
}

export async function prepare(signal: AbortSignal): Promise<Scene> {
  const screen = matchMedia('(min-aspect-ratio: 10/9)')
  const wide = screen.matches
  const initial = await load(wide ? landscape : portrait, signal)
  let film = initial
  let interrupted = false
  let playing = false
  function play() {
    playing = true
    const take = film
    void take.play().catch(() => {
      if (playing && film === take && !signal.aborted) interrupted = true
    })
  }

  // Keep the current camera on screen through a rotation. Pick up at the
  // same frame when the other angle is buffered.
  let other: Promise<HTMLVideoElement> | undefined
  async function rotate() {
    const target = screen.matches
    const next =
      target === wide
        ? initial
        : await (other ??= load(wide ? portrait : landscape, signal)).catch(() => null)
    if (!next || signal.aborted || next === film || target !== screen.matches) return
    next.currentTime = film.currentTime
    film.pause()
    film = next
    if (playing) play()
  }
  screen.addEventListener('change', rotate, { signal })
  if (wide !== screen.matches) void rotate()

  const rand = random(32)
  const dust = Array.from({ length: 52 }, () => ({ x: rand(), y: rand(), depth: rand(), speed: rand() }))
  return {
    play,
    pause() {
      playing = false
      film.pause()
    },
    draw({ c, w, h, time, idle, x, y }) {
      if (interrupted || film.error) throw new Error('Cannot play film')
      if (time >= 0 && !film.seeking && film.readyState >= 2) {
        const lag = time - film.currentTime
        if (Math.abs(lag) > 0.28 && film.seekable.length) film.currentTime = time
        const speed = Math.abs(lag) > 0.06 ? 1 + 0.12 * Math.sign(lag) : 1
        if (film.playbackRate !== speed) film.playbackRate = speed
      }
      if (film.readyState < 2) return
      const vw = film.videoWidth,
        vh = film.videoHeight
      const scale = Math.max(w / vw, h / vh)
      const width = vw * scale,
        height = vh * scale
      c.drawImage(film, (w - width) / 2, (h - height) / 2, width, height)
      // The picture tube breathes before the switch clicks. Keep the lead-in
      // live however long someone spends on the first frame.
      const wait = 1 - ease(0, 0.31, time)
      if (!wait) return
      const now = idle + Math.max(0, time)
      const s = Math.min(w, h)
      const tvX = w / 2 + width * (vw > vh ? -0.003 : -0.09)
      const tvY = h / 2 + height * (vw > vh ? -0.047 : -0.017)
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = wait * (0.61 + 0.39 * Math.cos(now * 3.8))
      halo(c, tvX, tvY, s * 0.19, '#239cff43')
      for (const d of dust) {
        c.globalAlpha = wait * d.depth * 0.36
        disc(
          c,
          (d.x + 0.017 * Math.sin(now * 0.47 + d.y * 7)) * w + x * d.depth * 9,
          ((1 + d.y - ((now * 0.017 * (1 + d.speed)) % 1)) % 1) * h + y * d.depth * 8,
          ((0.4 + d.depth ** 2 * 1.8) * s) / 750,
          '#ffe4c2',
        )
      }
    },
  }
}

import type { Cut, Scene } from './scene'
import { soundtrack } from './sound'

export type Playback = {
  start: (muted: boolean) => void
  mute: (value: boolean) => void
}

type Events = {
  ready: (playback: Playback) => void
  silent: () => void
  finish: () => void
}

export function mount(
  el: HTMLDialogElement,
  canvas: HTMLCanvasElement,
  load: () => Promise<Cut>,
  events: Events,
  signal: AbortSignal,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let animation = 0
  let start: number | undefined
  let hidden = document.hidden ? performance.now() : 0
  let last = 0
  let scale = 1
  let slow = 0
  let x = 0,
    y = 0,
    dx = 0,
    dy = 0
  let hideTimer = 0

  function showControls() {
    el.removeAttribute('data-idle')
    clearTimeout(hideTimer)
    if (start !== undefined) hideTimer = window.setTimeout(() => el.toggleAttribute('data-idle', true), 1650)
  }
  el.addEventListener(
    'pointermove',
    (e) => {
      dx = (e.clientX / innerWidth) * 2 - 1
      dy = (e.clientY / innerHeight) * 2 - 1
      showControls()
    },
    { signal },
  )
  el.addEventListener(
    'pointerleave',
    () => {
      dx = dy = 0
    },
    { signal },
  )
  el.addEventListener('pointerdown', showControls, { signal })
  el.addEventListener('keydown', showControls, { signal })
  const end = () => {
    if (!signal.aborted) events.finish()
  }
  const failSafe = window.setTimeout(end, 8000)
  reduced.addEventListener(
    'change',
    () => {
      if (reduced.matches) end()
    },
    { signal },
  )
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(animation)
    clearTimeout(hideTimer)
    clearTimeout(failSafe)
  })

  async function prepare() {
    const c = canvas.getContext('2d', { alpha: false })
    if (!c) return end()
    const film = await load()
    if (signal.aborted) return
    const sound = soundtrack(film.sound, signal, () => {
      if (!signal.aborted) events.silent()
    })
    const picture: Scene = await film.prepare(signal)
    if (signal.aborted) return
    const ready = performance.now()
    clearTimeout(failSafe)

    // Use one timebase for the playhead and for cues decoded after the click.
    const elapsed = () =>
      start === undefined ? -1 : Math.max(0, ((hidden || performance.now()) - start) / 1000)
    function frame(now: number) {
      if (signal.aborted || hidden || !c) return
      const time = elapsed()
      if (time >= film.duration) return end()
      if (time < 0 && last && now - last < 30) {
        animation = requestAnimationFrame(frame)
        return
      }

      // Only lower the resolution after several slow frames so that one
      // delayed frame doesn't soften the rest of the film.
      if (time >= 0 && last && now - last > 36 && scale > 0.65) {
        if (++slow >= 5) {
          scale *= 0.8
          slow = 0
        }
      } else slow = Math.max(0, slow - 1)
      last = now
      const w = el.clientWidth,
        h = el.clientHeight
      if (w && h) {
        const density = Math.min(devicePixelRatio, 2, Math.sqrt(3000000 / (w * h))) * scale
        const width = Math.round(w * density),
          height = Math.round(h * density)
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
        }
        c.setTransform(width / w, 0, 0, height / h, 0, 0)
        if (!reduced.matches) {
          x += (dx - x) * 0.12
          y += (dy - y) * 0.12
        }
        const idle = reduced.matches ? 0 : ((start ?? now) - ready) / 1000
        c.save()
        try {
          picture.draw({ c, w, h, time, idle, x, y })
        } catch {
          return end()
        } finally {
          c.restore()
        }
        if (time >= film.duration - 0.43) el.style.opacity = String((film.duration - time) / 0.43)
      }
      if (time >= 0 || !reduced.matches) animation = requestAnimationFrame(frame)
    }
    function redraw() {
      cancelAnimationFrame(animation)
      last = 0
      animation = requestAnimationFrame(frame)
    }
    const size = new ResizeObserver(redraw)
    size.observe(el)
    signal.addEventListener('abort', () => size.disconnect())
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          hidden = performance.now()
          cancelAnimationFrame(animation)
          picture.pause?.()
        } else {
          if (start !== undefined) {
            if (hidden) start += performance.now() - hidden
            picture.play?.()
          }
          hidden = 0
          redraw()
        }
        sound.pause(document.hidden)
      },
      { signal },
    )
    frame(ready)
    events.ready({
      start(mute) {
        if (start !== undefined) return
        start = performance.now()
        sound.start(mute, elapsed)
        picture.play?.()
        showControls()
        redraw()
      },
      mute: sound.mute,
    })
  }
  void prepare().catch(end)
}

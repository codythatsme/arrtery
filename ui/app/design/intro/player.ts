import { soundtrack } from './sound'
import { album, frameBytes, lettering, textures, type Renderer } from './stage'
import soundUrl from './media/exposure.mp3'

const returnDuration = 1.2

export type Playback = {
  start: () => void
  melt: (button: HTMLButtonElement, finish: () => void) => void
}

type Events = {
  ready: (playback: Playback) => void
  playing: () => void
  reveal: () => void
  unavailable: () => void
}

async function renderer(canvas: HTMLCanvasElement, lost: () => void, signal: AbortSignal) {
  const images = await textures(album)
  if (signal.aborted) return
  if (navigator.gpu) {
    try {
      const { webgpu } = await import('./webgpu')
      const gpu = await webgpu(canvas, images, lost)
      if (gpu) return gpu
    } catch (error) {
      console.warn('Could not initialize WebGPU', error)
    }
  }
  if (signal.aborted) return
  const { webgl } = await import('./webgl')
  return webgl(canvas, images, lost)
}

export function mount(
  el: HTMLElement,
  canvas: HTMLCanvasElement,
  title: HTMLElement,
  events: Events,
  signal: AbortSignal,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const frame = new Float32Array(frameBytes / Float32Array.BYTES_PER_ELEMENT)
  frame.set([album.columns, album.rows, album.count], 8)
  let animation = 0
  let start: number | undefined
  let hidden = document.hidden ? performance.now() : 0
  let last = 0
  let previousStep = 0
  let density = 1
  let slow = 0
  let pointerX = 0,
    pointerY = 0,
    x = 0,
    y = 0
  let timer = 0
  let complete = false
  let replayFrom = 0
  let stage: Renderer | undefined

  function fail() {
    if (!signal.aborted) events.unavailable()
  }
  const timeout = window.setTimeout(fail, 10000)
  const sound = soundtrack(soundUrl, signal)
  signal.addEventListener('abort', () => {
    clearTimeout(timeout)
    clearTimeout(timer)
    cancelAnimationFrame(animation)
    stage?.dispose()
  })
  function showControls() {
    el.removeAttribute('data-idle')
    clearTimeout(timer)
    if (start !== undefined) timer = window.setTimeout(() => el.toggleAttribute('data-idle', true), 1650)
  }
  el.addEventListener('keydown', showControls, { signal })
  el.addEventListener('pointerdown', showControls, { signal })
  reduced.addEventListener(
    'change',
    () => {
      if (reduced.matches) fail()
    },
    { signal },
  )

  async function prepare() {
    const result = await renderer(canvas, fail, signal)
    if (!result) return fail()
    if (signal.aborted) return result.dispose()
    const scene = result
    stage = scene
    clearTimeout(timeout)
    const ready = performance.now()
    // The audio and all render passes use the same clock. Pausing in a
    // hidden tab never runs the animation ahead of its sound.
    const elapsed = () => (start === undefined ? 0 : ((hidden || performance.now()) - start) / 1000)
    let pouring: { draw: ReturnType<Renderer['melt']>; start: number; finish: () => void } | undefined
    function schedule() {
      if (!animation && !hidden && !signal.aborted) animation = requestAnimationFrame(draw)
    }
    function pointer(e: PointerEvent) {
      const rect = el.getBoundingClientRect()
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1
      pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1
      schedule()
      showControls()
    }
    el.addEventListener('pointermove', pointer, { signal })
    el.addEventListener('pointerdown', pointer, { signal })
    el.addEventListener(
      'pointerleave',
      () => {
        pointerX = pointerY = 0
        schedule()
      },
      { signal },
    )
    function draw(now: number) {
      animation = 0
      if (signal.aborted || hidden) return
      const seconds = elapsed()
      if (pouring) {
        const progress = (seconds - pouring.start) / 1.65
        if (progress >= 1) return pouring.finish()
        // Keep the last frame and its lettering aligned, even on a resize.
        frame[2] = progress
        try {
          pouring.draw(frame)
        } catch {
          return pouring.finish()
        }
        return schedule()
      }
      if (replayFrom && seconds >= 0) {
        replayFrom = 0
        title.style.opacity = '0'
        events.playing()
      }
      const idle = start === undefined
      const delta = last ? now - last : 16.67
      // Idle reflections can run at half rate. Once the button settles
      // the final composition holds until input or a resize.
      if (idle && last && delta < 30) return schedule()
      if (!idle && !replayFrom && !complete && last && delta > 28 && density > 0.58) {
        if (++slow >= 5) {
          density *= 0.82
          slow = 0
        }
      } else slow = Math.max(0, slow - 1)
      last = now
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      const pixels = scene.software ? 310000 : 3280000
      const ratio =
        Math.min(devicePixelRatio, 2, Math.sqrt(pixels / (w * h)), 4096 / Math.max(w, h)) *
        (seconds > 8.93 || replayFrom ? 1 : density)
      const width = Math.max(1, Math.round(w * ratio)),
        height = Math.max(1, Math.round(h * ratio))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      const time = Math.min(11.7, Math.max(0, seconds))
      const dt = Math.min(64, Math.max(0, delta))
      const speed = reduced.matches ? 0 : 1 - Math.exp(-dt / 102)
      const dx = (pointerX - x) * speed,
        dy = (pointerY - y) * speed
      x += dx
      y += dy
      const idleTime = reduced.matches ? 0 : (Math.min(start ?? now, now) - ready) / 1000
      frame.set([width, height, time, idleTime, x, y, dx, dy])
      // Keep the closing lights on their last frame while the opening
      // scene and the very same drop move into place for another play.
      frame[11] = ratio
      frame[12] = replayFrom || time
      frame[13] = replayFrom ? 1 + seconds / returnDuration : 0
      const step = Math.floor((idleTime + time) * 60)
      const steps = Math.max(0, Math.min(3, step - previousStep))
      previousStep = step
      try {
        scene.draw(frame, steps)
      } catch (error) {
        console.warn('Could not draw the introduction', error)
        return fail()
      }
      if (time >= 8.93) {
        const size = Math.min(w * 0.219, h * 0.205) * (w < h ? 0.93 : 1)
        const show = 1 - (1 - Math.min(1, (time - 8.93) / 0.8)) ** 3
        const fade = Math.min(1, Math.max(0, (time - 9.122) / 0.358))
        el.style.setProperty('--intro-size', size + 'px')
        title.style.opacity = String(fade * fade * (3 - 2 * fade))
        title.style.transform = 'translate(-50%, -50%) scale(' + (0.56 + show * 0.44) + ')'
      }
      if (!complete && time >= 9.37) {
        complete = true
        events.reveal()
      }
      if (idle ? !reduced.matches : seconds < 11.7 || Math.abs(dx) + Math.abs(dy) > 0.0002) schedule()
    }
    const resize = new ResizeObserver(() => {
      last = 0
      schedule()
    })
    resize.observe(el)
    signal.addEventListener('abort', () => resize.disconnect())
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          hidden = performance.now()
          cancelAnimationFrame(animation)
          animation = 0
        } else {
          if (start !== undefined && hidden) start += performance.now() - hidden
          hidden = last = 0
          schedule()
        }
        sound.pause(document.hidden)
      },
      { signal },
    )
    draw(ready)
    events.ready({
      start() {
        if (start !== undefined && !complete) return
        replayFrom = complete && !reduced.matches ? frame[2]! : 0
        complete = false
        start = performance.now() + (replayFrom ? returnDuration * 1000 : 0)
        void sound.start(elapsed)
        if (!replayFrom) {
          title.style.opacity = '0'
          events.playing()
        }
        density = 1
        slow = last = 0
        showControls()
        schedule()
      },
      melt(button, finish) {
        if (reduced.matches) return finish()
        try {
          const draw = scene.melt(lettering(canvas, title, button))
          frame[2] = 0
          draw(frame)
          pouring = { draw, start: elapsed(), finish }
          schedule()
        } catch (error) {
          console.warn('Could not draw the transition', error)
          finish()
        }
      },
    })
  }
  void prepare().catch((error) => {
    console.warn('Could not open the introduction', error)
    fail()
  })
}

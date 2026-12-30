import { project } from './cinema'
import { picture, type Scene } from './scene'
import { reveal } from './reveal'
import rubyUrl from './media/filled.webp'
import wide from './media/exposure-wide.webm'
import tall from './media/exposure-tall.webm'

export { default as sound } from './media/exposure.mp3'
export const duration = 11.7

export async function prepare(signal: AbortSignal, canvas: HTMLCanvasElement): Promise<Scene> {
  const [film, ruby] = await Promise.all([project('exposure', wide, tall, signal, canvas), picture(rubyUrl)])
  return {
    ...film,
    draw(frame) {
      // The strips wind down to the same pin of light in both camera angles.
      // Switch there so the closing typography stays at the screen's resolution.
      if (frame.time < 8.3) return film.draw(frame)
      if (canvas.hidden) canvas.hidden = false
      const { c, w, h } = frame
      c.fillStyle = '#030407'
      c.fillRect(0, 0, w, h)
      reveal({ ...frame, time: frame.time - 2.1 }, ruby)
    },
  }
}

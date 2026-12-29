import { admission } from './admission'
import { projection } from './orbit'
import { projector } from './projector'
import { stock } from './print'
import { type Scene } from './scene'

export { default as sound } from './media/ticket.mp3'
export const duration = 10.3
export async function prepare(): Promise<Scene> {
  await document.fonts.load('900 80px "Inter Variable"')
  const texture = stock()
  return {
    draw(f) {
      const { c, w, h, time: t } = f
      if (t < 2.74) admission(f, texture)
      if (t > 2.04 && t < 5.97) projector(f, texture)
      if (t > 4.1) projection(f, texture)
      c.fillStyle = texture.grain
      c.fillRect(0, 0, w, h)
    },
  }
}

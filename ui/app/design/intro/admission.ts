import { disc, ease, fraction, random, tau, type Frame } from './scene'
import { blue, dish, ink, navy, paper, red, ring, star, words, yellow, type Ink, type Paper } from './print'

const rng = random(781)
const fibres = Array.from({ length: 104 }, () => [rng(), rng() * 2 - 1, rng(), rng()] as const)

function floor({ c, w, h, idle, time }: Frame, stock: Paper) {
  const angle = idle * 0.022 + Math.max(0, time) * 0.11
  const size = Math.hypot(w, h)
  c.fillStyle = blue
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, h / 2)
  c.rotate(angle)
  c.globalAlpha = 0.17
  c.fillStyle = stock.dots
  c.fillRect(-size / 2, -size / 2, size, size)
  for (let i = 0; i < 32; i++) {
    c.rotate(tau / 32)
    const p = new Path2D()
    p.lineTo(0, 0)
    p.lineTo(-size * 0.036, size)
    p.lineTo(size * 0.054, size)
    p.closePath()
    ink(c, p, '#4974ff')
  }
  c.globalAlpha = 1
  c.restore()
  c.save()
  c.translate(w / 2, h / 2)
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8 + 0.28
    const x = w * 0.394 * Math.cos(a + angle * 0.21),
      y = h * 0.362 * Math.sin(a + angle * 0.21)
    const r = Math.min(w, h) * (0.012 + 0.012 * Math.cos(a * 5 + 1) ** 2)
    star(
      c,
      x,
      y,
      r * (0.85 + 0.2 * Math.sin(i + idle * 1.7)),
      i % 3 ? paper : yellow,
      4,
      0.19,
      0.16 * Math.cos(a + angle),
    )
    disc(c, x + 1.55 * r, y - 0.8 * r, r * 0.15, yellow)
  }
  c.restore()
}

function ticketShape(width: number, height: number, stub: boolean, portrait: boolean) {
  const p = new Path2D()
  const across = portrait ? width : height
  const along = portrait ? height : width
  p.moveTo(0, 0)
  p.lineTo(along, 0)
  const n = 16
  for (let i = 1; i <= n; i++) {
    const a = (i * across) / n
    if (!stub) {
      p.lineTo(along - 1, a - (across / n) * 0.4)
      p.lineTo(along, a)
    } else {
      p.arc(along, a - (across / n) * 0.5, 4.4, -Math.PI / 2, Math.PI / 2, true)
    }
  }
  p.lineTo(along, across)
  p.lineTo(0, across)
  if (!stub) {
    for (let i = 1; i <= n; i++) {
      const a = across - (i * across) / n
      p.arc(0, a + (across / n) * 0.5, 4.4, Math.PI / 2, -Math.PI / 2, true)
    }
  }
  p.closePath()
  if (!portrait) return p
  const turned = new Path2D()
  turned.addPath(p, new DOMMatrix([0, 1, 1, 0, 0, 0]))
  return turned
}
function emblem(c: Ink, x: number, y: number, size: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 160, size / 160)
  disc(c, 0, 0, 80, red)
  c.beginPath()
  c.arc(0, 0, 80, 0, tau)
  c.clip()
  for (let i = 0; i < 14; i++) {
    c.fillStyle = paper
    c.fillRect(-80, 13 + i * 5, 160, 1 + 0.24 * i)
  }
  ink(c, 'M-80 67L-80 33L-59 20L-39 34L-18 31L-10 36L23 24L30 30L52 15L80 26V80H-80Z', navy)
  ink(c, 'M-80 48H80M-80 54H80M-27 60H47M-53 68H-18', paper, 2)
  dish(c, -10, 41, 107, 0.49, paper, navy)
  star(c, 47, -38, 15, paper)
  star(c, 23, -58, 6, paper)
  star(c, -43, -36, 9, yellow)
  c.restore()
}
function mainPrint(c: Ink, portrait: boolean, w: number, h: number) {
  const mid = w / 2
  c.save()
  c.translate(mid, 0)
  c.strokeStyle = navy
  c.lineWidth = 3
  c.strokeRect(-mid + 18, 16, w - 36, h - 32)
  c.strokeRect(-mid + 24, 22, w - 48, h - 44)
  if (portrait) {
    words(c, 'arrtery', 0, 56, 104, 24, navy, 840, -0.077)
    for (const side of [-1, 1]) {
      star(c, side * 111, 54, 11, red, 8, 0.43)
      star(c, side * 87, 54, 6, navy)
    }
    emblem(c, 0, 160, 139)
    words(c, 'ADMIT ONE', -1, 291, 275, 86, navy)
    words(c, 'SALT AND SATELLITES', 0, 372, 260, 19, red, 820, -0.025)
    ink(c, 'M-140 350H140M-140 394H140', navy, 2.4)
    words(c, 'HOME CINEMA', -68, 420, 128, 14, navy, 720, 0.025)
    words(c, '№ 0001', 79, 420, 91, 14, navy, 720, 0.07)
  } else {
    words(c, 'arrtery', 104, 62, 129, 29, navy, 840, -0.077)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        star(c, 104 + side * (99 + i * 32), 61, i === 0 ? 14 : 10, red, 5, 0.48, -Math.PI / 2)
      c.fillStyle = navy
      c.fillRect(104 + side * 201 - 18, 60, 36, 2)
    }
    words(c, 'ADMIT ONE', 91, 158, 428, 108, navy, 900, -0.049)
    emblem(c, -229, 137, 171)
    ink(c, 'M-311 238H311', navy, 3.2)
    words(c, 'SALT AND SATELLITES', -157, 269, 302, 22, red, 830, -0.02)
    words(c, 'HOME CINEMA', 97, 269, 134, 15, navy, 760, 0.001)
    words(c, '№ 0001', 252, 269, 103, 17, navy, 780, 0.045)
    ink(c, 'M14 253V282M185 253V282', navy, 2)
  }
  c.restore()
}
function stubPrint(c: Ink, w: number, h: number, portrait: boolean) {
  c.save()
  c.translate(w * 0.5, h * 0.5)
  if (portrait) c.rotate(Math.PI / 2)
  const a = portrait ? h : w,
    b = portrait ? w : h
  c.strokeStyle = navy
  c.lineWidth = 3
  c.strokeRect(-a * 0.5 + 16, -b * 0.5 + 16, a - 32, b - 32)
  c.save()
  c.translate(0, -b * 0.273)
  star(c, 0, 0, a * 0.279, yellow, 18, 0.79)
  ring(c, 0, 0, a * 0.188, 2.25, navy)
  c.scale(a / 180, a / 180)
  ink(c, 'M-10 -19Q-10 -23 -6 -21L23 -3Q28 0 23 3L-6 21Q-10 23 -10 19Z', navy)
  c.restore()
  c.save()
  c.translate(-a * 0.246, b * 0.139)
  c.rotate(-Math.PI / 2)
  words(c, 'TEAR HERE', 0, 0, b * 0.42, 17, navy, 830, -0.014)
  c.restore()
  for (let i = 0; i < b * 0.427; i += 3) {
    c.fillStyle = navy
    c.fillRect(-a * 0.09, b * 0.14 - b * 0.215 + i, a * 0.397, i % 7 === 0 ? 2.6 : i % 4 === 0 ? 2 : 1.2)
  }
  c.restore()
}
function stamp(c: Ink, index: number, t: number) {
  if (t < -0.105) return
  const color = [blue, red, '#05675f'][index]!
  const label = ['FOUND', 'DOWNLOADED', 'FILED'][index]!
  const width = [87, 145, 74][index]!
  const press = 1 + 1.64 * (1 - ease(-0.11, 0.01, t)) - 0.12 * Math.sin(fraction(0, 0.12, t) * Math.PI)
  c.save()
  c.rotate([-0.14, 0.09, -0.19][index]!)
  c.globalAlpha = ease(-0.105, -0.01, t)
  c.scale(press, press)
  ring(c, 0, 0, 79, 5, color)
  ring(c, 0, 0, 71, 1.8, color)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * tau
    disc(c, Math.cos(a) * 64, Math.sin(a) * 64, 2.7, color)
  }
  star(c, 0, -30, 25, color, 7, 0.46)
  ink(c, 'M-19 40L-4 52 21 24', color, 8)
  c.fillStyle = paper
  c.fillRect(-width / 2 - 12, -17, width + 24, 36)
  c.strokeStyle = color
  c.lineWidth = 3
  c.strokeRect(-width / 2 - 12, -17, width + 24, 36)
  words(c, label, 0, 2, width, 23, color, 890, -0.045)
  c.restore()
}

export function admission(f: Frame, stock: Paper) {
  const { c, w, h, idle, x, y } = f
  const t = Math.max(0, f.time)
  floor(f, stock)
  const portrait = w / h < 0.96
  const width = portrait ? 360 : 700,
    height = portrait ? 466 : 324
  const stubW = portrait ? width : 182,
    stubH = portrait ? 148 : height
  const screenW = width + (portrait ? 0 : stubW),
    screenH = height + (portrait ? stubH : 0)
  const fit = Math.min((w * 0.76) / screenW, (h * (portrait ? 0.64 : 0.52)) / screenH)
  const tear = ease(0, 0.39, t)
  const snap = ease(0.24, 0.74, t)
  const flip = ease(0.46, 0.76, t)
  const fly = ease(2.07, 2.52, t)
  const stretch = 1 + snap * (portrait ? 0.08 : 0.24) + fly * 3
  const easeAway = 1 - snap
  const jolt = [0.85, 1.25, 1.65].reduce((sum, at) => sum + Math.exp(-(((t - at) / 0.052) ** 2)), 0)
  c.save()
  c.translate(
    w * 0.5 + w * 0.014 * x * easeAway,
    h * (0.473 + 0.027 * snap - fly * 0.04) + Math.sin(idle * 1.83) * easeAway * 6 + jolt * 5,
  )
  c.rotate((-0.105 + x * 0.055 + Math.sin(idle * 1.14) * 0.024) * easeAway - snap * 0.022 + fly * 0.47)
  c.scale(fit * stretch * (1 - jolt * 0.022), fit * stretch * (1 - jolt * 0.022))
  c.translate(
    -screenW / 2 + stubW * 0.5 * snap * (portrait ? 0 : 1),
    -screenH / 2 + (portrait ? stubH * 0.5 * snap : 0),
  )
  c.transform(1, y * 0.029 * easeAway, x * 0.015 * easeAway, 1, 0, 0)
  for (const stub of [false, true]) {
    if (stub && snap === 1) continue
    const sw = stub ? stubW : width,
      sh = stub ? stubH : height
    c.save()
    if (stub) {
      c.translate(portrait ? 0 : width, portrait ? height : 0)
      c.translate(portrait ? 0 : 35 * tear + snap * width, portrait ? 32 * tear + snap * height : 0)
      c.rotate((portrait ? 1 : -1) * (tear * 0.21 + snap * 0.8))
    } else {
      c.translate(width * 0.5, height * 0.5)
      c.scale(1, Math.max(0.001, Math.abs(Math.cos(flip * Math.PI))))
      c.translate(-width * 0.5, -height * 0.5)
    }
    const outline = ticketShape(sw, sh, stub, portrait)
    c.save()
    c.translate(9, 16)
    ink(c, outline, '#07153687')
    c.restore()
    ink(c, outline, stub ? red : paper)
    c.save()
    c.clip(outline)
    if (stub) stubPrint(c, sw, sh, portrait)
    else if (flip < 0.5) mainPrint(c, portrait, width, height)
    else {
      c.strokeStyle = navy
      c.lineWidth = 3
      c.strokeRect(14, 14, sw - 28, sh - 28)
      words(
        c,
        'SALT AND SATELLITES',
        sw / 2,
        portrait ? 43 : 53,
        portrait ? 210 : 293,
        portrait ? 17 : 22,
        navy,
        790,
        0.035,
      )
      for (let i = 0; i < 3; i++) {
        c.save()
        c.translate(
          sw / 2 + (portrait ? (i === 1 ? 44 : -36) : (i - 1) * 207),
          sh / 2 + (portrait ? (i - 1) * 126 + 19 : 10),
        )
        if (portrait) c.scale(0.85, 0.85)
        stamp(c, i, t - 0.85 - 0.4 * i)
        c.restore()
      }
    }
    c.restore()
    c.restore()
  }
  if (tear < 1) {
    c.strokeStyle = navy
    c.lineWidth = 3
    c.setLineDash([6, 6])
    c.beginPath()
    c.moveTo(portrait ? width * tear : width, portrait ? height : height * tear)
    c.lineTo(width, height)
    c.stroke()
    c.setLineDash([])
  }
  if (t > 0 && t < 0.81) {
    for (const [a, b, v, d] of fibres) {
      const p = fraction(a * 0.35, a * 0.35 + 0.46, t)
      if (p <= 0 || p >= 1) continue
      const drift = b * p * 120
      const len = (portrait ? width : height) * a
      c.fillStyle = d > 0.5 ? red : paper
      c.fillRect(
        (portrait ? len : width) + drift,
        (portrait ? height : len) + p * (p - 0.5) * 164,
        3 + 4 * v,
        10 * (1 - p),
      )
    }
  }
  c.restore()
}

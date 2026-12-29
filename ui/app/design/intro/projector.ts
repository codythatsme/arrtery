import { disc, ease, mix, out, tau, type Frame } from './scene'
import { blue, ink, navy, paper, red, ring, star, teal, words, yellow, type Ink, type Paper } from './print'

function spool(c: Ink, stock: Paper, x: number, y: number, size: number, angle: number, tape: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 100, size / 100)
  c.rotate(angle)
  disc(c, 0, 0, 101, navy)
  disc(c, 0, 0, 96, paper)
  ring(c, 0, 0, 91, 2, navy)
  ring(c, 0, 0, 88, 1.3, navy)
  for (let i = 0; i < 6; i++) {
    c.rotate(tau / 6)
    disc(c, 0, -59, 25, navy)
    disc(c, 0, -59, 22, yellow)
    c.save()
    c.beginPath()
    c.arc(0, -59, 22, 0, tau)
    c.clip()
    c.globalAlpha = 0.64
    c.fillStyle = stock.dots
    c.fillRect(-24, -85, 48, 56)
    c.globalAlpha = 1
    disc(c, 0, 0, tape, navy)
    for (let j = 0; j < 6; j++) ring(c, 0, 0, tape - j * 5, 1.7, '#3c4364')
    c.restore()
    ink(c, 'M-26 -75Q-35 -57 -19 -38', navy, 1.8)
    disc(c, 0, -29, 2.5, red)
  }
  ring(c, 0, 0, 21, 2, navy)
  disc(c, 0, 0, 17, navy)
  disc(c, 0, 0, 11, red)
  ink(c, 'M-7 0H7', navy, 4)
  c.restore()
}

function gear(c: Ink, x: number, y: number, a: number) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  star(c, 0, 0, 24, navy, 17, 0.85)
  ring(c, 0, 0, 14, 2, paper)
  disc(c, 0, 0, 6, yellow)
  ink(c, 'M0 -4V4', navy, 3)
  c.restore()
}
function mechanism(c: Ink, stock: Paper, t: number) {
  const turn = (t - 2.2) ** 2 * 2.7
  const wind = ease(2.5, 5, t)
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.translate(0, Math.sin(t * 47) * 1.7)
  ink(c, 'M-158 -112L-103 37H93L130 -116', navy, 24)
  ink(c, 'M-158 -112L-103 37H93L130 -116', teal, 12)
  ink(c, 'M-136 -113H126', navy, 10)
  ink(c, 'M-136 -113H126', paper, 3)
  spool(c, stock, -137, -118, 122, turn, 83 - wind * 41)
  spool(c, stock, 113, -115, 115, turn * 1.23, 41 + wind * 40)
  ink(c, 'M-220 10H122V171H-220Z', navy)
  ink(c, 'M-196 163H158L178 196H-226Z', navy)
  ink(c, 'M-193 167H154L165 185H-205Z', teal)
  ink(c, 'M-179 178H150', navy, 2)
  ink(c, 'M-207 3H140Q155 3 155 19V145Q155 163 139 163H-209Q-219 163 -219 151V17Q-219 3 -207 3Z', red)
  ink(c, 'M-207 3H140Q155 3 155 19V145Q155 163 139 163H-209Q-219 163 -219 151V17Q-219 3 -207 3Z', navy, 7)
  ink(c, 'M-210 14H140M-202 151H144', paper, 3)
  c.globalAlpha = 0.46
  c.fillStyle = stock.dots
  c.fillRect(-214, 108, 363, 39)
  c.globalAlpha = 1
  for (let i = 0; i < 7; i++) {
    c.fillStyle = navy
    c.fillRect(-197 + i * 11, 38, 6, 59)
  }
  for (const x of [-198, -119, 94, 135]) {
    disc(c, x, 132, 4.4, navy)
    disc(c, x, 132, 1.6, paper)
  }
  ink(c, 'M-98 28H63V115H-98Z', navy)
  ink(c, 'M-92 35H57V108H-92Z', paper)
  words(c, 'arrtery', -19, 68, 132, 34, navy, 850, -0.085)
  star(c, 116, 45, 15, yellow)
  gear(c, 114, 94, turn)
  ink(c, 'M-244 -125Q-250 -195 -185 -210M-179 -214Q-151 -227 -122 -221', paper, 3.7)
  // Film leaves one spool, threads the two rollers and goes onto the other.
  const loop = new Path2D('M-37 -161Q-16 -86 -66 -45Q-116 -1 -55 1H41Q107 0 54 -47Q7 -84 18 -151')
  ink(c, loop, navy, 10)
  c.save()
  c.setLineDash([3, 7])
  c.lineDashOffset = -t * 133
  ink(c, loop, paper, 3)
  c.restore()
  gear(c, -71, -17, -turn * 2)
  gear(c, 54, -17, turn * 2)
  ink(c, 'M152 42H208V111H152Z', navy)
  ink(c, 'M161 52H200V101H161Z', teal)
  for (let i = 0; i < 6; i++) {
    c.fillStyle = navy
    c.fillRect(165 + i * 6, 50, 2, 55)
  }
  ink(c, 'M195 47L237 23H250V128H237L195 105Z', navy)
  ink(c, 'M201 51L235 33V119L201 101Z', yellow)
  ink(c, 'M206 56L230 45M206 95L230 105', paper, 4)
  ink(c, 'M242 31V120', paper, 2)
  const strength = ease(3.01, 3.28, t)
  if (strength > 0) {
    c.globalAlpha = strength * (0.86 + 0.14 * Math.sin(37 * t))
    ink(c, 'M251 30L3000 -1220V1380L251 122Z', paper)
    ink(c, 'M251 70L3000 -613V-444L251 78ZM251 91L3000 580V782L251 100Z', '#ffd671')
    for (let j = 0; j < 20; j++) {
      const k = 0.5 + 0.5 * Math.sin(j * 17 + t * 0.84)
      star(c, 278 + ((j * 43 + t * 248) % 540), 76 + (k - 0.5) * 89, 2 + (j % 6), yellow)
    }
  }
  c.restore()
}

export function projector({ c, w, h, time: t }: Frame, stock: Paper) {
  const phone = w / h < 0.95
  const intro = ease(2.04, 2.74, t)
  const zoom = 1 - out(2.2, 3.04, t)
  const away = ease(3.72, 5.14, t)
  const size = Math.min(w / (phone ? 618 : 862), h / (phone ? 832 : 615))
  const scale = size * (1 + zoom * 2.98 + away * 0.83)
  const r = Math.hypot(w, h)
  c.save()
  c.translate(w / 2, h * 0.5)
  if (intro < 1) {
    c.beginPath()
    c.arc(0, 0, intro * r * 0.98, 0, tau)
    c.clip()
  }
  c.fillStyle = yellow
  c.fillRect(-w / 2, -h / 2, w, h)
  c.save()
  c.rotate(t * 0.09)
  c.globalAlpha = 0.4
  c.fillStyle = stock.dots
  c.fillRect(-r * 0.5, 0, r, r * 0.5)
  c.globalAlpha = 1
  for (let i = 0; i < 28; i++) {
    c.rotate(tau / 28)
    c.fillStyle = '#ed682c52'
    c.fillRect(-r * 0.02, 0, r * 0.04, r)
  }
  c.restore()
  for (let i = 0; i < 21; i++) {
    const a = i * 2.39,
      radius = 0.35 + 0.14 * Math.sin(i * 0.6)
    star(
      c,
      Math.cos(a) * radius * w * 1.23,
      Math.sin(a) * radius * h * 1.28,
      size * (13 + Math.cos(i + t * 4) * 10),
      i % 3 === 0 ? blue : i % 2 ? red : paper,
      4,
      0.23,
      0.14,
    )
  }
  c.translate(-away * (w * 0.73 + scale * 295), 0)
  c.scale(scale, scale)
  c.rotate((1 - intro) * -0.47 - 0.073 + (phone ? -0.045 : 0))
  c.translate(mix(137, -15, intro), mix(118, 15, intro))
  mechanism(c, stock, t)
  c.restore()
}

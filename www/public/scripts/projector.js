import { $, lessMotion } from './common.js'
const add = (el, html) => el.insertAdjacentHTML('beforeend', html)
for (let j = 0; j < 27; j++)
  add($('#grooves'), '<circle fill="none" stroke="#b2b1a9" r="' + (20 + j * 2.53) + '" stroke-width=".78"/>')
for (let j = 0; j < 6; j++)
  add(
    $('#arms'),
    '<path transform="rotate(' +
      j * 60 +
      ')" fill="#fffef7" stroke="#0e0d0c" stroke-width="2" d="M-29-87Q-11-81-7-60L-6-28Q-9-15-20-6L20-6Q9-15 6-28L7-60Q11-81 29-87Q0-97-29-87Z"/>',
  )
const canvas = $('.projected'),
  ctx = canvas.getContext('2d')
let active = !lessMotion,
  visible = true,
  prev = 0,
  t = 0,
  frame = 0
function draw() {
  $('#wheelA').setAttribute('transform', 'rotate(' + t * 62 + ')')
  $('#wheelB').setAttribute('transform', 'rotate(' + t * 81 + ')')
  const c = ctx
  c.fillStyle = '#fffdf2'
  c.fillRect(0, 0, 500, 350)
  c.fillStyle = '#f02719'
  c.beginPath()
  c.arc(319, 137 + 9 * Math.sin(t * 0.35), 72, 0, 7)
  c.fill()
  for (let row = 0; row < 3; row++) {
    c.fillStyle = ['#aaa89f', '#605c53', '#11110f'][row]
    const level = (x) => {
      const d = x + (17 + row * 23) * t
      return (
        168 +
        row * 45 +
        Math.sin(d * 0.015) * 20 +
        Math.sin(d * 0.036) * 10 +
        Math.cos(d * 0.055) * 5 +
        Math.sin(d * 0.49) * 1.7
      )
    }
    c.beginPath()
    c.moveTo(0, 350)
    for (let x = 0; x <= 500; x += 2) c.lineTo(x, level(x))
    c.lineTo(500, 350)
    c.fill()
    const speed = (17 + row * 23) * t
    for (let i = 0; i < 36; i++) {
      const x = i * 19 - (speed % 19),
        base = level(x) + 3,
        h = (6 + row * 14) * (1.18 + 0.41 * Math.sin((i + Math.floor(speed / 19)) * 73))
      c.beginPath()
      c.moveTo(x - 6 - row, base)
      c.lineTo(x, base - h)
      c.lineTo(x + 7 + row, base + 4)
      c.fill()
    }
  }
  c.strokeStyle = '#161510'
  c.lineWidth = 4
  c.lineCap = 'round'
  for (let i = 0; i < 4; i++) {
    const x = ((t * 26 + 63 + i * 39) % 600) - 25,
      y = 88 + Math.sin(i * 2.3 + t * 0.8) * 17,
      wing = 5 + Math.sin(5 * t + i) * 6
    c.beginPath()
    c.moveTo(x - 12, y - wing)
    c.quadraticCurveTo(x - 5, y - wing, x, y)
    c.quadraticCurveTo(x + 5, y - wing, x + 12, y - wing)
    c.stroke()
  }
  // Keep the still frame used for reduced motion and the social card free of film grain.
  if (t === 0) return
  for (let i = 0; i < 400; i++) {
    c.fillStyle = i % 2 ? '#21191541' : '#fff8d942'
    c.fillRect(Math.random() * 500, Math.random() * 350, 2, 2)
  }
}
function step(now) {
  if (now - prev > 40) {
    t += Math.min(75, now - prev) / 1000
    prev = now
    draw()
  }
  frame = requestAnimationFrame(step)
}
function sync() {
  cancelAnimationFrame(frame)
  if (active && visible) frame = requestAnimationFrame(step)

  $('.machine').ariaLabel = active ? 'Pause projector' : 'Run projector'
}
$('.machine').onclick = () => {
  active = !active
  sync()
}
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting
  sync()
}).observe($('.hero'))
draw()
sync()

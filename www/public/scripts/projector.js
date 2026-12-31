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

// Paint the velvet once and reuse it for the backdrop and each passing drape.
const hem = 420
function paintCurtain() {
  const curtain = document.createElement('canvas')
  curtain.width = 480
  curtain.height = hem + 36
  const fabric = curtain.getContext('2d')
  const velvet = fabric.createLinearGradient(0, 0, 1, 0)
  velvet.addColorStop(0, '#240509')
  velvet.addColorStop(0.2, '#bd0c09')
  velvet.addColorStop(0.32, '#fa3019')
  velvet.addColorStop(0.46, '#de140a')
  velvet.addColorStop(0.81, '#7e0507')
  velvet.addColorStop(1, '#220305')
  fabric.fillStyle = '#230405'
  fabric.shadowColor = '#150307'
  fabric.shadowBlur = 22
  fabric.fillRect(24, 0, curtain.width - 24, hem)
  fabric.shadowBlur = 0
  fabric.fillStyle = velvet
  let left = 24
  for (let i = 0; left < curtain.width; i++) {
    const width = 46 + 16 * Math.sin(i * 4)
    fabric.setTransform(width, 0, 12 * Math.sin(i * 5), hem + 5 * Math.sin(i * 2), left, 0)
    fabric.beginPath()
    fabric.moveTo(0, 0)
    fabric.lineTo(1, 0)
    fabric.quadraticCurveTo(0.88, 0.78, 1.14, 1)
    fabric.quadraticCurveTo(0.56, 1.05, -0.08, 0.995)
    fabric.bezierCurveTo(0.15, 0.88, -0.1, 0.54, 0, 0)
    fabric.fill()
    left += width
  }
  return curtain
}

const curtain = paintCurtain()
function curtains(offset, y, scale) {
  for (const side of [-1, 1]) {
    ctx.setTransform(side * scale, 0, 0, scale, 250 + side * offset, y)
    ctx.drawImage(curtain, 0, -hem)
  }
}

const shade = ctx.createLinearGradient(0, 152, 0, 225)
shade.addColorStop(0, '#290b0bdf')
shade.addColorStop(1, '#6c150600')
const light = ctx.createRadialGradient(250, 204, 85, 250, 204, 285)
light.addColorStop(0, '#20000000')
light.addColorStop(1, '#100305a8')

const floorY = (z) => 85 + 530 / z

// Trace the two edges of each stripe in opposite directions.
function zigzag(depth, direction) {
  for (let i = -14; i <= 14; i++) {
    const z = depth + (i % 2 ? 0.46 : 0)
    ctx.lineTo(250 + (direction * i * 174) / z, floorY(z))
  }
}

function draw() {
  $('#wheelA').setAttribute('transform', 'rotate(' + t * 62 + ')')
  $('#wheelB').setAttribute('transform', 'rotate(' + t * 81 + ')')
  const travel = t / 2.6
  ctx.fillStyle = '#fff9e8'
  ctx.fillRect(0, 0, 500, 350)
  ctx.fillStyle = '#17130f'
  for (let z = 9 - (travel % 1); z > 1; z--) {
    ctx.beginPath()
    zigzag(z, 1)
    zigzag(z + 0.5, -1)
    ctx.fill()
  }
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 500, 350)

  // One pair of curtains passes for every two repeats of the floor pattern.
  ctx.save()
  curtains(-15, 155, 0.55)
  for (let z = 8 - (travel % 2); z > 2; z -= 2) {
    ctx.globalAlpha = Math.min(1, 8 - z)
    curtains(630 / z, floorY(z), 3 / z)
  }
  ctx.restore()
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 500, 350)

  // Keep the still frame used for reduced motion and the social card free of film grain.
  if (t === 0) return
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 ? '#21191541' : '#fff8d942'
    ctx.fillRect(Math.random() * 500, Math.random() * 350, 2, 2)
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

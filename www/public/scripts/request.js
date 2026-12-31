import { $, all, lessMotion, goTo } from './common.js'
import { library } from './catalogue.js'
const demo = $('.demo'),
  selection = $('.selection'),
  rack = $('.rack'),
  row = $('.row'),
  action = $('.add')
const resolution = '1080p'
// The SVG and the animation share a 1440-unit coordinate system.
const unit = (n) => n / 14.4 + 'cqw'
const wrap = (i) => ((i % library.length) + library.length) % library.length
// Duplicate a viewport of cases at each end so the shelf can wrap while dragging.
const pad = 13
let pos = library.findIndex((item) => item.name === 'Paris, Texas'),
  selected,
  title,
  filename,
  size
function artwork(element, index) {
  const item = wrap(index)
  const { cover } = library[item]
  const sheet = typeof cover === 'number'
  element.classList.toggle('sheet', sheet)
  element.style.backgroundImage = sheet ? '' : 'url("/art/covers/' + cover + '")'
  element.style.backgroundPosition = sheet
    ? ((cover % 8) / 7) * 100 + '% ' + (Math.floor(cover / 8) / 3) * 100 + '%'
    : ''
}
function spineText(color) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)
    .map((hex) => parseInt(hex, 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 143 ? '#101110' : '#fffbf1'
}
const books = Array.from({ length: library.length + pad * 2 }, (_, n) => {
  const i = wrap(n - pad)
  const { name, year, color, tv } = library[i]
  const b = document.createElement('button')
  b.className = 'book'
  if (tv) b.ariaLabel = name + ' ' + year + ', TV series'
  b.style.setProperty('--tint', color)
  b.style.setProperty('--text', spineText(color))
  b.innerHTML =
    '<span class="case"><span class="spine"><span class="stamp poster"></span><strong></strong> <small>' +
    (tv ? '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-tv"/></svg>' : '') +
    year +
    '</small></span><span class="cover"><span class="poster"></span></span></span>'
  for (const poster of all('.poster', b)) artwork(poster, i)
  $('strong', b).textContent = name
  if (name.length > 16) $('strong', b).style.fontSize = unit(Math.min(21, 390 / name.length))
  b.tabIndex = -1
  b.onclick = () => (pos === i ? togglePlayback() : select(n - pad))
  row.append(b)
  return b
})
let pitch = parseFloat(getComputedStyle(books[0]).width)
function center() {
  row.style.transform = 'translateX(calc(' + unit(-129) + ' - ' + (pos + pad) * pitch + 'px))'
}
new ResizeObserver(() => {
  const next = parseFloat(getComputedStyle(books[0]).width)
  if (pitch === next) return
  pitch = next
  const playing = row.classList.contains('still')
  row.classList.add('still')
  center()
  void row.offsetWidth
  if (!playing) row.classList.remove('still')
}).observe(rack)
function select(index, scroll = false) {
  reset()
  // Rebase by one complete set of cases when the shelf wraps around.
  const next = wrap(index)
  if (index !== next && Math.abs(index - pos) <= pad) {
    row.classList.add('still')
    selected.ariaPressed = 'false'
    selected.tabIndex = -1
    pos += next - index
    selected = books[pos + pad]
    selected.ariaPressed = 'true'
    center()
    void row.offsetWidth
  }
  if (!selected) row.classList.add('still')
  else if (row.classList.contains('still')) row.classList.remove('still')
  if (selected) {
    selected.ariaPressed = 'false'
    selected.tabIndex = -1
  }
  pos = next
  selected = books[pos + pad]
  selected.tabIndex = 0
  selected.ariaPressed = 'true'
  center()
  const { name, year, tv } = library[pos]
  title = name
  filename = title.replaceAll(':', '') + ' (' + year + ')' + (tv ? ' - S01E01' : '') + '.mkv'
  size = tv ? 1.2 + (pos % 6) * 0.28 : 4.9 + (pos % 9) * 0.25
  $('#folder-label').textContent = tv ? 'TV' : 'Films'
  $('.film').textContent = title
  $('.year').textContent = year
  $('#resolution').textContent = resolution
  $('.package').replaceChildren($('.case', selected).cloneNode(true))
  $('.package').style.cssText = selected.style.cssText
  artwork($('.file .poster'), pos)
  const posters = $('.tvposters')
  posters.replaceChildren()
  for (let i = -1; i <= 1; i++) {
    const poster = document.createElement('span')
    poster.className = 'poster'
    artwork(poster, pos + (i === 0 ? 2 : i))
    posters.append(poster)
  }
  paint(-1)
  if (row.classList.contains('still')) {
    void row.offsetWidth
    row.classList.remove('still')
  }
  if (scroll) selected.focus({ preventScroll: true })
}
rack.onkeydown = (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    select(pos + (e.key === 'ArrowLeft' ? -1 : 1), true)
  }
}
let drag = null,
  dragged = false
rack.addEventListener('pointerdown', (e) => {
  // A second finger hands the gesture to browser zoom.
  if (!e.isPrimary) return releaseDrag()
  if (e.button !== 0) return
  drag = { start: e.clientX, film: pos }
  dragged = false
})
rack.addEventListener('pointermove', (e) => {
  if (!drag) return
  const dx = e.clientX - drag.start
  if (!dragged && Math.abs(dx) > 9) {
    dragged = true
    rack.setPointerCapture(e.pointerId)
    rack.classList.add('dragging')
  }
  if (dragged) {
    const delta = Math.round((dx * 19) / rack.getBoundingClientRect().width)
    if (pos !== wrap(drag.film - delta)) select(pos + wrap(drag.film - delta - pos + pad) - pad)
  }
})
function releaseDrag() {
  drag = null
  rack.classList.remove('dragging')
}
window.addEventListener('pointerup', releaseDrag)
window.addEventListener('pointercancel', releaseDrag)
rack.addEventListener(
  'click',
  (e) => {
    if (dragged && e.detail !== 0) e.stopImmediatePropagation()
    dragged = false
  },
  true,
)

// One clock drives the case, the five illustrations and both paper files.
const endTime = 10.5
const arrivals = [2.14, 3.64, 5.68, 7.16, 9.28]
const complete = [2.82, 4.56, 6.29, 8.18, 9.84]
const stops = all('.station')
const toolbar = $('.picked')
const wings = [document.createElement('div'), document.createElement('div')]
for (const wing of wings) wing.className = 'wing'
const veil = document.createElement('div')
veil.className = 'veil'
rack.append(veil)
function splitRow() {
  if (wings[0].isConnected) return
  wings[0].append(...books.slice(0, pos + pad))
  wings[1].append(...books.slice(pos + pad + 1))
  row.prepend(wings[0])
  row.append(wings[1])
}
function joinRow() {
  for (const wing of wings) {
    if (wing.isConnected) wing.replaceWith(...wing.childNodes)
  }
  veil.style.opacity = 0
}
const labels = all('.detail')
const pops = all('.pop')
const journey = $('.journey')
const flight = $('.flight'),
  transfer = $('.transfer'),
  box = $('.caseClip'),
  papers = $('.sheets'),
  aux = $('.aux')
stops.forEach((el, i) => el.style.setProperty('--offset', unit(268 * i)))
const surface = $('.flecks'),
  pen = surface.getContext('2d')
// The illustrations start at y=554 in the drawing. Measure how far the
// scaled shelf and wrapping controls move them in the actual layout.
let shelfScale = 1,
  journeyShift = 0
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect
  if (!width) return
  shelfScale = rack.getBoundingClientRect().width / width
  journeyShift = height * 1440 / width - 554
  surface.height = Math.ceil((998 + journeyShift) * 1.5)
  if (state === 'resume') paint(clock)
}).observe(selection)
const screenGlass = $('.tvglass')
const lines = all('#typeLines path')
for (const line of lines) {
  const length = line.getTotalLength()
  line.style.strokeDasharray = length
  line.dataset.length = length
}
const bars = Array.from({ length: 16 }, (_, i) => {
  const bar = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [k, v] of Object.entries({ x: 53 + i * 7.9, y: 152, width: 5.9, height: 16, rx: 1 }))
    bar.setAttribute(k, v)
  $('#segments').append(bar)
  return bar
})
const clamp = (x) => Math.max(0, Math.min(1, x))
const mix = (a, b, t) => a + (b - a) * t
const phase = (t, a, b) => clamp((t - a) / (b - a))
const smooth = (x) => x * x * (3 - 2 * x)
const ease = (t, a, b) => smooth(phase(t, a, b))
const windowed = (t, a, b, c, d) => ease(t, a, b) - ease(t, c, d)
const bounce = (x) => 1 + 2.5 * (x - 1) ** 3 + 1.5 * (x - 1) ** 2
const alpha = (el, v) => (el.style.opacity = clamp(v))
const moveSVG = (el, x, y) => el.setAttribute('transform', 'translate(' + x + ' ' + y + ')')
const place = (x, y, s, a) => ({ x, y, s, a })
function between(start, finish, f) {
  return place(
    mix(start.x, finish.x, f),
    mix(start.y, finish.y, f),
    mix(start.s, finish.s, f),
    mix(start.a, finish.a, f),
  )
}
function hop(first, last, t, height, grow, tilt) {
  const p = between(first, last, smooth(t))
  const arc = 4 * t * (1 - t)
  p.y -= height * arc
  p.s += grow * arc
  p.a += tilt * Math.sin(2 * Math.PI * t)
  return p
}
const rest = place(720, 222.5, 1.084, -2)
const lifted = place(736, 211, 1.12, 3)
const card = place(490, 495, 0.62, -12)
const releasePoint = place(177, 707, 0.414, -3)
const drive = place(451, 657, 0.305, 0)
const folder = place(718, 687, 0.414, -6)
const subtitles = place(942, 699, 0.408, -5)
const screenPoint = place(1235, 716, 0.26, 1)
function pathAt(t) {
  const p = (a, b) => phase(t, a, b)
  if (t < 0.32) return between(rest, lifted, 1 - (1 - p(0, 0.32)) ** 3)
  if (t < 1.39) {
    const f = p(0.32, 1.39)
    return place(
      mix(736, 490, f * f),
      mix(211, 495, f ** 1.78),
      mix(1.12, 0.62, smooth(f)),
      mix(3, -12, smooth(f)) + 0.8 * Math.sin(f * 5),
    )
  }
  if (t < 2.14) {
    const f = p(1.39, 2.14)
    const a = between(card, releasePoint, 1 - (1 - f) ** 1.85)
    a.y = mix(495, 707, 1 - (1 - f) ** 1.5) - Math.sin(f * Math.PI) * 35
    return a
  }
  if (t < 2.96) {
    const a = { ...releasePoint }
    a.y += 7 * Math.sin(p(2.14, 2.42) * Math.PI)
    return a
  }
  if (t < 3.64) return hop(releasePoint, drive, p(2.96, 3.64), 128, 0.14, 7)
  if (t < 4.55) return between(drive, place(451, 746, 0.205, 0), ease(t, 3.64, 4.53))
  if (t < 4.96) return between(place(451, 746, 0.205, 0), drive, p(4.55, 4.96) ** 1.7)
  if (t < 5.68) return hop(drive, folder, p(4.96, 5.68), 119, 0.136, -9)
  if (t < 6.41) {
    const a = { ...folder }
    a.y += 31 * windowed(t, 5.68, 5.92, 6.22, 6.41)
    return a
  }
  if (t < 7.16) return hop(folder, subtitles, p(6.41, 7.16), 137, 0.114, 10)
  if (t < 8.42) {
    const a = { ...subtitles }
    a.y += 8 * Math.sin(p(7.16, 7.46) * Math.PI) - 8 * windowed(t, 7.72, 7.98, 8.17, 8.42)
    return a
  }
  if (t < 9.28) return hop(subtitles, screenPoint, p(8.42, 9.28), 72, 0.048, 5)
  return between(screenPoint, place(1235, 716, 0, 0), ease(t, 9.28, 9.57))
}
// A small repeatable field of square fragments along the scanning edge.
const noise = (n) => Math.abs(Math.sin(n * 274.966 + 8.447) * 14362.33) % 1
const dust = Array.from({ length: 240 }, (_, i) => ({
  at: noise(i),
  side: noise(3 * i + 2) * 2 - 1,
  speed: noise(i + 283),
  size: 3 + noise(i + 583) * 12,
  ink: ['#ee2a19', '#161510', '#fffcef', '#fa4025'][i % 4],
}))
function conversion(t, pose, f) {
  surface.hidden = t < 0.6 || t > 2
  if (surface.hidden) return
  const c = pen
  c.setTransform(1.5, 0, 0, 1.5, 0, 0)
  c.clearRect(0, 0, 1440, surface.height / 1.5)
  const z = phase(t, 0.67, 1.45)
  const y = (1 - f) * 343 - 171.5
  c.save()
  c.translate(pose.x, pose.y)
  c.rotate((pose.a * Math.PI) / 180)
  c.scale(pose.s, pose.s)
  for (const d of dust) {
    const age = (t - 0.67 - 0.78 * d.at) / 0.41
    if (age < 0 || age > 1) continue
    const sign = Math.sign(d.side)
    const x = d.side * (119 + age * 155) + age * sign * d.speed * 47
    const dy = y + age * age * 126 - (d.speed + 0.28) * age * 183 + (d.speed - 0.5) * 27
    c.globalAlpha = 1 - age ** 2
    c.fillStyle = d.ink
    const n = d.size * (1 - age * 0.66)
    c.fillRect(x, dy, n * (age < 0.13 ? 2 : 1), n)
  }
  c.globalAlpha = windowed(t, 0.63, 0.75, 1.39, 1.49)
  c.shadowColor = '#ff3013'
  c.shadowBlur = 15
  c.fillStyle = '#ff2e0e'
  c.fillRect(-151, y - 6, 300, 12)
  c.shadowBlur = 0
  c.fillStyle = '#ffffee'
  c.fillRect(-148, y - 2, 296, 4)
  for (let i = 0; i < 3; i++) {
    const left = i % 2 === 0
    c.fillStyle = i === 1 ? '#1b1913' : '#ed301b'
    c.fillRect(left ? -198 + Math.sin(i + 17 * z) * 13 : 169, y + 16 * (i - 1), 28 + i * 8, 4)
  }
  c.restore()
}
const traces = all('.traces path')
const leaps = [
  [1.36, 2.14],
  [2.96, 3.64],
  [4.96, 5.68],
  [6.41, 7.16],
  [8.42, 9.28],
]
function pointAt(t) {
  const pose = pathAt(t)
  pose.y += mix(pose.y * (shelfScale - 1), journeyShift, ease(t, 0.58, 1.91))
  pose.s *= mix(shelfScale, 1, ease(t, 0.67, 1.94))
  return pose
}
function drawWake(t) {
  const leap = leaps.find(([from, to]) => t >= from && t < to)
  $('.traces').style.display = leap ? 'block' : 'none'
  if (!leap) return
  const [start, end] = leap
  const opacity = windowed(t, start + 0.11, start + 0.29, end - 0.22, end - 0.06)
  for (const [i, path] of traces.entries()) {
    const delay = [0.18, 0.24, 0.2][i],
      gap = [-25, 19, -5][i]
    const samples = []
    for (let j = 0; j <= 9; j++) {
      const point = pointAt(Math.max(start, t - delay - j * [0.014, 0.006, 0.009][i]))
      samples.push(point.x.toFixed(1) + ' ' + (point.y + gap).toFixed(1))
    }
    path.setAttribute('d', 'M' + samples.join('L'))
    alpha(path, opacity)
  }
}
function fly(t) {
  const flying = t >= 0 && t < 9.57
  flight.hidden = !flying
  const inward = 129 * windowed(t, 0.39, 1.21, 9.28, 9.96)
  if (t >= 0 && wings[0].isConnected) {
    wings[0].style.transform = 'translate3d(' + unit(inward) + ',0,0)'
    wings[1].style.transform = 'translate3d(' + unit(-inward) + ',0,0)'
    alpha(veil, 0.49 * windowed(t, 0.27, 0.96, 9.4, 10.24))
    selected.classList.toggle('out', t < 9.28)
    selected.style.opacity = ease(t, 9.36, 9.99)
    selected.style.transform = 'translateY(' + unit(24 * (1 - ease(t, 9.36, 9.99))) + ')'
  }
  if (!flying) {
    surface.hidden = true
    return
  }
  const pose = pointAt(t)
  drawWake(t)
  const scan = ease(t, 0.67, 1.45)
  transfer.style.transform =
    'translate(' + unit(pose.x - 129) + ',' + unit(pose.y - 171.5) + ') rotate(' + pose.a + 'deg) scale(' + pose.s + ')'
  box.hidden = scan === 1
  if (!box.hidden) {
    box.style.clipPath = scan === 0 ? 'none' : 'inset(0 0 ' + (9.6774 + 80.6452 * scan) + '% 0)'
    $('.package .case').style.transform =
      'rotateY(' +
      -13 * windowed(t, 0, 0.52, 0.53, 1.29) +
      'deg) rotateX(' +
      4 * windowed(t, 0, 0.55, 0.6, 1.24) +
      'deg)'
  }
  papers.hidden = scan === 0
  papers.style.clipPath = scan === 1 ? 'none' : 'inset(' + (1 - scan) * 100 + '% 0 0)'
  const attach = bounce(phase(t, 7.76, 8.23)) * (1 - ease(t, 8.85, 9.3))
  alpha(aux, windowed(t, 7.72, 7.94, 8.96, 9.29))
  aux.style.transform =
    'translate(' + 65 * attach + '%,' + -14 * attach + '%) rotate(' + 12 * attach + 'deg) scale(.91)'
  conversion(t, pose, scan)
}
function illustrations(t) {
  const idle = t < 0
  const inspect = windowed(t, 1.65, 2.18, 2.74, 3.07)
  moveSVG($('#lens'), -37 * inspect + 42 * windowed(t, 2.13, 2.61, 2.73, 3.16), -33 * inspect)
  alpha($('#candidate'), 1 - windowed(t, 1.55, 1.94, 3.03, 3.33))
  alpha($('#verified'), ease(t, 2.65, 2.81))
  alpha($('#resolution'), 1 - ease(t, 2.65, 2.74))
  moveSVG($('#releases'), 0, 6 * windowed(t, 2.05, 2.17, 2.2, 2.34))

  const downloaded = ease(t, 3.53, 4.56)
  const count = idle ? 10 : Math.round(16 * downloaded)
  bars.forEach((bar, i) => bar.setAttribute('fill', i < count ? '#fa3c27' : '#514d45'))
  const arrow = 1 - windowed(t, 3.12, 3.43, 5.05, 5.35)
  $('#downArrow').setAttribute('transform', 'translate(133 ' + (53 + (1 - arrow) * 38) + ') scale(' + arrow + ')')
  alpha($('#led'), idle || t > 4.56 ? 1 : t < 3.53 ? 0.3 : 0.6 + 0.4 * Math.sin(t * 34))
  const opened = windowed(t, 5.06, 5.5, 5.84, 6.15) + windowed(t, 6.15, 6.43, 6.56, 6.9)
  $('#folderFront').setAttribute('transform', 'translate(0 188) scale(1 ' + (1 - 0.25 * opened) + ') translate(0 -188)')
  moveSVG($('#folderSheets'), -4 * opened, -10 * opened + 7 * windowed(t, 5.56, 5.91, 6.16, 6.56))
  const captioning = windowed(t, 6.76, 7.19, 8.38, 8.76)
  $('#backBubble').setAttribute('transform', 'translate(0 ' + -16 * captioning + ') rotate(-6 102 81)')
  moveSVG($('#bubble'), 11 * captioning, 10 * captioning)
  alpha($('#subtitlePaper'), windowed(t, 7.2, 7.49, 7.78, 7.98))
  moveSVG($('#subtitlePaper'), 11 * captioning, -42 * windowed(t, 7.2, 7.67, 7.79, 8.04))
  lines.forEach((line, i) => {
    const amount = 1 - windowed(t, 6.78, 7.14, 7.15 + 0.31 * i, 7.47 + 0.31 * i)
    line.style.strokeDashoffset = (1 - amount) * line.dataset.length
    alpha(line, Math.min(1, amount * 5))
  })
  const power = idle ? 1 : 1 - windowed(t, 0.06, 0.36, 9.42, 9.76)
  screenGlass.style.transform = 'scale(' + Math.min(1, power * 5) + ',' + power + ')'
  screenGlass.style.filter = 'brightness(' + (1 + 3 * windowed(t, 9.39, 9.46, 9.53, 9.8)) + ')'
  alpha($('#powerLed'), power || 0.32)
  const done = bounce(phase(t, 9.66, 10.12))
  $('#ready').setAttribute('transform', 'translate(205 154) scale(' + done + ') translate(-205 -154)')
  alpha($('#ready'), done * 6)
  alpha($('.pulse'), idle ? 1 : 0)
  {
    const middle = $('.tvposters .poster:nth-child(2)')
    const index = idle || t < 0.4 ? pos + 2 : pos
    if (+middle.dataset.index !== index) {
      artwork(middle, index)
      middle.dataset.index = index
    }
  }
  const zoom = idle ? 1 : 1 + 0.18 * ease(t, 9.5, 10.18)
  $('.tvposters').style.transform = 'translate(-50%,-50%) scale(' + zoom + ')'
  for (let i = 0; i < 5; i++) {
    const a = complete[i]
    alpha(pops[i], windowed(t, a - 0.08, a + 0.01, a + 0.14, a + 0.39))
  }
  return downloaded
}
function paint(t) {
  const idle = t < 0
  const hide = windowed(t, 0.14, 0.54, 9.45, 10.02)
  toolbar.style.setProperty('--controls', 1 - hide)
  const downloaded = illustrations(t)
  fly(t)
  const transferred = downloaded * size
  const writing = phase(t, 5.41, 6.21)
  const text = [
    resolution + ' WEB',
    t >= 3.45 && t < 4.56 ? transferred.toFixed(1) + ' / ' + size.toFixed(1) + ' GB' : size.toFixed(1) + ' GB',
    t >= 5.4 && t < 6.21 ? filename.slice(0, Math.floor(filename.length * writing)) + '▏' : filename,
    'English · SRT',
    t < 9.78 ? 'Plex' : 'Ready in Plex',
  ]
  let progress = 0
  const focus = idle ? 2 : complete.slice(0, 4).filter((a) => t >= a + 0.09).length
  for (let i = 0; i < 5; i++) {
    if (labels[i].textContent !== text[i]) labels[i].textContent = text[i]
    const start = i === 0 ? 1.63 : complete[i - 1] + 0.09
    stops[i].classList.toggle('show-detail', i === focus)
    stops[i].classList.toggle('current', t >= start && t < complete[i])
    stops[i].classList.toggle('done', t >= complete[i])
    if (i > 0) progress += ease(t, start, arrivals[i])
  }
  journey.style.setProperty('--progress', progress * 25 + '%')
}

let clock = 0,
  running = false,
  animation = 0,
  last = 0,
  state = '',
  camera = null
const statusLine = $('.status')
const controls = {
  add: ['Add to library', '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-down"/></svg>'],
  pause: ['Pause', '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-pause"/></svg>'],
  resume: ['Resume', '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-play"/></svg>'],
  again: ['Replay', '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-replay"/></svg>'],
}
function control(next) {
  if (state === next) return
  state = next
  const [label, icon] = controls[next]
  action.innerHTML = label + ' ' + icon
  action.ariaLabel = label
  action.classList.toggle('playing', next === 'pause' || next === 'resume')
}
function unfreeze() {
  joinRow()
  if (selected) {
    selected.classList.remove('out')
    for (const prop of ['opacity', 'transform']) selected.style.removeProperty(prop)
    center()
  }
  demo.classList.remove('busy')
  row.classList.remove('still')
}
function reset() {
  cancelAnimationFrame(animation)
  running = false
  clock = 0
  camera = null
  unfreeze()
  statusLine.textContent = ''
  control('add')
}
function follow() {
  if (!camera) return
  const offset = camera.demoTop
  const p = ease(clock, 0.32, 1.94)
  const from = Math.max(offset + camera.selection - innerHeight, Math.min(offset - 20 * camera.ratio, camera.y))
  const to = offset + camera.height - innerHeight
  const top = camera.height <= innerHeight ? offset + (camera.height - innerHeight) / 2 : mix(from, to, p)
  const scroll = mix(camera.y, top, ease(clock - camera.started, 0, 0.42))
  if (Math.abs(scrollY - scroll) > 0.5) window.scrollTo({ top: scroll, behavior: 'instant' })
  if (clock >= Math.max(1.94, camera.started + 0.42)) camera = null
}
function tick(now) {
  if (!running) return
  clock = Math.min(endTime, clock + Math.min(0.085, Math.max(0, now - last) / 1000))
  last = now
  follow()
  paint(clock)
  if (clock < endTime) {
    animation = requestAnimationFrame(tick)
    return
  }
  unfreeze()
  running = false
  control('again')
  statusLine.textContent = title + ' is ready in Plex with English subtitles. End of example.'
}
function playFrom(seconds) {
  cancelAnimationFrame(animation)
  row.classList.add('still')
  demo.classList.add('busy')
  splitRow()
  clock = lessMotion ? endTime : seconds
  running = true
  const rect = demo.getBoundingClientRect()
  const ratio = rect.width / 1440
  const visible = rect.top >= 0 && rect.bottom <= innerHeight
  if (!visible && document.documentElement.scrollHeight > innerHeight + 8) {
    camera = {
      y: scrollY,
      started: clock,
      demoTop: rect.top + scrollY,
      ratio,
      height: rect.height,
      selection: selection.offsetHeight,
    }
    if (lessMotion) journey.scrollIntoView({ behavior: 'instant', block: 'nearest' })
  }
  control('pause')
  statusLine.textContent = 'Showing how arrtery adds ' + title + ' to Plex.'
  last = performance.now()
  tick(last)
}
function togglePlayback() {
  if (running) {
    running = false
    cancelAnimationFrame(animation)
    camera = null
    control('resume')
    statusLine.textContent = 'Example paused.'
  } else playFrom(state === 'resume' ? clock : 0)
}
action.onclick = togglePlayback
for (const event of ['wheel', 'touchstart', 'resize'])
  window.addEventListener(
    event,
    () => {
      camera = null
    },
    { passive: true },
  )
stops.forEach((button, i) => (button.onclick = () => playFrom([1.6, 2.95, 4.58, 6.35, 8.35][i])))
$('.run').onclick = (event) => {
  event.preventDefault()
  if (!running && state !== 'resume')
    demo.scrollIntoView({
      block: demo.offsetHeight > innerHeight ? 'start' : 'center',
      behavior: lessMotion ? 'instant' : 'smooth',
    })
  else goTo(journey)
  action.focus({ preventScroll: true })
}
select(pos)

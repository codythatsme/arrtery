import { $, all, lessMotion } from './common.js'

const bay = $('.patchbay')
const keys = all('.source', bay),
  wires = all('.signals use', bay)
const cards = all('.packets>g', bay),
  leds = all('.lamps circle', bay)
const jobs = keys.map(() => [])
const times = []
let lastTransfer = -Infinity
function send(i) {
  lastTransfer = performance.now()
  clearTimeout(times[i])
  jobs[i].forEach((job) => job.cancel())
  const group = i < 2 ? 'library' : 'sites'
  const label = $('[data-source="' + group + '"] dt')
  const active = (jobs[i] = [])
  function animate(el, frames, duration, delay = 0) {
    active.push(el.animate(frames, { duration, delay, fill: 'none' }))
  }
  animate(label, [{ color: '#b52517' }, { color: '#b52517', offset: 0.68 }, { color: 'var(--ink)' }], 1150)
  animate(
    leds[i],
    [{ fill: '#ea261d' }, { fill: '#ea261d', offset: 0.8 }, { fill: '#bdb6a5' }],
    850,
    lessMotion ? 0 : 1040,
  )
  if (lessMotion) return
  animate(keys[i], [{ translate: '0 -54%' }, { translate: '0 -48%', offset: 0.34 }, { translate: '0 -54%' }], 320)
  animate(
    wires[i],
    [
      { strokeDashoffset: 0.27, opacity: 1 },
      { strokeDashoffset: -0.95, opacity: 1 },
    ],
    1370,
  )
  $('animateMotion', cards[i]).beginElement()
  animate(cards[i], [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], 1240)
  animate($('.arrival', bay), [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], 590, 1080)
}
keys.forEach((button, i) => (button.onclick = () => send(i)))
if (!lessMotion) {
  function play() {
    times.forEach(clearTimeout)
    keys.forEach((_, i) => (times[i] = setTimeout(() => send(i), 200 + i * 675)))
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.intersectionRatio >= 0.6) play()
      else times.forEach(clearTimeout)
    },
    { threshold: 0.6 },
  )
  bay.onpointerenter = (e) => {
    if (e.pointerType === 'mouse' && performance.now() - lastTransfer > 5000) play()
  }
  observer.observe(bay)
}

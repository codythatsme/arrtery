import { $, lessMotion } from './common.js'
import { copyCommand } from './copy.js'

const section = $('#cli')
const sessions = JSON.parse($('#sessions').textContent)
const cmd = $('.command code', section)
const clearCopy = copyCommand(section)
const session = $('.session', section)
const json = $('.values', section)
const swap = $('.data-swap', section)
const choices = sessions.map(({ label }, i) => {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = () => loadExample(i)
  $('.topics', section).append(button)
  return button
})
function loadExample(i) {
  const example = sessions[i]
  clearCopy()
  choices.forEach((button, n) => (button.ariaPressed = String(i === n)))
  $('.query', session).textContent = example.ask
  cmd.replaceChildren()
  for (const word of example.command.split(' ')) {
    if (cmd.childNodes.length) cmd.append(' ')
    const arg = document.createElement('span')
    arg.textContent = word
    cmd.append(arg)
  }
  const result = $('.answer', session)
  result.replaceChildren()
  for (const [label, value, highlight] of example.rows) {
    const key = document.createElement('dt')
    const info = document.createElement('dd')
    key.textContent = label
    info.textContent = value
    if (highlight) info.className = 'highlight'
    result.append(key, info)
  }
  json.textContent = JSON.stringify(example.data, null, 2)
  json.scrollTop = 0
  if (!lessMotion) {
    $('.prompt-key', section).animate([{ translate: '0 0' }, { translate: '0 5%' }, { translate: '0 0' }], {
      duration: 230,
    })
    $('.transcript', section).animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 170 })
  }
}
swap.onclick = () => {
  const showData = json.hidden
  swap.ariaPressed = String(showData)
  session.hidden = showData
  json.hidden = !showData
  json.scrollTop = 0
  $('.data-label', swap).textContent = showData ? 'Session' : 'JSON'
}
loadExample(0)

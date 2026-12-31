import { $, lessMotion } from './common.js'

const section = $('#cli')
const sessions = JSON.parse($('#sessions').textContent)
const cmd = $('.command code', section)
const copy = $('.copy-command', section)
const originalIcon = copy.innerHTML
const session = $('.session', section)
const json = $('.values', section)
const swap = $('.data-swap', section)
const notice = $('.copy-status', section)
let copiedTimer
function clearCopy() {
  clearTimeout(copiedTimer)
  copy.innerHTML = originalIcon
  copy.ariaLabel = copy.title = 'Copy command'
  notice.textContent = ''
  copy.classList.remove('copied')
}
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
copy.onclick = async () => {
  const value = cmd.textContent
  let copied = false
  try {
    await navigator.clipboard.writeText(value)
    copied = true
  } catch {
    const sel = getSelection()
    const range = new Range()
    range.selectNodeContents(cmd)
    sel.removeAllRanges()
    sel.addRange(range)
    try {
      copied = document.execCommand('copy')
    } catch {}
    if (copied) sel.removeAllRanges()
  }
  if (cmd.textContent !== value) return
  clearCopy()
  const message = copied ? 'Copied' : 'Command selected'
  copy.innerHTML = copied
    ? '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-check"/></svg>'
    : '<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><use href="#icon-copy"/></svg>'
  copy.classList.toggle('copied', copied)
  copy.title = copy.ariaLabel = notice.textContent = message
  copiedTimer = setTimeout(clearCopy, 1900)
}
loadExample(0)

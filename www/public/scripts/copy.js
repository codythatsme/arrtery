import { $ } from './common.js'

export function copyCommand(section) {
  const cmd = $('.command code', section)
  const copy = $('.copy-command', section)
  const icon = $('use', copy)
  const label = copy.ariaLabel
  const notice = $('.copy-status', section)
  let copiedTimer
  function clearCopy() {
    clearTimeout(copiedTimer)
    icon.setAttribute('href', '#icon-copy')
    copy.ariaLabel = copy.title = label
    notice.textContent = ''
    copy.classList.remove('copied')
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
    if (copied) icon.setAttribute('href', '#icon-check')
    copy.classList.toggle('copied', copied)
    copy.title = copy.ariaLabel = notice.textContent = message
    copiedTimer = setTimeout(clearCopy, 1900)
  }
  return clearCopy
}

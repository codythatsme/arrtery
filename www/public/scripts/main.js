import './projector.js'
import './request.js'
import './imports.js'
import './cli.js'
import { $, all } from './common.js'
import { copyCommand } from './copy.js'

copyCommand($('.hero'))

for (const button of all('.station, .source, .machine')) button.disabled = false

if (!('commandForElement' in HTMLButtonElement.prototype)) {
  for (const button of all('[command="show-modal"]')) {
    button.onclick = () => document.getElementById(button.getAttribute('commandfor')).showModal()
  }
}

for (const button of all('.switcher [data-view]')) {
  button.onclick = () => {
    const view = button.dataset.view
    const radio = document.getElementById(view)
    if (radio.checked) return
    button.closest('dialog').close()
    radio.checked = true
    $('.glass[commandfor="full-' + view + '"]').focus({ preventScroll: true })
    const next = document.getElementById('full-' + view)
    next.showModal()
    $('[aria-pressed=true]', next).focus()
  }
}

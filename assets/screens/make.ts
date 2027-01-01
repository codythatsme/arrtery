// Refresh the README after ./dev ui.
import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
for (const [from, to] of [
  ['desktop-dark-overview', 'home'],
  ['phone-light-find-show-tvdb%3A8900044', 'ask'],
]) {
  copyFileSync(
    resolve(import.meta.dirname, '../../out/ui/browser-' + from + '.png'),
    resolve(import.meta.dirname, to + '.png'),
  )
}

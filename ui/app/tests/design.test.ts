import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const app = new URL('../', import.meta.url)
test('screens compose the design system without native controls, custom styles or primitive imports', () => {
  for (const folder of ['routes', 'features']) {
    for (const file of readdirSync(new URL(folder + '/', app), { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.tsx')) continue
      const source = readFileSync(new URL(folder + '/' + file, app), 'utf8').replace(
        /<\/?(?:html|head|body|noscript)\b/g,
        '',
      )
      assert.doesNotMatch(
        source,
        /(?:^|[\s(>])<[a-z][\w-]*[\s/>]|\b(?:style|className)\s*=|@radix-ui|lucide-react|import [^}]*\bLink\b[^}]*} from '@tanstack|\.css['"]/,
        file,
      )
    }
  }
})
test('colors and type weights are defined in the design tokens', () => {
  for (const file of readdirSync(new URL('design/', app))) {
    if (!file.endsWith('.css') || file === 'tokens.css') continue
    const source = readFileSync(new URL('design/' + file, app), 'utf8')
    assert.doesNotMatch(source, /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(|font-weight:\s*\d/i, file)
  }
})

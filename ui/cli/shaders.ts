import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'
import { parseWgsl, validate, writeGlsl } from 'naga-wasm'

// Compile both backends from the same WGSL. Only the requested backend
// ships to the page. Neither the translator nor its Wasm runs in the app.
export function shaders(): Plugin {
  return {
    name: 'arrtery-shaders',
    enforce: 'pre',
    load(id) {
      if (!/\.wgsl\?web(gpu|gl)$/.test(id)) return
      const dir = dirname(id)
      const files = readdirSync(dir)
        .filter(
          (file) => file.endsWith('.wgsl') && (!id.endsWith('?webgl') || !file.endsWith('-compute.wgsl')),
        )
        .sort()
      const source = files
        .map((file) => {
          const path = join(dir, file)
          this.addWatchFile(path)
          return readFileSync(path, 'utf8')
        })
        .join('\n')
      if (id.endsWith('?webgpu')) return 'export default ' + JSON.stringify(source)
      const stages: Record<string, unknown> = {}
      const module = parseWgsl(source)
      try {
        const info = validate(module)
        try {
          for (const [, kind, name] of source.matchAll(/@(vertex|fragment)\s+fn\s+(\w+)/g)) {
            const stage = kind as 'vertex' | 'fragment'
            const { code, reflection } = writeGlsl(module, info, {
              version: '300 es',
              stage,
              entryPoint: name!,
            })
            const images = Object.entries(reflection.textures).map(([key, value]) => [
              key,
              value.texture!.binding,
            ])
            stages[name!] = { code, images }
          }
        } finally {
          info.free()
        }
      } finally {
        module.free()
      }
      return 'export default ' + JSON.stringify(stages)
    },
  }
}

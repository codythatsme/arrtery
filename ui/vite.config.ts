import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { inferFullPath } from '@tanstack/router-generator'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { shaders } from './cli/shaders.ts'

// Public GET routes for the static shell. The only variable segments in our
// file routes are required parameters, e.g. /title/$id in React and /title/{id} in Blood.
let pages: string[] = []
function pagePath(path: string) {
  const page = path.replace(/\/$/, '')
  if (!/^(?:\/(?:[a-z0-9-]+|\$\w+))*$/.test(page) || /^\/(api|dev|plain|assets)(\/|$)/.test(page))
    throw new Error('Unsupported page path ' + path)
  return page.replace(/\$(\w+)/g, '{$1}')
}

export default defineConfig({
  plugins: [
    shaders(),
    tailwindcss(),
    tanstackStart({
      srcDirectory: 'app',
      spa: { enabled: true, prerender: { outputPath: '/index.html' } },
      router: {
        plugins: [
          {
            name: 'arrtery-pages',
            onRouteTreeChanged({ routeNodes }) {
              pages = [
                ...new Set(
                  routeNodes
                    .filter((node) => !node.isNonPath && node.routePath)
                    .map((node) => pagePath(inferFullPath(node)))
                    .filter(Boolean),
                ),
              ].sort()
            },
          },
        ],
      },
    }),
    {
      name: 'arrtery-page-list',
      applyToEnvironment: (env) => env.name === 'client',
      generateBundle() {
        if (!pages.length) throw new Error('Missing browser routes')
        this.emitFile({ type: 'asset', fileName: '.vite/pages.json', source: JSON.stringify(pages) })
      },
    },
    react(),
  ],
  build: {
    license: { fileName: '.vite/licenses.json' },
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules\/(?:react|react-dom|scheduler)\// },
            { name: 'schemas', test: /node_modules\/zod\// },
          ],
        },
      },
    },
  },
  server: { proxy: { '/api': 'http://127.0.0.1:4749' } },
})

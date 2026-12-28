import { createHashHistory, createRouter } from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { makeClient } from './api/client'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const client = makeClient()
  return createRouter({
    routeTree,
    history: typeof window === 'undefined' ? undefined : createHashHistory(),
    scrollRestoration: true,
    Wrap: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
}
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}

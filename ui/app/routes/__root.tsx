import { createRootRoute, HeadContent, Scripts, Outlet, ClientOnly } from '@tanstack/react-router'
import { Gate } from '../features/shell'
import { Link, Empty, Button, Startup } from '../design'
import styles from '../design/styles.css?url'
import icon from '../../../assets/icon.svg?url'
import touch from '../../../assets/icon-180.png?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'arrtery' },
    ],
    links: [
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', href: icon },
      { rel: 'apple-touch-icon', href: touch },
      { rel: 'manifest', href: '/app.webmanifest' },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <noscript>Enable JavaScript for the full interface.</noscript>
        <Scripts />
      </body>
    </html>
  ),
  component: () => (
    <ClientOnly fallback={<Startup />}>
      <Gate>
        <Outlet />
      </Gate>
    </ClientOnly>
  ),
  notFoundComponent: () => (
    <Empty title="Page not found">
      <Button asChild>
        <Link to="/">Go home</Link>
      </Button>
    </Empty>
  ),
  errorComponent: () => (
    <Empty title="Could not display this page">
      <Button onClick={() => location.reload()}>Reload app</Button>
    </Empty>
  ),
})

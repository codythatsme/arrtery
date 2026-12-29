import { createFileRoute } from '@tanstack/react-router'
import { DesignSystem } from '../design/catalogue'

export const Route = createFileRoute('/design-system')({ component: DesignSystem })

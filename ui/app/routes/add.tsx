import { createFileRoute } from '@tanstack/react-router'
import { Page, Panel } from '../design'
import { SearchTitles } from '../features/media'
export const Route = createFileRoute('/add')({
  component: () => (
    <Page narrow title="Add title">
      <Panel>
        <SearchTitles local={false} />
      </Panel>
    </Page>
  ),
})

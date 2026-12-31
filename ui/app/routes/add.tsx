import { createFileRoute } from '@tanstack/react-router'
import { Page, Panel } from '../design'
import { SearchTitles } from '../features/search'
import { useVisitState } from '../features/visit'
export const Route = createFileRoute('/add')({
  component: Add,
})
function Add() {
  const draft = useVisitState('')
  return (
    <Page narrow title="Add title">
      <Panel>
        <SearchTitles mode="add" draft={draft} />
      </Panel>
    </Page>
  )
}

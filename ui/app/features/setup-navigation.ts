import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { useWrite } from '../api/client'
import { Step, type ServerState } from '../api/schema'
import type { Stop } from './setup-status'
import type { SourceApp } from './import-review'

const pages = Step.options.filter((s) => s !== 'done')
const manual: Stop[] = [...pages, 'review']
const importing: Stop[] = [...pages, 'tracking', 'review']
type Position = { setupAt?: Stop; setupFrom?: Stop }

export function useSetupNavigation(state: ServerState, tracking: boolean, busy: boolean) {
  const { history } = useRouter()
  const client = useQueryClient()
  const steps = tracking ? importing : manual
  const server = state.setup === 'done' ? 'subtitles' : state.setup
  const [page, show] = useState<Stop>()
  const [last, reach] = useState<Stop>(server)
  const [returnTo, setReturn] = useState<Stop>()
  const [app, selectApp] = useState<SourceApp>()
  const advance = useWrite('POST setup/step', {}, undefined, false)
  const active = page && steps.includes(page) ? page : server
  const furthest = Math.max(steps.indexOf(last), steps.indexOf(server))
  const at = steps.indexOf(active)
  const destination = returnTo && steps.includes(returnTo) ? returnTo : undefined

  function visit(id: Stop, source?: SourceApp, editing = false) {
    if (id === 'owner' || id === active || !steps.includes(id)) return
    advance.reset()
    selectApp(source)
    setReturn(editing || source ? active : undefined)
    show(id)
    if (steps.indexOf(id) > furthest) reach(id)
    history.push(history.location.href, { ...history.location.state, setupAt: id, setupFrom: active })
  }

  useEffect(() => {
    if (!state.signed_in) return
    const position = history.location.state as Position
    if (position.setupAt !== active) {
      history.replace(history.location.href, {
        ...history.location.state,
        setupAt: active,
        setupFrom: undefined,
      })
    }
    return history.subscribe(({ location, action }) => {
      if (action.type === 'PUSH' || action.type === 'REPLACE') return
      const id = (location.state as Position).setupAt
      if (!id || id === 'owner' || !steps.includes(id) || steps.indexOf(id) > furthest || busy) return
      show(id)
      setReturn(undefined)
      selectApp(undefined)
      advance.reset()
    })
  }, [state.signed_in, history, furthest, busy, steps, active])

  async function next() {
    const id = destination ?? steps[at + 1]
    if (!id) return
    // Browsing completed steps must not roll back the resume point on the server.
    if (id !== 'tracking' && id !== 'review' && steps.indexOf(id) > steps.indexOf(server)) {
      try {
        await advance.mutateAsync({ at: id })
      } catch {
        return
      }
      client.setQueryData<ServerState>(['state', {}], (old) => old && { ...old, setup: id })
    }
    visit(id)
  }

  function back() {
    const id = destination ?? steps[at - 1]
    if (!id) return
    if ((history.location.state as Position).setupFrom === id) history.back()
    else visit(id)
  }
  return {
    steps,
    active,
    furthest,
    app,
    selectApp,
    visit,
    back,
    next,
    editing: !!destination,
    action: destination === 'review' ? 'Return to review' : undefined,
    error: advance.error,
  }
}

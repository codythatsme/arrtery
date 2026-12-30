import { useEffect, useState } from 'react'
import { useAction, send, sendWith } from '../api/client'
import { saveImports, loadImports, clearImports } from './import-storage'
import type { ImportPlan } from './import-review'

export const poll = (ticket: string) => send('POST setup/import', { action: 'poll', ticket })

export function useImportSession(signed: boolean) {
  const [stored] = useState(() => (signed ? loadImports() : []))
  const [restoring, setRestoring] = useState(stored.length > 0)
  const [plans, update] = useState<ImportPlan[]>([])
  const [message, say] = useState('')
  useEffect(() => {
    if (!stored.length) return
    let stopped = false
    const restore = async () => {
      const results = await Promise.allSettled(
        stored.map(async (plan) => ({ ...plan, preview: await poll(plan.choice.ticket) })),
      )
      if (stopped) return
      const restored = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value.preview.state === 'ready' ? [result.value] : [],
      )
      if (restored.length !== stored.length)
        say('Some previews could not be restored. Read them again before you finish setup.')
      else if (restored.some((p) => p.choice.links.length))
        say('Check the selected connections again. Custom addresses, folders and credentials weren’t saved.')
      update(restored)
      setRestoring(false)
    }
    void restore()
    return () => {
      stopped = true
    }
  }, [stored])
  useEffect(() => {
    if (!restoring) saveImports(plans)
  }, [restoring, plans])
  const discard = useAction(
    async (ticket: string) => {
      await send('POST setup/import', { action: 'discard', ticket })
      return ticket
    },
    (ticket) => {
      update((p) => p.filter((x) => x.choice.ticket !== ticket))
      apply.reset()
    },
    false,
  )
  const apply = useAction(
    (_: void, prompt) =>
      sendWith(prompt, 'POST setup/import', {
        action: 'apply',
        choices: plans.map((p) => p.choice),
      }),
    () => {
      clearImports()
      update([])
      say('')
    },
  )
  function change(plan: ImportPlan) {
    update((prev) =>
      prev.some((p) => p.app === plan.app)
        ? prev.map((p) => (p.app === plan.app ? plan : p))
        : [...prev, plan],
    )
    apply.reset()
  }
  return { plans, restoring, message, say, change, discard, apply }
}

export type ImportSession = ReturnType<typeof useImportSession>

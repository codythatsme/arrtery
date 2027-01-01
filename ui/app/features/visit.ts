import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from '@tanstack/react-router'

// Back restores this visit without writing a private search to the URL or browser storage.
export function useVisitState<T>(initial: T) {
  const entry = useLocation({ select: (location) => location.state.__TSR_key })
  const client = useQueryClient()
  const key = ['visit', entry]
  const [value, set] = useState(() => client.getQueryData<T>(key) ?? initial)
  function change(next: T) {
    set(next)
    client.setQueryData(key, next)
  }
  return [value, change] as const
}

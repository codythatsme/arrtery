import type { ServerState } from '../api/schema'
export function Setup({ state }: { state: ServerState }) {
  return state.setup
}

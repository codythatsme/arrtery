import { createContext, useContext, useEffect, useId } from 'react'
import type { Step } from '../api/schema'

export type Stop = Exclude<Step, 'done'> | 'tracking' | 'review'
export type FormStatus = 'error' | 'unsaved'
export const SetupStatus = createContext<((key: string, status?: FormStatus) => void) | undefined>(undefined)

// A step can have an unsaved parent form and an open connection editor at once.
export function useSetupStatus(problem: boolean, dirty: boolean) {
  const key = useId()
  const report = useContext(SetupStatus)
  useEffect(() => {
    if (!report || (!problem && !dirty)) return
    report(key, problem ? 'error' : 'unsaved')
    return () => report(key)
  }, [problem, dirty, report, key])
}

export type PrStatus = 'review' | 'approved' | 'changes' | 'draft' | 'merged' | 'closed'

export type Pr = { number: number; status: PrStatus }

export type Snapshot = {
  model: string
  dir: string
  branch: string | null
  /** The current branch's PR; null when there is none (or gh could not tell). */
  pr: Pr | null
  /** ms epoch of the last `gh pr view`; null until the branch has been looked up. */
  prCheckedAt: number | null
  /** Context window left, 0-100; null until the first response. */
  contextLeft: number | null
  /** Input tokens the last response was answered over; null until the first response. */
  contextTokens: number | null
  fiveHourLeft: number | null
  /** ms epoch */
  fiveHourResetsAt: number | null
  sevenDayLeft: number | null
  /** ms epoch when the snapshot was taken; the reset countdown is measured from it. */
  now: number
}

declare module 'claude-code' {
  interface PluginState {
    'powerline-status': {
      snap: Snapshot | null
      /** Types of the subagents in flight, oldest first. */
      agents: readonly string[]
    }
  }
}

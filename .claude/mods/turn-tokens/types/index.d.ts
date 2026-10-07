export type Counts = { requests: number; input: number; cacheRead: number; cacheCreation: number; output: number }

export type SubReport = Counts & { model: string; agents: number }

// What one turn.complete reported; `durationMs` is the turn's, the key ui.render matches TurnDuration on (within a tolerance)
export type Report = {
  durationMs: number
  mainModel: string | null
  main: Counts
  subs: SubReport[]
  // USD spent since the last report; null when the session reports no cost
  cost: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'turn-tokens': {
      // newest last, at most 200
      reports: Report[]
    }
  }
}

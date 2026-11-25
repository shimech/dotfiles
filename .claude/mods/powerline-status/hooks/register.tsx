import { atom, read, update } from 'claude-code'
import type { AgentStatus, EngineInterface, Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Pr, PrStatus, Snapshot } from '../types'

const snap = atom({ plugin: 'powerline-status', key: 'snap' } as const, null)
const agents = atom({ plugin: 'powerline-status', key: 'agents' } as const, [])

// Nerd Font glyphs
const ARROW = '\ue0b0'
const THIN_ARROW = '\ue0b1'
const ICON = {
  working: '\uf0e7',
  model: '✻',
  dir: '\uf07b',
  branch: '\ue0a0',
  pr: '\uf407',
  context: '\uf2db',
  clock: '\uf017',
  agents: '\u27f3',
}

// Iceberg (cocopon/iceberg.vim), the same values as .tmux.conf
const ICEBERG = {
  bg: '#161821',
  fg: '#c6c8d1',
  panel: '#2e313f',
  panelLight: '#3d425b',
  muted: '#6b7089',
  blue: '#84a0c6',
  cyan: '#89b8c2',
  green: '#b4be82',
  orange: '#e2a478',
  red: '#e27878',
  purple: '#a093c7',
}

type Colors = { bg: string; fg: string }

// calm while healthy; only what needs attention lights up
const LEVEL = {
  ok: { bg: ICEBERG.panel, fg: ICEBERG.green },
  warn: { bg: ICEBERG.orange, fg: ICEBERG.bg },
  low: { bg: ICEBERG.red, fg: ICEBERG.bg },
}

const PR: Record<PrStatus, Colors & { label: string }> = {
  review: { bg: ICEBERG.purple, fg: ICEBERG.bg, label: '' },
  approved: { bg: ICEBERG.green, fg: ICEBERG.bg, label: ' ✓' },
  changes: { bg: ICEBERG.red, fg: ICEBERG.bg, label: ' changes' },
  draft: { bg: ICEBERG.panel, fg: ICEBERG.muted, label: ' draft' },
  merged: { bg: ICEBERG.purple, fg: ICEBERG.bg, label: ' merged' },
  closed: { bg: ICEBERG.panel, fg: ICEBERG.muted, label: ' closed' },
}

const REFRESH_MS = 60_000
// gh goes over the network: look a PR up again only this often (or on a branch switch)
const PR_TTL_MS = 5 * 60_000
// in-process and cheap; the safety net behind SubagentStart/Stop
const AGENT_POLL_MS = 5_000
const IN_FLIGHT: ReadonlySet<AgentStatus> = new Set(['pending', 'running', 'waiting'])

type Measured = { context: SessionContextUsage; rateLimits: readonly SessionRateLimit[] }

type Segment = Colors & { key: string; text: string; priority: number }

const remaining = (used: number) => Math.max(0, Math.round(100 - used))

const fromUsage = (u: Measured) => {
  const five = u.rateLimits.find(r => r.kind === 'five_hour')
  const week = u.rateLimits.find(r => r.kind === 'seven_day')
  const resetsAt = five?.resetsAt === undefined ? NaN : Date.parse(five.resetsAt)

  return {
    contextLeft: u.context.percent === undefined ? null : remaining(u.context.percent),
    contextTokens: u.context.tokens ?? null,
    fiveHourLeft: five === undefined ? null : remaining(five.percentUsed),
    fiveHourResetsAt: Number.isNaN(resetsAt) ? null : resetsAt,
    sevenDayLeft: week === undefined ? null : remaining(week.percentUsed),
  }
}

// claude-opus-5-5 -> Opus 5.5; anything else as /model shows it
const prettyModel = (model: string) => {
  const hit = /claude-([a-z])([a-z]*)-(\d+)-(\d+)/.exec(model)
  if (hit === null) return model
  const [, head = '', rest = '', major = '', minor = ''] = hit

  return `${head.toUpperCase()}${rest} ${major}.${minor}`
}

// 123456 -> 123k, 1234567 -> 1.2M
const compact = (n: number) => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`

  return String(n)
}

const basename = (path: string) => path.split('/').filter(Boolean).pop() ?? '/'

const gitBranch = async ($: EngineInterface, cwd: string) => {
  try {
    const { exitCode, stdout } = await $.process.run(['git', 'branch', '--show-current'], { cwd, timeoutMs: 3000 })
    const branch = stdout.trim()

    return exitCode === 0 && branch !== '' ? branch : null
  } catch {
    return null
  }
}

type GhPr = { number: number; state: string; isDraft: boolean; reviewDecision: string }

const prStatus = (pr: GhPr): PrStatus => {
  if (pr.state === 'MERGED') return 'merged'
  if (pr.state === 'CLOSED') return 'closed'
  if (pr.isDraft) return 'draft'
  if (pr.reviewDecision === 'APPROVED') return 'approved'
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'changes'

  return 'review'
}

const fetchPr = async ($: EngineInterface, cwd: string): Promise<Pr | null> => {
  try {
    const { exitCode, stdout } = await $.process.run(
      ['gh', 'pr', 'view', '--json', 'number,state,isDraft,reviewDecision'],
      { cwd, timeoutMs: 10_000 },
    )
    if (exitCode !== 0) return null
    const pr = JSON.parse(stdout) as GhPr

    return typeof pr.number === 'number' ? { number: pr.number, status: prStatus(pr) } : null
  } catch {
    return null
  }
}

const refreshPr = async ($: EngineInterface, cwd: string, branch: string) => {
  const pr = await fetchPr($, cwd)
  const now = await $.clock.now()
  // dropped if the branch moved while gh was out
  await update($, snap, prev => (prev === null || prev.branch !== branch ? prev : { ...prev, pr, prCheckedAt: now }))
}

const refresh = async ($: EngineInterface, isTurnEnd = false) => {
  const [prev, model, cwd, usage, now] = await Promise.all([
    read($, snap),
    $.session.model(),
    $.session.cwd(),
    $.session.usage(),
    $.clock.now(),
  ])
  const branch = await gitBranch($, cwd)
  const isSameBranch = prev !== null && prev.branch === branch
  const value: Snapshot = {
    model: prettyModel(model),
    dir: basename(cwd),
    branch,
    pr: isSameBranch ? prev.pr : null,
    prCheckedAt: isSameBranch ? prev.prCheckedAt : null,
    ...fromUsage(usage),
    now,
  }
  await update($, snap, () => value)

  // a turn may have just opened the PR, so a branch without one is looked up after every turn
  const isPrStale =
    value.prCheckedAt === null || now - value.prCheckedAt >= PR_TTL_MS || (isTurnEnd && value.pr === null)
  if (branch !== null && isPrStale) {
    // off the dispatch: the turn does not wait on the network
    $.clock.after(0, () => refreshPr($, cwd, branch).catch(() => undefined))
  }
}

// the engine's own agent list, so an interrupted subagent never lingers on the row
const recount = async ($: EngineInterface) => {
  const [list, prev] = await Promise.all([$.agent.list(), read($, agents)])
  const types = list.filter(a => IN_FLIGHT.has(a.status)).map(a => a.type)
  // write only on a change, or every poll would redraw the row
  if (types.join('\n') !== prev.join('\n')) {
    await update($, agents, () => types)
  }
}

const level = (left: number) => (left > 50 ? LEVEL.ok : left > 20 ? LEVEL.warn : LEVEL.low)

const countdown = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes}m`

  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m`
}

const segments = (s: Snapshot, inFlight: readonly string[], isWorking: boolean): Segment[] => {
  const out: Segment[] = []
  if (isWorking) {
    out.push({ key: 'working', bg: ICEBERG.orange, fg: ICEBERG.bg, text: ICON.working, priority: 10 })
  }
  out.push({ key: 'model', bg: ICEBERG.blue, fg: ICEBERG.bg, text: `${ICON.model} ${s.model}`, priority: 9 })
  out.push({ key: 'dir', bg: ICEBERG.panelLight, fg: ICEBERG.fg, text: `${ICON.dir} ${s.dir}`, priority: 3 })
  if (s.branch !== null) {
    out.push({ key: 'branch', bg: ICEBERG.cyan, fg: ICEBERG.bg, text: `${ICON.branch} ${s.branch}`, priority: 5 })
  }
  if (s.pr !== null) {
    const { label, ...colors } = PR[s.pr.status]
    out.push({ key: 'pr', ...colors, text: `${ICON.pr} #${s.pr.number}${label}`, priority: 4 })
  }
  if (s.contextLeft !== null) {
    out.push({ key: 'context', ...level(s.contextLeft), text: `${ICON.context} ${s.contextTokens === null ? '' : `${compact(s.contextTokens)} `}${100 - s.contextLeft}%`, priority: 8 })
  }
  if (s.fiveHourLeft !== null) {
    const reset = s.fiveHourResetsAt === null ? '' : ` ↻${countdown(s.fiveHourResetsAt - s.now)}`
    out.push({ key: 'five', ...level(s.fiveHourLeft), text: `${ICON.clock} 5h ${s.fiveHourLeft}%${reset}`, priority: 7 })
  }
  // the weekly window only once it gets tight; always on, the row runs too long
  if (s.sevenDayLeft !== null && s.sevenDayLeft <= 50) {
    out.push({ key: 'week', ...level(s.sevenDayLeft), text: `7d ${s.sevenDayLeft}%`, priority: 2 })
  }
  const [first, ...rest] = inFlight
  if (first !== undefined) {
    const more = rest.length > 0 ? ` +${rest.length}` : ''
    out.push({ key: 'agents', bg: ICEBERG.purple, fg: ICEBERG.bg, text: `${ICON.agents} ${first}${more}`, priority: 6 })
  }

  return out
}

// padding on both sides + the arrow
const cells = (seg: Segment) => [...seg.text].length + 3

// drop the lowest-priority segments until the row fits
const fit = (segs: Segment[], columns: number) => {
  const kept = [...segs]
  while (kept.length > 1 && kept.reduce((sum, seg) => sum + cells(seg), 0) > columns) {
    const lowest = kept.reduce((min, seg) => (seg.priority < min.priority ? seg : min))
    kept.splice(kept.indexOf(lowest), 1)
  }

  return kept
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    // picks up /model and branch switches made outside a turn
    $.clock.every(REFRESH_MS, () => refresh($).catch(() => undefined))
    $.clock.every(AGENT_POLL_MS, () => recount($).catch(() => undefined))

    return result
  })

  on('classic.SubagentStart', async ($, e, next) => {
    const result = await next(e)
    await recount($)

    return result
  })

  on('classic.SubagentStop', async ($, e, next) => {
    const result = await next(e)
    // the stopping agent can still read as running here
    $.clock.after(500, () => recount($).catch(() => undefined))

    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($, true)

    return result
  })

  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, snap, prev => (prev === null ? prev : { ...prev, ...fromUsage(e), now }))

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snap)
    if (s === null || e.props.hasSurvey) {
      return next(e)
    }

    const inFlight = await read($, agents)
    const segs = fit(segments(s, inFlight, e.props.isWorking), e.props.bodyColumns)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box>
        {segs.flatMap((seg, i) => {
          const after = segs[i + 1]?.bg

          return [
            <Text key={seg.key} color={seg.fg} backgroundColor={seg.bg} bold>
              {` ${seg.text} `}
            </Text>,
            after === undefined ? (
              <Text key={`${seg.key}-arrow`} color={seg.bg}>
                {ARROW}
              </Text>
            ) : after === seg.bg ? (
              // same color on both sides: a solid arrow would vanish
              <Text key={`${seg.key}-arrow`} color={ICEBERG.muted} backgroundColor={seg.bg}>
                {THIN_ARROW}
              </Text>
            ) : (
              <Text key={`${seg.key}-arrow`} color={seg.bg} backgroundColor={after}>
                {ARROW}
              </Text>
            ),
          ]
        })}
      </Box>
    )
  })
}

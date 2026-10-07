import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Counts, Report, SubReport } from '../types'

type Sub = Counts & { agents: Set<string> }
type Usage = { input_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; output_tokens: number }

const MAX_REPORTS = 200
const reports = atom({ plugin: 'turn-tokens', key: 'reports' } as const, [])

const empty = (): Counts => ({ requests: 0, input: 0, cacheRead: 0, cacheCreation: 0, output: 0 })

const add = (to: Counts, usage: Usage) => {
  to.requests += 1
  to.input += usage.input_tokens
  to.cacheRead += usage.cache_read_input_tokens
  to.cacheCreation += usage.cache_creation_input_tokens
  to.output += usage.output_tokens
}

// Collected since the last report (a subagent may finish between turns)
let main: Counts = empty()
let mainModel: string | null = null
let subs = new Map<string, Sub>()
// The session's cost at the last report, or at the first turn
let baseline: number | null = null

const reset = () => {
  main = empty()
  mainModel = null
  subs = new Map()
}

const compact = (n: number) => {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`

  return `${(n / 1_000_000).toFixed(1)}M`
}

const modelName = (model: string) => /(opus|sonnet|haiku|fable)/.exec(model)?.[1] ?? model

const money = (usd: number) => (usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`)

const subReports = (): SubReport[] =>
  [...subs].map(([model, sub]) => ({
    model,
    agents: sub.agents.size,
    requests: sub.requests,
    input: sub.input,
    cacheRead: sub.cacheRead,
    cacheCreation: sub.cacheCreation,
    output: sub.output,
  }))

// Iceberg (cocopon/iceberg.vim), the same values as powerline-status
const ICEBERG = {
  fg: '#c6c8d1',
  muted: '#6b7089',
  blue: '#84a0c6',
  green: '#b4be82',
  orange: '#e2a478',
  red: '#e27878',
  purple: '#a093c7',
}

type Part = { text: string; color?: string; bold?: boolean }
type Cell = { text: string; color?: string; bold?: boolean }

const inTotal = (c: Counts) => c.input + c.cacheRead + c.cacheCreation

const cacheLevel = (pct: number) => (pct >= 80 ? ICEBERG.green : pct >= 50 ? ICEBERG.orange : ICEBERG.red)

const costLevel = (usd: number) => (usd < 0.1 ? ICEBERG.green : usd < 1 ? ICEBERG.orange : ICEBERG.red)

const bar = (pct: number) => {
  const filled = Math.min(5, Math.floor(pct / 20))

  return '▰'.repeat(filled) + '▱'.repeat(5 - filled)
}

const TOLERANCE_MS = 1000

export const formatDuration = (ms: number) => {
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return `${sec}s`
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`

  return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`
}

export const nearest = (list: Report[], ms: number): Report | undefined => {
  let best: Report | undefined
  let gap = Infinity
  for (const r of list) {
    const d = Math.abs(r.durationMs - ms)
    if (d <= TOLERANCE_MS && d <= gap) {
      best = r
      gap = d
    }
  }

  return best
}

const blank: Cell = { text: '' }

const countCells = (c: Counts, bold: boolean): Cell[] => {
  const total = inTotal(c)
  const pct = Math.round((c.cacheRead / total) * 100)
  const num = (text: string): Cell => ({ text, color: ICEBERG.fg, bold })

  return [
    num(String(c.requests)),
    num(compact(total)),
    total > 0 ? { text: `${bar(pct)} ${`${pct}%`.padStart(4)}`, color: cacheLevel(pct), bold } : blank,
    num(compact(c.output)),
  ]
}

const costCell = (usd: number | null, bold: boolean): Cell =>
  usd === null ? blank : { text: money(usd), color: costLevel(usd), bold }

const HEADER = ['', 'model', 'ag', 'req', 'in', 'cache', 'out', 'cost']
// kind, model: left; cache: left (its bar is fixed width); the rest: right
const LEFT = new Set([0, 1, 5])

// Display width of every row is the same; each of ▰▱✻─│╭╮╰╯ is 1 column
export const table = (r: Report, word: string, ms: number): Part[][] => {
  const body: Cell[][] = []
  const withCost = r.subs.length > 0
  if (r.main.requests > 0) {
    body.push([
      { text: 'main', color: ICEBERG.blue, bold: true },
      { text: modelName(r.mainModel ?? '?'), color: ICEBERG.blue, bold: true },
      { text: '-', color: ICEBERG.fg },
      ...countCells(r.main, false),
      withCost ? blank : costCell(r.cost, false),
    ])
  }
  for (const sub of r.subs) {
    body.push([
      { text: 'sub', color: ICEBERG.purple, bold: true },
      { text: modelName(sub.model), color: ICEBERG.purple, bold: true },
      { text: String(sub.agents), color: ICEBERG.fg },
      ...countCells(sub, false),
      blank,
    ])
  }
  if (withCost) {
    const sum = [r.main, ...r.subs].reduce(
      (acc, c) => ({
        requests: acc.requests + c.requests,
        input: acc.input + c.input,
        cacheRead: acc.cacheRead + c.cacheRead,
        cacheCreation: acc.cacheCreation + c.cacheCreation,
        output: acc.output + c.output,
      }),
      empty(),
    )
    body.push([
      { text: 'total', color: ICEBERG.fg, bold: true },
      blank,
      blank,
      ...countCells(sum, true),
      costCell(r.cost, true),
    ])
  }

  const showCost = body.some(row => (row[7]?.text ?? '') !== '')
  const cols = showCost ? 8 : 7
  const header: Cell[] = HEADER.slice(0, cols).map(text => ({ text, color: ICEBERG.muted }))
  const grid = [header, ...body.map(row => row.slice(0, cols))]
  const widths = Array.from({ length: cols }, (_, i) => Math.max(...grid.map(row => [...(row[i]?.text ?? '')].length)))

  const title = ` ✻ ${word} ${formatDuration(ms)} `
  const titleWidth = [...title].length
  const inner = Math.max(
    widths.reduce((a, w) => a + w, 0) + 2 * (cols - 1) + 2,
    titleWidth,
  )
  const edge = (text: string): Part => ({ text, color: ICEBERG.muted })

  const lines: Part[][] = [
    [
      { text: '  ' },
      edge('╭'),
      { text: ' ✻', color: ICEBERG.orange },
      { text: ` ${word} ${formatDuration(ms)} `, color: ICEBERG.fg },
      edge('─'.repeat(inner - titleWidth) + '╮'),
    ],
  ]
  for (const row of grid) {
    const parts: Part[] = [{ text: '  ' }, edge('│ ')]
    let used = 0
    row.forEach((cell, i) => {
      const w = widths[i] ?? 0
      const pad = ' '.repeat(w - [...cell.text].length)
      const sep = i === 0 ? '' : '  '
      used += sep.length + w
      const { text, ...style } = cell
      parts.push({ text: sep })
      if (LEFT.has(i)) parts.push({ text, ...style }, { text: pad })
      else parts.push({ text: pad }, { text, ...style })
    })
    parts.push({ text: ' '.repeat(inner - 2 - used) }, edge(' │'))
    lines.push(parts)
  }
  lines.push([{ text: '  ' }, edge(`╰${'─'.repeat(inner)}╯`)])

  return lines
}

const cost = async ($: EngineInterface) => {
  try {
    return (await $.session.usage()).cost?.usd ?? null
  } catch {
    return null
  }
}

export const register: Register = on => {
  on('turn.start', async ($, e, next) => {
    const started = await next(e)
    if (baseline === null) baseline = await cost($)

    return started
  })

  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    if (r.usage !== null) {
      if (e.agentId === undefined) {
        add(main, r.usage)
        mainModel = e.model
      } else {
        const sub = subs.get(e.model) ?? { ...empty(), agents: new Set<string>() }
        add(sub, r.usage)
        sub.agents.add(e.agentId)
        subs.set(e.model, sub)
      }
    }

    return r
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done
    if (main.requests === 0 && subs.size === 0) return done

    const now = await cost($)
    const spent = now !== null && baseline !== null ? Math.max(0, now - baseline) : null
    const data = { mainModel, main, subs: subReports(), cost: spent }
    baseline = now
    reset()
    await update($, reports, prev => [...(prev ?? []), { durationMs: e.durationMs, ...data }].slice(-MAX_REPORTS))

    return done
  })

  // The line that closes every main turn; the report is matched by duration since turn.complete's text is not redrawable
  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    // read subscribes the line, so a report stored after it was drawn redraws it
    const found = nearest(await read($, reports), e.props.durationMs)
    if (found === undefined) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    if (Box === undefined || Text === undefined) return next(e)

    return (
      <Box flexDirection="column">
        {table(found, e.props.word, e.props.durationMs).map((parts, row) => (
          <Text key={`row-${row}`} wrap="truncate-end">
            {parts.map((part, i) => (
              <Text key={`part-${i}`} {...(part.color === undefined ? {} : { color: part.color })} {...(part.bold ? { bold: true } : {})}>
                {part.text}
              </Text>
            ))}
          </Text>
        ))}
      </Box>
    )
  })
}

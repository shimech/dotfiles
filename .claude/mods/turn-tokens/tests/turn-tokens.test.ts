import type { HookStream, On, TurnStepChunk, TurnStepInput, TurnStepResult } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, test } from 'claude-code/testing'

import { formatDuration } from '../hooks/register'

const start = { cwd: '/Users/me/works/dotfiles', surface: 'terminal', isInteractive: true } as const

type U = { i: number; r: number; c: number; o: number }

// Each request answers with the next usage queued for it (null: the response carried none)
const engine = (on: On, costs: (number | null)[] = []) => {
  const queue: (U | null)[] = []
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.usage', () => {
    const usd = costs.shift()

    return { value: { startedAt: 0, rateLimits: [], ...(usd === null || usd === undefined ? {} : { cost: { usd } }) } } as never
  })
  on('turn.step', async function* (_$, e) {
    const u = queue.shift() ?? null

    return {
      turnId: e.turnId,
      index: e.index,
      answer: '',
      toolUses: [],
      stopReason: 'end_turn' as const,
      usage:
        u === null
          ? null
          : {
              model: e.model,
              input_tokens: u.i,
              cache_read_input_tokens: u.r,
              cache_creation_input_tokens: u.c,
              output_tokens: u.o,
            },
    }
  })
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  // what the engine draws itself
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['engine-own'] }) as never)

  return queue
}

let n = 0
// The test engine's types leave out turn.step, a streaming call the engine does serve
const step = async (engine: Engine, model: string, agentId?: string) => {
  n += 1
  const { turn } = engine as unknown as { turn: { step: (input: TurnStepInput) => HookStream<TurnStepChunk, TurnStepResult> } }
  const stream = turn.step({ turnId: 't1', index: n, model, messageCount: 1, ...(agentId === undefined ? {} : { agentId }) })
  for await (const _chunk of stream);
}

const done = (answer: string, agentId?: string, durationMs = 3000) => ({
  answer,
  durationMs,
  isAborted: false,
  turnId: 't1',
  reason: 'answer' as const,
  ...(agentId === undefined ? {} : { agentId }),
})

type Node = { type?: string; props?: { color?: string; backgroundColor?: string; children?: unknown }; children?: unknown }
const kids = (n: Node): unknown[] => {
  const c = n.children ?? n.props?.children

  return c === undefined ? [] : Array.isArray(c) ? c.flat(Infinity) : [c]
}
// every Text of the tree in order, with its string content
const texts = (n: unknown): { text: string; color?: string; bg?: string }[] => {
  if (typeof n !== 'object' || n === null) return []
  const node = n as Node
  const own = kids(node)
  if (node.type === 'Text') {
    const text = own.filter((c): c is string => typeof c === 'string').join('')
    if (text !== '') return [{ text, ...(node.props?.color === undefined ? {} : { color: node.props.color }), ...(node.props?.backgroundColor === undefined ? {} : { bg: node.props.backgroundColor }) }]
  }

  return own.flatMap(texts)
}
const rowsOf = (n: unknown): string[] => kids(n as Node).map(row => texts(row).map(t => t.text).join(''))
const draw = (engine: Engine, durationMs = 3000, word = 'Baked') =>
  engine.ui.render({
    surface: 'terminal',
    component: 'TurnDuration',
    requestId: 'r1',
    props: { word, durationMs },
  } as never)

const ENGINE_OWN = [{ text: 'engine-own' }]

const turn = async ($: Engine, on: On, costs: (number | null)[], pushes: (U | null)[], model = 'claude-opus-4-7') => {
  const q = engine(on, costs)
  await $.session.start(start)
  q.push(...pushes)
  await $.turn.start({ text: 'go', turnId: 't1' })
  for (let i = 0; i < pushes.length; i++) await step($, model)
  await $.turn.complete(done('hi'))
}

describe('turn-tokens', () => {
  test('turn.complete returns done unchanged', async ($, on) => {
    const q = engine(on)
    await $.session.start(start)
    q.push({ i: 1, r: 0, c: 0, o: 1 })
    await step($, 'claude-opus-4-7')

    expect(await $.turn.complete(done('hi'))).toEqual({ text: 'hi' })
  })

  test('draws a main-only turn as header + main row, with cost on the main row', async ($, on) => {
    await turn($, on, [0, 0.05], [{ i: 1000, r: 8000, c: 1000, o: 500 }, { i: 0, r: 2000, c: 0, o: 1800 }])
    const rows = rowsOf(await draw($))
    expect(rows).toHaveLength(4)
    expect(rows[0]?.startsWith('  ╭ ✻ Baked 3s ─')).toBe(true)
    expect(rows[0]?.endsWith('╮')).toBe(true)
    expect(rows[1]).toMatch(/^ {2}│ +model +ag +req +in +cache +out +cost │$/)
    const row = rows[2] ?? ''
    expect(row).toMatch(/^ {2}│ main +opus +- +2 +12\.0k +▰▰▰▰▱ +83% +2\.3k +\$0\.05 │$/)
    expect(rows[3]?.startsWith('  ╰─')).toBe(true)
    expect(rows.some(r => r.includes('total'))).toBe(false)
  })

  test('all rows (borders included) have the same display width', async ($, on) => {
    const q = engine(on, [0, 0.42])
    await $.session.start(start)
    await $.turn.start({ text: 'go', turnId: 't1' })
    q.push({ i: 100, r: 0, c: 0, o: 10 }, { i: 20, r: 80, c: 0, o: 5 }, { i: 5, r: 5, c: 0, o: 1 })
    await step($, 'claude-opus-4-7')
    await step($, 'claude-sonnet-5', 'a1')
    await step($, 'claude-haiku-4', 'a3')
    await $.turn.complete(done('hi', undefined, 123_000))
    const rows = rowsOf(await draw($, 123_000))
    expect(rows).toHaveLength(7)
    expect(new Set(rows.map(r => [...r].length)).size).toBe(1)
    expect(rows[0]).toContain('✻ Baked 2m 3s ')
  })

  test('draws subagents per model and a total row with the sums', async ($, on) => {
    const q = engine(on, [0, 0.42])
    await $.session.start(start)
    await $.turn.start({ text: 'go', turnId: 't1' })
    q.push({ i: 100, r: 0, c: 0, o: 10 }, null, { i: 20, r: 80, c: 0, o: 5 }, { i: 10, r: 0, c: 0, o: 5 }, { i: 5, r: 5, c: 0, o: 1 })
    await step($, 'claude-opus-4-7')
    await step($, 'claude-opus-4-7')
    await step($, 'claude-sonnet-5', 'a1')
    await step($, 'claude-sonnet-5', 'a2')
    await step($, 'claude-haiku-4', 'a3')
    await $.turn.complete(done('hi'))

    const rows = rowsOf(await draw($))
    expect(rows).toHaveLength(7)
    expect(rows[2]).toMatch(/│ main +opus +- +1 +100 +▱▱▱▱▱ +0% +10 +│$/)
    expect(rows[3]).toMatch(/│ sub +sonnet +2 +2 +110 +▰▰▰▱▱ +73% +10 +│$/)
    expect(rows[4]).toMatch(/│ sub +haiku +1 +1 +10 +▰▰▱▱▱ +50% +1 +│$/)
    // 4 req; in 100+110+10; cacheRead 0+80+5=85 of 220
    expect(rows[5]).toMatch(/│ total +4 +220 +▰▱▱▱▱ +39% +21 +\$0\.42 │$/)
    // cost only on the total row
    expect(rows.filter(r => r.includes('$'))).toHaveLength(1)
  })

  test('carries a subagent that finished outside the turn into the next report, then resets', async ($, on) => {
    const q = engine(on)
    await $.session.start(start)
    q.push({ i: 1, r: 0, c: 0, o: 1 }, { i: 2, r: 0, c: 0, o: 2 })
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 'claude-sonnet-5', 'late')
    await $.turn.start({ text: 'next', turnId: 't2' })
    await step($, 'claude-opus-4-7')
    await $.turn.complete(done('hi', undefined, 10_000))

    const rows = rowsOf(await draw($, 10_000))
    expect(rows).toHaveLength(6)
    expect(rows[3]).toMatch(/sub +sonnet +1/)

    // nothing left to report
    await $.turn.complete(done('hi', undefined, 60_000))
    expect(texts(await draw($, 60_000))).toEqual(ENGINE_OWN)
  })

  test('shows the cost since the last report', async ($, on) => {
    const q = engine(on, [1.0, 1.42, 1.425])
    await $.session.start(start)
    q.push({ i: 1, r: 0, c: 0, o: 1 }, { i: 1, r: 0, c: 0, o: 1 })
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 'claude-opus-4-7')
    await $.turn.complete(done('hi', undefined, 5000))
    expect(rowsOf(await draw($, 5000))[2]).toContain('$0.42')

    await step($, 'claude-opus-4-7')
    await $.turn.complete(done('hi', undefined, 20_000))
    expect(rowsOf(await draw($, 20_000))[2]).toContain('<$0.01')
  })

  test('drops the cost column when none is available', async ($, on) => {
    await turn($, on, [null, null], [{ i: 1, r: 0, c: 0, o: 1 }])
    const rows = rowsOf(await draw($))
    expect(rows.join('')).not.toContain('$')
    expect(rows[1]).not.toContain('cost')
    expect(rows[2]).toMatch(/│ main +opus +- +1 +1 +▱▱▱▱▱ +0% +1 │$/)
  })

  test('stores nothing for a subagent turn or when nothing was counted', async ($, on) => {
    const q = engine(on)
    await $.session.start(start)
    await $.turn.complete(done('hi'))
    expect(texts(await draw($))).toEqual(ENGINE_OWN)

    q.push({ i: 1, r: 0, c: 0, o: 1 })
    await step($, 'claude-opus-4-7')
    expect(await $.turn.complete(done('report', 'a1', 7000))).toEqual({ text: 'report' })
    expect(texts(await draw($, 7000))).toEqual(ENGINE_OWN)
    // the main turn still reports what it counted
    await $.turn.complete(done('hi'))
    expect(rowsOf(await draw($))).toHaveLength(4)
  })

  describe('TurnDuration matching', () => {
    test('draws within 1000ms and falls back to next(e) beyond', async ($, on) => {
      await turn($, on, [], [{ i: 1, r: 0, c: 0, o: 1 }])
      expect(rowsOf(await draw($, 3900))).toHaveLength(4)
      expect(rowsOf(await draw($, 2000))).toHaveLength(4)
      expect(texts(await draw($, 4001))).toEqual(ENGINE_OWN)
      expect(texts(await draw($, 1999))).toEqual(ENGINE_OWN)
    })

    test('picks the nearest report', async ($, on) => {
      const q = engine(on)
      await $.session.start(start)
      q.push({ i: 1, r: 0, c: 0, o: 1 }, { i: 1, r: 0, c: 0, o: 2 })
      await step($, 'claude-opus-4-7')
      await $.turn.complete(done('a', undefined, 3000))
      await step($, 'claude-opus-4-7')
      await $.turn.complete(done('b', undefined, 3600))
      expect(rowsOf(await draw($, 3500))[2]).toMatch(/ 2 │$/)
      expect(rowsOf(await draw($, 3100))[2]).toMatch(/ 1 │$/)
    })

    test('returns next(e) with no report', async ($, on) => {
      engine(on)
      await $.session.start(start)
      expect(texts(await draw($))).toEqual(ENGINE_OWN)
    })
  })

  test('formats durations like the engine', () => {
    expect(formatDuration(3000)).toBe('3s')
    expect(formatDuration(64_000)).toBe('1m 4s')
    expect(formatDuration(3_720_000)).toBe('1h 2m')
  })

  test('draws the duration with the given word', async ($, on) => {
    await turn($, on, [], [{ i: 1, r: 0, c: 0, o: 1 }])
    expect(rowsOf(await draw($, 3000, 'Sauteed'))[0]).toContain('╭ ✻ Sauteed 3s ─')
  })

  for (const [name, usd, want] of [
    ['green under $0.10', 0.09, '#b4be82'],
    ['orange from $0.10', 0.1, '#e2a478'],
    ['orange just under $1', 0.99, '#e2a478'],
    ['red from $1', 1, '#e27878'],
  ] as const) {
    test(`cost colour: ${name}`, async ($, on) => {
      await turn($, on, [0, usd], [{ i: 1, r: 0, c: 0, o: 1 }])
      const seg = texts(await draw($)).find(t => t.text.includes('$'))
      expect({ color: seg?.color, bg: seg?.bg }).toEqual({ color: want })
    })
  }

  for (const [name, push, want] of [
    ['green from 80%', { i: 100, r: 900, c: 0, o: 1 }, '#b4be82'],
    ['orange from 50%', { i: 500, r: 500, c: 0, o: 1 }, '#e2a478'],
    ['red under 50%', { i: 900, r: 100, c: 0, o: 1 }, '#e27878'],
  ] as const) {
    test(`cache colour: ${name}`, async ($, on) => {
      await turn($, on, [], [push])
      const seg = texts(await draw($)).find(t => t.text.includes('%'))
      expect(seg?.color).toBe(want)
    })
  }

  test('leaves the cache cell blank when in is 0', async ($, on) => {
    await turn($, on, [], [{ i: 0, r: 0, c: 0, o: 7 }])
    const row = rowsOf(await draw($))[2] ?? ''
    expect(row).toMatch(/ 7 │$/)
    expect(row).not.toContain('%')
    expect(row).not.toContain('▰')
  })

  test('with main at 0 requests there is no main row', async ($, on) => {
    const q = engine(on)
    await $.session.start(start)
    q.push({ i: 5, r: 5, c: 0, o: 1 })
    await $.turn.start({ text: 'go', turnId: 't1' })
    await step($, 'claude-sonnet-5', 'a1')
    await $.turn.complete(done('hi'))

    const rows = rowsOf(await draw($))
    expect(rows.join('')).not.toContain('main')
    expect(rows[2]).toMatch(/│ sub +sonnet +1 /)
    expect(rows[3]).toMatch(/│ total /)
  })
})

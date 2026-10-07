import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, mock, test } from 'claude-code/testing'

const NOW = Date.parse('2026-10-07T02:47:00Z')

// The first 24 bytes of a 1334 x 140 PNG
const PNG_HEAD = 'iVBORw0KGgoAAAANSUhEUgAABTYAAACM'

const ANSWER = ['Here is the flow:', '', '```mermaid', 'flowchart LR', '  A --> B', '```', ''].join('\n')

const start = { cwd: '/Users/me/works/dotfiles', surface: 'terminal', isInteractive: true } as const

const turn = (answer: string, agentId?: string) => ({
  answer,
  durationMs: 1,
  isAborted: false,
  turnId: 't1',
  reason: 'answer' as const,
  ...(agentId === undefined ? {} : { agentId }),
})

const paneProps = (bodyColumns: number, bodyRows: number) => ({
  title: 'Mermaid',
  isFocused: false,
  bodyColumns,
  placement: 'dock' as const,
  scroll: { offset: 0, bodyRows },
  view: {},
})

const answerEngine = (on: On, exitCode = 0) => {
  const clock = mock.clock(on, { now: NOW })
  const runs: string[][] = []
  const opened: string[] = []
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('tool.register', ($, e) => ({ value: { tool: `mcp__mermaid-pane__${e.name}` } }))
  on('env.get', () => ({ value: '/tmp/me/' }))
  on('fs.write', () => ({ value: undefined }))
  on('fs.read', () => ({ value: { base64: PNG_HEAD } }))
  on('ui.open', ($, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('process.run', ($, e) => {
    runs.push([...e.argv])

    return {
      value: {
        exitCode,
        stdout: '',
        stderr: exitCode === 0 ? '' : 'Error: Parse error on line 2',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  return { clock, runs, opened }
}

const mountPane = ($: Engine, surface: 'terminal' | 'desktop' = 'terminal') =>
  $.ui.mount({ plugin: 'mermaid-pane', surface, component: 'Pane', requestId: 'mermaid', props: paneProps(60, 30) })

describe('mermaid-pane', () => {
  test('adds the diagram instruction last in the system prompt', async ($, on) => {
    on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'shared' as const }] }))

    const composed = await $.prompt.compose({
      model: 'claude-opus-5-5',
      promptModel: 'claude-opus-5-5',
      surfaces: ['terminal'],
      tools: [],
      outputStyle: null,
      traits: [],
    })

    expect(composed.sections.map(section => section.id)).toEqual(['base', 'mermaid-pane:diagrams'])
  })

  test('renders a reply mermaid block with mmdc and draws it in the pane', async ($, on) => {
    const { clock, runs, opened } = answerEngine(on)
    await $.session.start(start)

    await $.turn.complete(turn(ANSWER))
    await clock.advance(1)

    expect(opened).toEqual(['mermaid'])
    expect(runs).toHaveLength(1)
    expect(runs[0]?.slice(0, 5)).toEqual(['mise', 'exec', 'npm:@mermaid-js/mermaid-cli@11', '--', 'mmdc'])
    expect(runs[0]).toContain('/tmp/me/claude-mermaid-pane/theme.json')

    const ui = await mountPane($)
    expect(await ui.find({ type: 'Image' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '1/1' })).toBeDefined()
  })

  test('renders the same block once', async ($, on) => {
    const { clock, runs } = answerEngine(on)
    await $.session.start(start)

    await $.turn.complete(turn(ANSWER))
    await clock.advance(1)
    await $.turn.complete(turn(ANSWER))
    await clock.advance(1)

    expect(runs).toHaveLength(1)
  })

  test('ignores subagent replies and replies without mermaid', async ($, on) => {
    const { clock, runs, opened } = answerEngine(on)
    await $.session.start(start)

    await $.turn.complete(turn(ANSWER, 'agent-1'))
    await $.turn.complete(turn('No diagram here.\n```ts\nconst a = 1\n```'))
    await clock.advance(1)

    expect(runs).toHaveLength(0)
    expect(opened).toHaveLength(0)
  })

  test('shows the mmdc error and the source when rendering fails', async ($, on) => {
    const { clock } = answerEngine(on, 1)
    await $.session.start(start)

    await $.turn.complete(turn(ANSWER))
    await clock.advance(1)

    const ui = await mountPane($)
    expect(await ui.find({ type: 'Text', text: /Parse error on line 2/ })).toBeDefined()
    expect(await ui.find({ type: 'Image' })).toBeUndefined()
  })

  test('shows the source instead of a picture outside the terminal', async ($, on) => {
    const { clock } = answerEngine(on)
    await $.session.start(start)

    await $.turn.complete(turn(ANSWER))
    await clock.advance(1)

    const ui = await mountPane($, 'desktop')
    expect(await ui.find({ type: 'Code' })).toBeDefined()
  })

  test('the preview tool converts an SVG and draws it in the pane', async ($, on) => {
    const { runs, opened } = answerEngine(on)
    await $.session.start(start)

    const shown = await $.tool.call({ tool: 'mcp__mermaid-pane__preview', path: '/Users/me/layout.svg' })

    expect(shown.isError).toBeUndefined()
    expect(runs[0]?.[0]).toBe('rsvg-convert')
    expect(runs[0]).toContain('/Users/me/layout.svg')
    expect(opened).toEqual(['mermaid'])

    const ui = await mountPane($)
    expect(await ui.find({ type: 'Image' })).toBeDefined()
  })

  test('the preview tool refuses a relative path', async ($, on) => {
    const { runs } = answerEngine(on)
    await $.session.start(start)

    const shown = await $.tool.call({ tool: 'mcp__mermaid-pane__preview', path: 'layout.svg' })

    expect(shown.isError).toBe(true)
    expect(runs).toHaveLength(0)
  })

  test('says what the pane is for before the first diagram', async ($, on) => {
    answerEngine(on)
    await $.session.start(start)

    const ui = await mountPane($)
    expect(await ui.find({ type: 'Text', text: /No diagrams yet/ })).toBeDefined()
  })
})

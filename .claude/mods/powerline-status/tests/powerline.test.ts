import type { AgentInfo, On } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

const SURFACES = ['terminal', 'desktop'] as const

const NOW = Date.parse('2026-10-07T02:47:00Z')

const props = (bodyColumns: number, isWorking = false) => ({
  hasSurvey: false,
  isWorking,
  maxRows: 10,
  bodyColumns,
  scroll: { offset: 0, bodyRows: 10 },
  view: {},
})

const ran = (exitCode: number, stdout: string) => ({
  value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

const answerSession = (on: On, ghPr: object | null = null, fleet: AgentInfo[] = []) => {
  const clock = mock.clock(on, { now: NOW })
  on('agent.list', () => ({ value: fleet.map(a => ({ ...a })) }))
  on('classic.SubagentStart', () => ({}))
  on('classic.SubagentStop', () => ({}))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.measure', ($, e) => ({ changed: e.changed }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('session.cwd', () => ({ value: '/Users/me/works/dotfiles' }))
  on('session.usage', () => ({
    value: {
      startedAt: NOW,
      context: { tokens: 38_000, window: 100_000, percent: 38 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 29, resetsAt: '2026-10-07T05:00:00Z' },
        { kind: 'seven_day', percentUsed: 70 },
      ],
    },
  }))
  on('process.run', ($, e) => {
    if (e.argv[0] !== 'gh') return ran(0, 'main\n')

    return ghPr === null ? ran(1, '') : ran(0, JSON.stringify(ghPr))
  })

  return clock
}

const start = { cwd: '/Users/me/works/dotfiles', surface: 'terminal', isInteractive: true } as const

// keys are not kept on Text, so segments are found by what they show
const shown = (text: string | RegExp) => ({ type: 'Text', text }) as const

describe('powerline-status', () => {
  for (const surface of SURFACES) {
    test(`draws the segments as remaining budget (${surface})`, async ($, on) => {
      answerSession(on)
      await $.session.start(start)

      const ui = await $.ui.mount({ plugin: 'powerline-status', surface, component: 'AbovePrompt', props: props(200) })

      expect(await ui.find(shown(' ✻ Opus 5.5 '))).toBeDefined()
      expect(await ui.find(shown(/dotfiles/))).toBeDefined()
      expect(await ui.find(shown(/main/))).toBeDefined()
      expect(await ui.find(shown(/ 38k 38% /))).toBeDefined()
      expect(await ui.find(shown(/5h 71% ↻2h13m/))).toBeDefined()
      expect(await ui.find(shown(/7d 30%/))).toBeDefined()
      expect(await ui.find(shown(/\uf0e7/))).toBeUndefined()
      // 62% and 71% share a color: the thin separator keeps the boundary visible
      expect(await ui.find(shown('\ue0b1'))).toBeDefined()
    })

    test(`drops low-priority segments when narrow (${surface})`, async ($, on) => {
      answerSession(on)
      await $.session.start(start)

      const ui = await $.ui.mount({ plugin: 'powerline-status', surface, component: 'AbovePrompt', props: props(40, true) })

      expect(await ui.find(shown(/\uf0e7/))).toBeDefined()
      expect(await ui.find(shown(/Opus 5\.5/))).toBeDefined()
      expect(await ui.find(shown(/ 38% /))).toBeDefined()
      expect(await ui.find(shown(/7d/))).toBeUndefined()
      expect(await ui.find(shown(/dotfiles/))).toBeUndefined()
    })
  }

  test('session.measure updates the context segment', async ($, on) => {
    answerSession(on)
    await $.session.start(start)
    await $.session.measure({
      context: { tokens: 85_000, window: 100_000, percent: 85 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 29, resetsAt: '2026-10-07T05:00:00Z' }],
      changed: ['context'],
    })

    const ui = await $.ui.mount({ plugin: 'powerline-status', surface: 'terminal', component: 'AbovePrompt', props: props(200) })

    expect(await ui.find(shown(/ 85k 85% /))).toBeDefined()
    expect(await ui.find(shown(/7d/))).toBeUndefined()
  })

  test('shows the branch PR with its review state once gh answers', async ($, on) => {
    const clock = answerSession(on, { number: 123, state: 'OPEN', isDraft: false, reviewDecision: 'APPROVED' })
    await $.session.start(start)

    const ui = await $.ui.mount({ plugin: 'powerline-status', surface: 'terminal', component: 'AbovePrompt', props: props(200) })
    // gh runs off the dispatch, on the next tick
    expect(await ui.find(shown(/#123/))).toBeUndefined()

    await clock.advance(1)

    expect(await ui.find(shown(/#123 ✓/))).toBeDefined()
  })

  test('shows subagents in flight and drops them once they stop', async ($, on) => {
    const fleet: AgentInfo[] = []
    const clock = answerSession(on, null, fleet)
    await $.session.start(start)
    const ui = await $.ui.mount({ plugin: 'powerline-status', surface: 'terminal', component: 'AbovePrompt', props: props(200) })
    expect(await ui.find(shown(/⟳/))).toBeUndefined()

    fleet.push(
      { id: 'a1', description: 'find callers', type: 'explorer', status: 'running' },
      { id: 'a2', description: 'run tests', type: 'test-runner', status: 'running' },
    )
    await $.classic.SubagentStart({ agent_id: 'a2', agent_type: 'test-runner' })

    expect(await ui.find(shown(/⟳ explorer \+1/))).toBeDefined()

    for (const agent of fleet) agent.status = 'completed'
    await $.classic.SubagentStop({
      agent_id: 'a2',
      agent_type: 'test-runner',
      agent_transcript_path: '/tmp/a2.jsonl',
      stop_hook_active: false,
    })
    await clock.advance(500)

    expect(await ui.find(shown(/⟳/))).toBeUndefined()
  })

  test('an interrupted subagent leaves the row on the next poll', async ($, on) => {
    const fleet: AgentInfo[] = [{ id: 'a1', description: 'find callers', type: 'explorer', status: 'running' }]
    const clock = answerSession(on, null, fleet)
    await $.session.start(start)
    await clock.advance(5_000)
    const ui = await $.ui.mount({ plugin: 'powerline-status', surface: 'terminal', component: 'AbovePrompt', props: props(200) })
    expect(await ui.find(shown(/⟳ explorer/))).toBeDefined()

    // Ctrl+C: no SubagentStop, the engine just marks it killed
    fleet[0] = { id: 'a1', description: 'find callers', type: 'explorer', status: 'killed' }
    await clock.advance(5_000)

    expect(await ui.find(shown(/⟳/))).toBeUndefined()
  })

  test('no PR segment when the branch has none', async ($, on) => {
    const clock = answerSession(on)
    await $.session.start(start)
    await clock.advance(1)

    const ui = await $.ui.mount({ plugin: 'powerline-status', surface: 'terminal', component: 'AbovePrompt', props: props(200) })

    expect(await ui.find(shown(/#\d+/))).toBeUndefined()
    expect(await ui.find(shown(/main/))).toBeDefined()
  })
})

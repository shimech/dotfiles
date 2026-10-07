import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { describe, expect, test } from 'claude-code/testing'

import { quote } from '../hooks/register'

const start = { cwd: '/Users/me/works/dotfiles', surface: 'terminal', isInteractive: true } as const

// The engine side the mod leans on: starting the session and registering its command
const boot = async ($: Engine, on: On) => {
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('command.register', (_$, e) => ({ value: { command: e.name } }))
  await $.session.start(start)
}

const run = ($: Engine) =>
  $.command.run({
    command: 'quote',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 120 },
  } as never)

describe('quote', () => {
  test('prefixes each line and keeps blank lines inside the quote', () => {
    expect(quote('foo\n\nbar')).toBe('> foo\n>\n> bar')
  })
  test('drops the common indent but keeps relative indent', () => {
    expect(quote('  - a\n    - b\n  - c')).toBe('> - a\n>   - b\n> - c')
  })
  test('trims surrounding blank lines and trailing spaces', () => {
    expect(quote('\n\n  hello   \r\n\n')).toBe('> hello')
  })
  test('whitespace only quotes to nothing', () => {
    expect(quote('  \n \n')).toBe('')
  })
})

describe('/quote', () => {
  test('fills the prompt at the cursor with the selection quoted', async ($, on) => {
    const fills: { text: string; mode: string }[] = []
    on('ui.selection', () => ({ value: { text: '  first line\n  second line' } }))
    on('prompt.fill', (_$, e) => {
      fills.push({ text: e.text, mode: e.mode })

      return { isFilled: true }
    })
    await boot($, on)

    expect(await run($)).toEqual({})
    expect(fills).toEqual([{ text: '> first line\n> second line\n\n', mode: 'insert' }])
  })
  test('says so and leaves the prompt alone when nothing is selected', async ($, on) => {
    let filled = false
    on('ui.selection', () => ({ value: undefined }))
    on('prompt.fill', () => {
      filled = true

      return { isFilled: true }
    })
    await boot($, on)

    expect((await run($)).text).toMatch(/Nothing selected/)
    expect(filled).toBe(false)
  })
  test('reports a refused fill', async ($, on) => {
    on('ui.selection', () => ({ value: { text: 'x' } }))
    on('prompt.fill', () => ({ isFilled: false, refusal: 'dialog' as const }))
    await boot($, on)

    expect((await run($)).text).toMatch(/could not take/)
  })
})

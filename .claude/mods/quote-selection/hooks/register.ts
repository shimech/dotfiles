import type { Register } from 'claude-code'

const COMMAND = 'quote'

// Markdown-quote `text` line by line, dropping the indent the transcript draws every line with
export const quote = (text: string): string => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map(line => line.trimEnd())
  while (lines[0] === '') lines.shift()
  while (lines.at(-1) === '') lines.pop()
  const indents = lines.filter(line => line !== '').map(line => line.length - line.trimStart().length)
  if (indents.length === 0) return ''
  const indent = Math.min(...indents)

  return lines.map(line => (line === '' ? '>' : `> ${line.slice(indent)}`)).join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Quote the transcript text selected with the mouse into the prompt',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    const selected = await $.ui.selection()
    const body = selected === undefined ? '' : quote(selected.text)
    if (body === '') return { text: 'Nothing selected: drag over the transcript, then run /quote.' }

    const { isFilled } = await $.prompt.fill({ text: `${body}\n\n`, mode: 'insert' })

    return isFilled ? {} : { text: 'The prompt box could not take the quote.' }
  })
}

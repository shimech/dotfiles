import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Diagram } from '../types'

const PANE = 'mermaid'
const TITLE = 'Mermaid'
// Listed to the model as mcp__mermaid-pane__preview
const PREVIEW = 'preview'

const diagrams = atom({ plugin: 'mermaid-pane', key: 'diagrams' } as const, [])
const cursor = atom({ plugin: 'mermaid-pane', key: 'cursor' } as const, null)

const HISTORY = 20
const RENDER_TIMEOUT_MS = 60_000
// A terminal cell is about twice as tall as it is wide
const CELL_ASPECT = 2.1
// The pager row and the gap below it
const CHROME_ROWS = 2

// mermaid-cli through mise, so it needs no global npm install
const MMDC = ['mise', 'exec', 'npm:@mermaid-js/mermaid-cli@11', '--', 'mmdc']

// Iceberg (cocopon/iceberg.vim), the same palette as powerline-status
const ICEBERG = {
  bg: '#161821',
  fg: '#c6c8d1',
  panel: '#2e313f',
  panelLight: '#3d425b',
  muted: '#6b7089',
  blue: '#84a0c6',
  red: '#e27878',
}

const THEME = {
  theme: 'base',
  themeVariables: {
    darkMode: true,
    background: ICEBERG.bg,
    primaryColor: ICEBERG.panel,
    primaryTextColor: ICEBERG.fg,
    primaryBorderColor: ICEBERG.blue,
    secondaryColor: ICEBERG.panelLight,
    tertiaryColor: ICEBERG.bg,
    lineColor: ICEBERG.muted,
    textColor: ICEBERG.fg,
  },
}

const PROMPT = {
  id: 'mermaid-pane:diagrams',
  text: [
    '# Diagrams',
    'When a diagram would help the reader (architecture, data flow, sequence, state machine, dependency graph),',
    'put it in your final reply as a ```mermaid fenced code block. Every mermaid block of the final reply is',
    'rendered as an image in a sidebar pane next to the transcript, so keep the prose readable on its own and',
    'refer to the diagram instead of restating it. Keep a diagram small (about 20 nodes at most), use plain',
    'ASCII node ids, and quote labels that hold spaces, parentheses or non-ASCII text.',
    `For visuals mermaid cannot express (layouts, charts, mock-ups), write an image file (SVG by hand, or a`,
    `PNG from a tool) and call mcp__mermaid-pane__${PREVIEW} with its absolute path to show it in the same pane.`,
  ].join('\n'),
  scope: 'session',
} as const

const FENCE = /```mermaid[^\n]*\n([\s\S]*?)```/g

const extractDiagrams = (text: string) =>
  [...text.matchAll(FENCE)].map(match => (match[1] ?? '').trim()).filter(source => source.length > 0)

const hash = (text: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }

  return (h >>> 0).toString(16).padStart(8, '0')
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// Width and height sit in the IHDR chunk, bytes 16..23: the first 32 base64 characters
const pngSize = (base64: string) => {
  const bytes: number[] = []
  for (let i = 0; i < 32; i += 4) {
    let n = 0
    for (let k = 0; k < 4; k++) n = (n << 6) | Math.max(0, BASE64.indexOf(base64.charAt(i + k)))
    bytes.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff)
  }
  const u32 = (at: number) => bytes.slice(at, at + 4).reduce((acc, byte) => acc * 256 + byte, 0)

  return { width: u32(16), height: u32(20) }
}

const clampCells = (n: number) => Math.min(255, Math.max(1, Math.round(n)))

// Image scales to fill its box, so the box carries the picture's aspect
const fit = (width: number, height: number, columns: number, rows: number) => {
  const rowsPerColumn = height / width / CELL_ASPECT
  const fitted = columns * rowsPerColumn <= rows ? { columns, rows: columns * rowsPerColumn } : { columns: rows / rowsPerColumn, rows }

  return { columns: clampCells(fitted.columns), rows: clampCells(fitted.rows) }
}

const firstLines = (text: string) => text.trim().split('\n').slice(0, 8).join('\n')

const workDir = async ($: EngineInterface) => {
  const tmp = (await $.env.get('TMPDIR')) ?? '/tmp'

  return `${tmp.replace(/\/+$/, '')}/claude-mermaid-pane`
}

const patch = ($: EngineInterface, id: string, change: Partial<Diagram>) =>
  update($, diagrams, list => list.map(diagram => (diagram.id === id ? { ...diagram, ...change } : diagram)))

const draw = async ($: EngineInterface, source: string) => {
  const id = hash(source)
  const known = (await read($, diagrams)).find(diagram => diagram.id === id && diagram.status !== 'error')
  const entry: Diagram = known ?? { id, source, status: 'rendering' }
  await update($, diagrams, list => [...list.filter(diagram => diagram.id !== id), entry].slice(-HISTORY))
  if (known !== undefined) return

  const dir = await workDir($)
  const input = `${dir}/${id}.mmd`
  const config = `${dir}/theme.json`
  const output = `${dir}/${id}.png`
  try {
    await $.fs.write(input, source)
    await $.fs.write(config, JSON.stringify(THEME))
    const ran = await $.process.run(
      [...MMDC, '-i', input, '-o', output, '-c', config, '-b', 'transparent', '-s', '2', '-q'],
      { timeoutMs: RENDER_TIMEOUT_MS },
    )
    if (ran.exitCode !== 0) {
      await patch($, id, { status: 'error', error: firstLines(ran.stderr || ran.stdout) })

      return
    }
    const { base64 } = await $.fs.read(output, { as: 'bytes' })
    await patch($, id, { status: 'ready', file: output, ...pngSize(base64) })
  } catch (error) {
    await patch($, id, { status: 'error', error: String(error) })
  }
}

// A snapshot in the work dir, so a later rewrite of the same path keeps the history intact
const toPng = async ($: EngineInterface, path: string, output: string) => {
  const lower = path.toLowerCase()
  const argv = lower.endsWith('.png')
    ? ['cp', path, output]
    : lower.endsWith('.svg')
      ? ['rsvg-convert', '-z', '2', '-o', output, path]
      : ['sips', '-s', 'format', 'png', path, '--out', output]
  const ran = await $.process.run(argv, { timeoutMs: RENDER_TIMEOUT_MS })
  if (ran.exitCode !== 0) throw new Error(firstLines(ran.stderr || ran.stdout))
}

const showImage = async ($: EngineInterface, path: string) => {
  const id = hash(`${path}@${await $.clock.now()}`)
  const file = `${await workDir($)}/${id}.png`
  await toPng($, path, file)
  const { base64 } = await $.fs.read(file, { as: 'bytes' })
  const size = pngSize(base64)
  const entry: Diagram = { id, kind: 'image', source: path, status: 'ready', file, ...size }
  await update($, diagrams, list => [...list, entry].slice(-HISTORY))
  await update($, cursor, () => null)
  void $.ui.open({ id: PANE, title: TITLE }).catch(error => warn($, error))

  return size
}

const show = async ($: EngineInterface, sources: string[]) => {
  await update($, cursor, () => null)
  // A pane that cannot seat (narrow terminal, no UI) must not stop the rendering
  void $.ui.open({ id: PANE, title: TITLE }).catch(error => warn($, error))
  for (const source of sources) await draw($, source)
}

const step = async ($: EngineInterface, by: number) => {
  const count = (await read($, diagrams)).length
  await update($, cursor, at => {
    const to = (at ?? count - 1) + by

    return to >= count - 1 ? null : Math.max(0, to)
  })
}

const warn = ($: EngineInterface, error: unknown) => $.ui.toast(`mermaid-pane: ${String(error)}`)

// TEMP: marks how far the pipeline gets, until the pane is seen working
const trace = async ($: EngineInterface, name: string, value: unknown) =>
  $.fs.write(`${await workDir($)}/trace-${name}.json`, JSON.stringify(value)).catch(error => warn($, error))

// The fallback where the terminal draws no pictures (or herdr does not pass them through)
const reveal = ($: EngineInterface, file: string) => $.process.run(['open', file]).catch(() => undefined)

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'mermaid',
      description: 'Show the mermaid diagrams of this session in a pane',
    })
    await $.tool.register({
      name: PREVIEW,
      description: [
        'Show an image file in the sidebar pane next to the transcript, beside your reply.',
        'Use it for visuals a mermaid block cannot express: write the picture to a file first',
        '(hand-written SVG with its own background rect, graphviz, a matplotlib PNG, a screenshot)',
        'and pass its absolute path. Takes .png, .svg, .jpg, .gif, .webp, .heic and .pdf (first page).',
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Absolute path of the image file' } },
        required: ['path'],
      },
    })
    void trace($, 'start', { at: await $.clock.now(), surface: e.surface })

    return next(e)
  })

  on('tool.call', { tool: `mcp__mermaid-pane__${PREVIEW}` }, async ($, e) => {
    // The tool's arguments sit on e itself, beside tool and tool_use_id
    const path: unknown = e.path
    if (typeof path !== 'string' || !path.startsWith('/')) {
      return { isError: true as const, result: 'path must be an absolute file path' }
    }

    try {
      const { width, height } = await showImage($, path)

      return { result: `Shown in the sidebar pane (${width}x${height} px).` }
    } catch (error) {
      return { isError: true as const, result: `Could not show ${path}: ${String(error)}` }
    }
  })

  on('command.run', { command: 'mermaid' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Mermaid pane opened.' }
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)

    return { sections: [...composed.sections, PROMPT] }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    // Subagent turns report to the main agent, not to the person
    const sources = e.agentId === undefined && !e.isAborted ? extractDiagrams(e.answer) : []
    void trace($, 'turn', { agentId: e.agentId ?? null, isAborted: e.isAborted, head: e.answer.slice(0, 120), sources: sources.length })
    if (sources.length > 0) $.clock.after(0, () => show($, sources).catch(error => warn($, error)))

    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Code } = $.ui.resolve(e)
    const list = await read($, diagrams)
    const at = await read($, cursor)
    const index = at === null ? list.length - 1 : Math.min(at, list.length - 1)
    const diagram = list[index]

    if (diagram === undefined) {
      return <Text dimColor>No diagrams yet: ```mermaid blocks in replies are drawn here.</Text>
    }

    const { file, width, height } = diagram
    const pager = (
      <Box flexDirection="row" gap={1}>
        <Button label="◀" hotkey="h" onPress={() => void step($, -1)} />
        <Text>{`${index + 1}/${list.length}`}</Text>
        <Button label="▶" hotkey="l" onPress={() => void step($, 1)} />
        {file !== undefined && <Button label="open" hotkey="o" onPress={() => void reveal($, file)} />}
      </Box>
    )

    const origin = diagram.kind === 'image' ? <Text dimColor>{diagram.source}</Text> : <Code source={diagram.source} language="mermaid" />

    const body = () => {
      if (diagram.status === 'rendering') return <Text dimColor>rendering…</Text>
      if (diagram.status === 'error' || file === undefined || width === undefined || height === undefined) {
        return (
          <Box flexDirection="column" gap={1}>
            <Text color={ICEBERG.red}>{diagram.error ?? 'mmdc produced no image'}</Text>
            {origin}
          </Box>
        )
      }
      if (e.surface !== 'terminal') return origin

      const { Image } = $.ui.resolve(e)
      const rows = Math.max(1, e.props.scroll.bodyRows - CHROME_ROWS)
      const size = fit(width, height, e.props.bodyColumns, rows)

      return (
        <Image
          key="diagram"
          source={{ file, format: 'png' }}
          columns={size.columns}
          rows={size.rows}
          alt="This terminal draws no pictures here: press o (or the open button) to view the diagram."
        />
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {pager}
        {body()}
      </Box>
    )
  })
}

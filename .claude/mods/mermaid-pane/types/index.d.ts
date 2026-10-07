export type DiagramStatus = 'rendering' | 'ready' | 'error'

export type Diagram = {
  // FNV-1a of the source: the same block is rendered once
  id: string
  // 'image': a file the model showed through the preview tool; absent: a mermaid block
  kind?: 'image'
  // the mermaid text, or the image's path
  source: string
  status: DiagramStatus
  // absolute PNG path, set once ready
  file?: string
  width?: number
  height?: number
  error?: string
}

declare module 'claude-code' {
  // The tool this mod registers in session.start; the generated MCP types list only connected servers
  interface McpToolInputs {
    'mcp__mermaid-pane__preview': { path: string }
  }

  interface PluginState {
    'mermaid-pane': {
      diagrams: Diagram[]
      // index into diagrams; null follows the latest
      cursor: number | null
    }
  }
}

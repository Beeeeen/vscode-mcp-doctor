/**
 * The vscode-free core: turn MCP config text into per-server findings with
 * text offsets, so the extension layer only has to map offsets to Positions.
 *
 * Static checks only -- this runs on every keystroke, and nothing that types
 * in an editor should ever cause a server process to be spawned.
 */
import { staticChecks, parseJsonc } from 'mcp-wtf'
import type { Finding, ServerSpec } from 'mcp-wtf'

/** File names that are MCP configs wherever they appear. */
const CONFIG_FILENAMES = new Set([
  'mcp.json',
  '.mcp.json',
  'claude_desktop_config.json',
  'mcp_config.json',
  '.claude.json',
])

export function isMcpConfigFile(fileName: string): boolean {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? ''
  return CONFIG_FILENAMES.has(base)
}

export interface ServerEntry {
  spec: ServerSpec
  /** Offset of the opening quote of the server's key in the document text. */
  keyOffset: number
  keyLength: number
}

export interface LintResult {
  entries: ServerEntry[]
  findings: Array<{ finding: Finding; serverName: string; keyOffset: number; keyLength: number }>
  /** Set when the document itself is not parseable. */
  parseError?: string
}

interface RawEntry {
  command?: unknown
  args?: unknown
  env?: unknown
  cwd?: unknown
  url?: unknown
  serverUrl?: unknown
  headers?: unknown
  disabled?: unknown
}

function toSpec(name: string, raw: RawEntry, source: string): ServerSpec | null {
  if (!raw || typeof raw !== 'object' || raw.disabled === true) return null
  const url = typeof raw.url === 'string' ? raw.url : typeof raw.serverUrl === 'string' ? raw.serverUrl : null
  if (url) {
    return { name, kind: 'http', url, headers: (raw.headers as Record<string, string>) ?? {}, sources: [source] }
  }
  if (typeof raw.command !== 'string' || !raw.command) return null
  const spec: ServerSpec = {
    name,
    kind: 'stdio',
    command: raw.command,
    args: Array.isArray(raw.args) ? raw.args.filter((a): a is string => typeof a === 'string') : [],
    env: (raw.env as Record<string, string>) ?? {},
    cwd: typeof raw.cwd === 'string' ? raw.cwd : undefined,
    sources: [source],
  }
  const joined = [spec.command, ...(spec.args ?? []), JSON.stringify(spec.env ?? {})].join(' ')
  if (joined.includes('${input:')) {
    spec.unlaunchable = 'uses ${input:...} placeholders that need interactive values'
  }
  return spec
}

/**
 * Locate the server's key in the raw text: the first occurrence of "name"
 * (as a quoted JSON key, i.e. followed by a colon) at or after `from`.
 * Good enough for squiggle placement; falls back to offset 0.
 */
function findKey(text: string, name: string, from: number): { offset: number; length: number } {
  const needle = JSON.stringify(name)
  let idx = text.indexOf(needle, from)
  while (idx !== -1) {
    const rest = text.slice(idx + needle.length, idx + needle.length + 20)
    if (/^\s*:/.test(rest)) return { offset: idx, length: needle.length }
    idx = text.indexOf(needle, idx + 1)
  }
  return { offset: 0, length: 1 }
}

export function extractServerEntries(text: string, sourceLabel: string): { entries: ServerEntry[]; parseError?: string } {
  let parsed: Record<string, unknown>
  try {
    parsed = parseJsonc(text) as Record<string, unknown>
  } catch (e) {
    return { entries: [], parseError: (e as Error).message }
  }
  if (!parsed || typeof parsed !== 'object') return { entries: [] }

  const entries: ServerEntry[] = []
  const collect = (block: unknown, searchFrom: number) => {
    if (!block || typeof block !== 'object' || Array.isArray(block)) return
    for (const [name, raw] of Object.entries(block as Record<string, RawEntry>)) {
      const spec = toSpec(name, raw, sourceLabel)
      if (!spec) continue
      const key = findKey(text, name, searchFrom)
      entries.push({ spec, keyOffset: key.offset, keyLength: key.length })
    }
  }

  // Anchor the key search after the block's own key, so a server named
  // "command" does not match some other "command" earlier in the file.
  const blockStart = (key: string) => {
    const i = text.indexOf(JSON.stringify(key))
    return i === -1 ? 0 : i
  }
  collect(parsed['mcpServers'], blockStart('mcpServers'))
  collect(parsed['servers'], blockStart('servers'))

  const projects = parsed['projects']
  if (projects && typeof projects === 'object' && !Array.isArray(projects)) {
    for (const proj of Object.values(projects as Record<string, Record<string, unknown>>)) {
      collect(proj?.['mcpServers'], blockStart('projects'))
    }
  }
  return { entries }
}

/** Static findings for every server declared in this document. */
export function lintConfigText(text: string, sourceLabel: string): LintResult {
  const { entries, parseError } = extractServerEntries(text, sourceLabel)
  if (parseError) return { entries: [], findings: [], parseError }

  const findings: LintResult['findings'] = []
  for (const entry of entries) {
    for (const finding of staticChecks(entry.spec)) {
      findings.push({
        finding,
        serverName: entry.spec.name,
        keyOffset: entry.keyOffset,
        keyLength: entry.keyLength,
      })
    }
  }
  return { entries, findings }
}

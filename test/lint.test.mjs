import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isMcpConfigFile, extractServerEntries, lintConfigText } from '../out-test/lint.js'

test('recognises MCP config file names on any platform path', () => {
  assert.ok(isMcpConfigFile('C:\\Users\\x\\AppData\\Roaming\\Claude\\claude_desktop_config.json'))
  assert.ok(isMcpConfigFile('/home/x/.cursor/mcp.json'))
  assert.ok(isMcpConfigFile('/work/app/.mcp.json'))
  assert.ok(!isMcpConfigFile('/work/app/package.json'))
  assert.ok(!isMcpConfigFile('/work/app/settings.json'))
})

test('extracts servers with key offsets pointing at the right names', () => {
  const text = JSON.stringify(
    {
      mcpServers: {
        github: { command: 'npx', args: ['-y', 'server-github'], env: { TOKEN: 'real' } },
        remote: { url: 'https://example.com/mcp' },
      },
    },
    null,
    2,
  )
  const { entries } = extractServerEntries(text, 'test')
  assert.equal(entries.length, 2)
  const github = entries.find((e) => e.spec.name === 'github')
  assert.equal(text.slice(github.keyOffset, github.keyOffset + github.keyLength), '"github"')
  const remote = entries.find((e) => e.spec.name === 'remote')
  assert.equal(remote.spec.kind, 'http')
})

test('flags a placeholder token with the squiggle on the server key', () => {
  const text = JSON.stringify(
    { mcpServers: { gh: { command: 'node', args: ['s.js'], env: { API_TOKEN: 'YOUR_TOKEN_HERE' } } } },
    null,
    2,
  )
  const { findings } = lintConfigText(text, 'test')
  const hit = findings.find((f) => f.finding.code === 'env.placeholder')
  assert.ok(hit, findings.map((f) => f.finding.code).join(','))
  assert.equal(hit.serverName, 'gh')
  assert.equal(text.slice(hit.keyOffset, hit.keyOffset + hit.keyLength), '"gh"')
})

test('flags arguments pasted into the command string', () => {
  const text = JSON.stringify({ mcpServers: { bad: { command: 'npx -y some-server' } } })
  const { findings } = lintConfigText(text, 'test')
  assert.ok(findings.some((f) => f.finding.code === 'config.command_has_args'))
})

test('a JSONC config with comments parses fine', () => {
  const text = '{\n  // my servers\n  "mcpServers": {\n    "a": { "command": "node", "args": ["s.js"] }\n  }\n}'
  const { entries, parseError } = extractServerEntries(text, 'test')
  assert.equal(parseError, undefined)
  assert.equal(entries.length, 1)
})

test('broken JSON reports a parse error instead of throwing', () => {
  const { findings, parseError } = lintConfigText('{ "mcpServers": { ', 'test')
  assert.ok(parseError)
  assert.equal(findings.length, 0)
})

test('disabled servers and non-server keys are ignored', () => {
  const text = JSON.stringify({
    mcpServers: { off: { command: 'node', disabled: true }, on: { command: 'node', args: [] } },
    otherTopLevelKey: { command: 'looks-like-a-server' },
  })
  const { entries } = extractServerEntries(text, 'test')
  assert.deepEqual(entries.map((e) => e.spec.name), ['on'])
})

test('a healthy entry produces zero findings', () => {
  const text = JSON.stringify({
    mcpServers: { fs: { command: process.execPath, args: ['server.js'], env: { KEY: 'real-value-123' } } },
  })
  const { findings } = lintConfigText(text, 'test')
  assert.deepEqual(findings, [])
})

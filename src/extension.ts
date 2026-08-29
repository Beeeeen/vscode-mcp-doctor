import * as vscode from 'vscode'
import { join } from 'node:path'
import { discover, diagnoseAll, renderTerminal, readConfigFile } from 'mcp-wtf'
import type { Diagnosis, ServerSpec, WtfReport } from 'mcp-wtf'
import { isMcpConfigFile, lintConfigText } from './lint.js'

let statusBar: vscode.StatusBarItem
let output: vscode.OutputChannel
let diagnostics: vscode.DiagnosticCollection
let running = false

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel('MCP Doctor')
  diagnostics = vscode.languages.createDiagnosticCollection('mcp-doctor')

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50)
  statusBar.command = 'mcpDoctor.diagnose'
  statusBar.text = '$(pulse) MCP'
  statusBar.tooltip = 'MCP Doctor: diagnose every configured MCP server'
  statusBar.show()

  context.subscriptions.push(
    output,
    diagnostics,
    statusBar,
    vscode.commands.registerCommand('mcpDoctor.diagnose', () => void diagnose()),
    vscode.commands.registerCommand('mcpDoctor.showReport', () => output.show(true)),
    vscode.workspace.onDidOpenTextDocument(lintDocument),
    vscode.workspace.onDidChangeTextDocument((e) => lintDocument(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => diagnostics.delete(d.uri)),
  )

  for (const doc of vscode.workspace.textDocuments) lintDocument(doc)
}

// ------------------------------------------------------------------ linting

function severityOf(level: string): vscode.DiagnosticSeverity {
  if (level === 'fatal') return vscode.DiagnosticSeverity.Error
  if (level === 'warn') return vscode.DiagnosticSeverity.Warning
  return vscode.DiagnosticSeverity.Information
}

function lintDocument(doc: vscode.TextDocument): void {
  if (doc.uri.scheme !== 'file' || !isMcpConfigFile(doc.fileName)) return

  const result = lintConfigText(doc.getText(), `this file (${doc.fileName})`)
  const items: vscode.Diagnostic[] = []

  // ~/.claude.json legitimately contains much more than MCP config, so a
  // parse error there is only reported when the file is a dedicated config.
  if (result.parseError && !doc.fileName.endsWith('.claude.json')) {
    const item = new vscode.Diagnostic(
      new vscode.Range(0, 0, 0, 1),
      `This file is not valid JSON, so every MCP server in it is invisible to its host: ${result.parseError}`,
      vscode.DiagnosticSeverity.Error,
    )
    item.source = 'mcp-doctor'
    items.push(item)
  }

  for (const f of result.findings) {
    const start = doc.positionAt(f.keyOffset)
    const end = doc.positionAt(f.keyOffset + f.keyLength)
    const message = f.finding.fix ? `${f.finding.message} Fix: ${f.finding.fix}` : f.finding.message
    const item = new vscode.Diagnostic(new vscode.Range(start, end), message, severityOf(f.finding.severity))
    item.source = 'mcp-doctor'
    item.code = f.finding.code
    items.push(item)
  }
  diagnostics.set(doc.uri, items)
}

// ---------------------------------------------------------------- diagnosis

function workspaceSpecs(): ServerSpec[] {
  const specs: ServerSpec[] = []
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    const root = folder.uri.fsPath
    for (const [rel, host] of [
      ['.mcp.json', 'Claude Code (project)'],
      [join('.vscode', 'mcp.json'), 'VS Code (workspace)'],
      [join('.cursor', 'mcp.json'), 'Cursor (project)'],
    ] as const) {
      try {
        specs.push(...readConfigFile(join(root, rel), host))
      } catch {
        /* unreadable workspace config -- the lint layer reports that */
      }
    }
  }
  return specs
}

async function diagnose(): Promise<void> {
  if (running) {
    output.show(true)
    return
  }
  running = true
  statusBar.text = '$(sync~spin) MCP: diagnosing…'

  try {
    const { specs, configsSearched, configErrors } = discover()
    const byIdentity = new Map(specs.map((s) => [`${s.kind}|${s.command ?? s.url}|${(s.args ?? []).join(' ')}`, s]))
    for (const s of workspaceSpecs()) {
      const key = `${s.kind}|${s.command ?? s.url}|${(s.args ?? []).join(' ')}`
      if (!byIdentity.has(key)) byIdentity.set(key, s)
    }
    const all = [...byIdentity.values()]

    if (all.length === 0 && configErrors.length === 0) {
      void vscode.window.showInformationMessage('MCP Doctor: no MCP servers configured on this machine or in this workspace.')
      statusBar.text = '$(pulse) MCP: none'
      return
    }

    const diagnosesList: Diagnosis[] = await diagnoseAll(all, { timeoutMs: 15_000, concurrency: 4 })
    const report: WtfReport = {
      diagnoses: diagnosesList,
      configsSearched,
      configErrors,
      healthy: diagnosesList.filter((d) => d.verdict === 'healthy').length,
      broken: diagnosesList.filter((d) => d.verdict === 'broken').length,
      warnings: diagnosesList.filter((d) => d.verdict === 'warning').length,
      durationMs: 0,
    }

    output.clear()
    output.appendLine(renderTerminal(report))
    const broken = report.broken + configErrors.length

    if (broken > 0) {
      statusBar.text = `$(error) MCP: ${broken} broken`
      const pick = await vscode.window.showWarningMessage(
        `MCP Doctor: ${broken} of ${all.length} server${all.length === 1 ? '' : 's'} broken.`,
        'Show Report',
      )
      if (pick) output.show(true)
    } else if (report.warnings > 0) {
      statusBar.text = `$(warning) MCP: ${report.warnings} warning${report.warnings === 1 ? '' : 's'}`
      const pick = await vscode.window.showInformationMessage(
        `MCP Doctor: all ${all.length} servers alive, ${report.warnings} with warnings.`,
        'Show Report',
      )
      if (pick) output.show(true)
    } else {
      statusBar.text = `$(check) MCP: ${all.length} healthy`
      void vscode.window.showInformationMessage(`MCP Doctor: all ${all.length} MCP servers are healthy.`)
    }
  } catch (e) {
    statusBar.text = '$(pulse) MCP'
    void vscode.window.showErrorMessage(`MCP Doctor failed: ${(e as Error).message}`)
  } finally {
    running = false
  }
}

export function deactivate(): void {
  /* Disposables are released through context.subscriptions. */
}

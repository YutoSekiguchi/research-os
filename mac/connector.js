// A short-lived app-server client. It never sends a prompt or starts a model turn.
// Only these read operations may reach the locally authorised connectors.
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline'

const readers = new Set([
  'gmail.get_profile',
  'gmail.search_emails',
  'gmail.read_email',
  'google_calendar.get_profile',
  'google_calendar.search_events',
  'google_drive.get_profile',
  'google_drive.search',
  'google_drive.get_file_comments',
  'slack.slack_list_workspaces',
  'slack.slack_read_user_profile',
  'slack.slack_search_public_and_private',
])
export const readable = (name) => readers.has(name)
export class ServiceError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}
const failure = (type) => new ServiceError(type)
export function localClient() {
  const list = [
    join(homedir(), '.local/bin/codex'),
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex',
  ]
  for (const file of list) {
    try {
      accessSync(file, constants.X_OK)
      return file
    } catch {
      /* try another installed CLI */
    }
  }
  throw failure('client')
}
export function content(result) {
  if (!result || result.isError) {
    const part = String(result?.content?.[0]?.text || '')
    if (/429|rate.limit|quota|slow.down|throttl/i.test(part)) throw failure('rate')
    if (/auth|login|reconnect|permission|scope|approval|denied/i.test(part)) throw failure('auth')
    throw failure('service')
  }
  if (result.structuredContent && typeof result.structuredContent === 'object')
    return result.structuredContent
  const body = result.content?.find((x) => x.type === 'text')?.text
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch {
      return { result: body }
    }
  }
  throw failure('format')
}
export class ConnectorSession {
  constructor(cwd) {
    this.cwd = cwd
    this.waiting = new Map()
    this.id = 0
    this.closed = false
  }
  async open() {
    if (this.closed) throw failure('closed')
    const proc = spawn(localClient(), ['app-server', '--listen', 'stdio://'], {
      cwd: this.cwd,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    })
    this.child = proc
    this.stop = () => this.close()
    process.once('exit', this.stop)
    this.line = createInterface({ input: proc.stdout, crlfDelay: Infinity })
    proc.once('exit', this.stop)
    proc.once('error', this.stop)
    proc.stdin.on('error', this.stop)
    this.line.on('line', (line) => {
      let response
      try {
        response = JSON.parse(line)
      } catch {
        return
      }
      if (response.method) {
        if (response.id !== undefined) {
          // The bridge cannot approve a prompt, grant scopes or start a login.
          this.send({
            id: response.id,
            error: { code: -32601, message: 'Interactive approval unavailable' },
          })
        }
        return
      }
      const entry = this.waiting.get(response.id)
      if (!entry) return
      clearTimeout(entry.timer)
      this.waiting.delete(response.id)
      if (response.error) {
        const msg = String(response.error.message || '')
        entry.reject(
          failure(
            /auth|permission|denied|approval|connect your/i.test(msg)
              ? 'auth'
              : /rate|quota|429/i.test(msg)
                ? 'rate'
                : 'service',
          ),
        )
      } else entry.resolve(response.result)
    })
    await this.ask('initialize', {
      clientInfo: { name: 'research_companion', title: 'Research OS', version: '1.3.0' },
      capabilities: { experimentalApi: true },
    })
    this.send({ method: 'initialized' })
    const started = await this.ask('thread/start', {
      cwd: this.cwd,
      ephemeral: true,
      sandbox: 'read-only',
    })
    this.threadId = started?.thread?.id
    if (!this.threadId) throw failure('client')
    const list = await this.ask('mcpServerStatus/list', {
      threadId: this.threadId,
      serverName: 'codex_apps',
      detail: 'toolsAndAuthOnly',
    })
    const available = list?.data?.find((x) => x.name === 'codex_apps')?.tools
    if (!available) throw failure('auth')
    this.available = new Set(Object.keys(available))
    return this
  }
  send(data) {
    if (this.closed || !this.child?.stdin.writable) return
    this.child.stdin.write(JSON.stringify(data) + '\n')
  }
  ask(method, params) {
    if (this.closed || !this.child?.stdin.writable) return Promise.reject(failure('closed'))
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id)
        reject(failure('timeout'))
      }, 35000)
      this.waiting.set(id, { resolve, reject, timer })
      this.send({ id, method, params })
    })
  }
  async read(tool, args = {}) {
    if (!readable(tool)) throw failure('blocked')
    if (!this.available?.has(tool)) throw failure('auth')
    const response = await this.ask('mcpServer/tool/call', {
      threadId: this.threadId,
      server: 'codex_apps',
      tool,
      arguments: args,
    })
    return content(response)
  }
  close() {
    if (this.closed) return
    this.closed = true
    if (this.stop) process.removeListener('exit', this.stop)
    for (const entry of this.waiting.values()) {
      clearTimeout(entry.timer)
      entry.reject(failure('closed'))
    }
    this.waiting.clear()
    this.line?.close()
    const child = this.child
    if (child) {
      child.stdin.end()
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    }
  }
}

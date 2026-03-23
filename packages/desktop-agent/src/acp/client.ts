import { ChildProcess, spawn } from 'child_process';
import { EventEmitter } from 'events';
import type {
  ACPRequest, ACPResponse, ACPNotification,
  InitializeResult, NewSessionParams, NewSessionResult,
  PromptParams, PermissionResponseParams, SessionUpdateEvent,
} from './protocol.js';

export class ACPClient extends EventEmitter {
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor(private proc: ChildProcess) {
    super();
    let lineBuffer = '';
    proc.stdout!.on('data', (chunk: Buffer | string) => {
      lineBuffer += typeof chunk === 'string' ? chunk : chunk.toString();
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() ?? ''; // keep incomplete last segment
      lines.filter(Boolean).forEach(line => this.handleLine(line));
    });
    proc.on('exit', (code) => {
      for (const { reject } of this.pending.values()) {
        reject(new Error(`vibe-acp process exited with code ${code}`));
      }
      this.pending.clear();
      this.emit('exit', code);
    });
    proc.on('error', (err) => this.emit('error', err));
  }

  static spawn(bin = 'vibe-acp'): ACPClient {
    const proc = spawn(bin, [], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env },
    });
    return new ACPClient(proc);
  }

  private handleLine(line: string) {
    if (!line.trim()) return;
    let msg: ACPResponse | ACPNotification;
    try { msg = JSON.parse(line); } catch { return; }

    if ('id' in msg && msg.id !== undefined) {
      const pending = this.pending.get((msg as ACPResponse).id);
      if (!pending) return;
      this.pending.delete((msg as ACPResponse).id);
      const res = msg as ACPResponse;
      if (res.error) pending.reject(new Error(res.error.message));
      else pending.resolve(res.result);
    } else if ('method' in msg) {
      if ((msg as ACPNotification).method === 'session_update') {
        this.emit('session_update', (msg as ACPNotification).params as SessionUpdateEvent);
      }
    }
  }

  private send(method: string, params?: unknown): Promise<unknown> {
    const id = this.nextId++;
    const req: ACPRequest = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin!.write(JSON.stringify(req) + '\n');
    });
  }

  async initialize(): Promise<InitializeResult> {
    return this.send('initialize', {
      clientInfo: { name: 'vibe-bridge', version: '0.1.0' },
    }) as Promise<InitializeResult>;
  }

  async newSession(params: NewSessionParams = {}): Promise<NewSessionResult> {
    return this.send('new_session', params) as Promise<NewSessionResult>;
  }

  async prompt(params: PromptParams): Promise<void> {
    await this.send('prompt', params);
  }

  async respondPermission(params: PermissionResponseParams): Promise<void> {
    await this.send('permission_response', params);
  }

  kill() { this.proc.kill(); }
}

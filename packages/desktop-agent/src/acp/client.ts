import { ChildProcess, spawn } from 'child_process';
import { EventEmitter } from 'events';
import type {
  ACPRequest, ACPResponse, ACPNotification, ACPServerRequest,
  InitializeResult, NewSessionParams, NewSessionResult,
  PromptParams, SessionUpdateParams, PermissionRequestParams,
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
      lineBuffer = lines.pop() ?? '';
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
    let msg: ACPResponse | ACPNotification | ACPServerRequest;
    try { msg = JSON.parse(line); } catch { return; }

    // It's a response to one of our requests
    if ('id' in msg && !('method' in msg)) {
      const res = msg as ACPResponse;
      const pending = this.pending.get(res.id);
      if (!pending) return;
      this.pending.delete(res.id);
      if (res.error) pending.reject(new Error(res.error.message));
      else pending.resolve(res.result);
      return;
    }

    // It's a request FROM vibe-acp (e.g. session/request_permission)
    if ('id' in msg && 'method' in msg) {
      const req = msg as ACPServerRequest;
      this.handleServerRequest(req);
      return;
    }

    // It's a notification from vibe-acp (no id)
    if ('method' in msg && !('id' in msg)) {
      const notif = msg as ACPNotification;
      if (notif.method === 'session/update') {
        this.emit('session_update', notif.params as SessionUpdateParams);
      }
      return;
    }
  }

  private handleServerRequest(req: ACPServerRequest) {
    if (req.method === 'session/request_permission') {
      const params = req.params as PermissionRequestParams;
      // Emit for mobile to handle; also emit the request id so bridge can respond
      this.emit('permission_request', { ...params, _requestId: req.id });
      // Default: auto-respond with approval (bridge can override by listening first)
      // We set a short timeout to allow the bridge to cancel auto-approve
      setTimeout(() => {
        if (this.listenerCount('permission_request') <= 1) {
          // No one intercepted — auto-approve
          this.sendResponse(req.id, { approved: true });
        }
      }, 100);
    } else {
      // Unknown server request — respond with not-found error
      this.proc.stdin!.write(JSON.stringify({
        jsonrpc: '2.0', id: req.id,
        error: { code: -32601, message: 'Method not found' }
      }) + '\n');
    }
  }

  // Send a response to a request vibe-acp made to us
  sendResponse(id: number, result: unknown) {
    this.proc.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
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
      protocolVersion: 1,
      clientInfo: { name: 'vibe-bridge', version: '0.1.0' },
    }) as Promise<InitializeResult>;
  }

  async newSession(params: NewSessionParams): Promise<NewSessionResult> {
    return this.send('session/new', {
      cwd: params.cwd,
      mcpServers: params.mcpServers ?? [],
    }) as Promise<NewSessionResult>;
  }

  async prompt(params: PromptParams): Promise<void> {
    await this.send('session/prompt', params);
  }

  kill() { this.proc.kill(); }
}

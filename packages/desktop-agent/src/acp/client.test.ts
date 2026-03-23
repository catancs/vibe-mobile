import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import { ACPClient } from './client.js';
import type { ChildProcess } from 'child_process';

function makeMockProcess(): ChildProcess {
  const stdin = { write: vi.fn(), end: vi.fn() } as any;
  const stdout = Object.assign(new EventEmitter(), {
    setEncoding: vi.fn(),
    pipe: vi.fn(),
    unpipe: vi.fn(),
    resume: vi.fn(),
  }) as any;
  const stderr = new EventEmitter() as any;
  const proc = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr,
    kill: vi.fn(),
    pid: 12345,
  }) as unknown as ChildProcess;
  return proc;
}

describe('ACPClient', () => {
  it('sends initialize on connect and returns protocolVersion', async () => {
    const proc = makeMockProcess();
    const client = new ACPClient(proc);

    const initPromise = client.initialize();

    // Emit the response on next tick (simulating vibe-acp responding)
    setImmediate(() => {
      proc.stdout!.emit('data', JSON.stringify({
        jsonrpc: '2.0', id: 1,
        result: { protocolVersion: '0.8.1', serverInfo: { name: 'vibe-acp', version: '2.0.0' } }
      }) + '\n');
    });

    const result = await initPromise;
    expect(result.protocolVersion).toBe('0.8.1');
  });

  it('emits session_update events from server notifications', async () => {
    const proc = makeMockProcess();
    const client = new ACPClient(proc);

    const events: unknown[] = [];
    client.on('session_update', (ev) => events.push(ev));

    proc.stdout!.emit('data', JSON.stringify({
      jsonrpc: '2.0',
      method: 'session_update',
      params: { type: 'message', role: 'assistant', content: 'Hello!' }
    }) + '\n');

    expect(events).toHaveLength(1);
    expect((events[0] as any).content).toBe('Hello!');
  });
});

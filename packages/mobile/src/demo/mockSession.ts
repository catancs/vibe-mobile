import type { DecryptedMessage } from '../store/sessions';

// Scripted demo conversation that showcases all app features:
// text messages, tool calls, tool results, permission prompts, and agent thinking
const DEMO_MESSAGES: Array<{ delay: number; msg: DecryptedMessage }> = [
  {
    delay: 800,
    msg: {
      id: 'demo-1',
      time: Date.now(),
      role: 'agent',
      event: { type: 'text', content: 'Hello! I\'m your desktop CLI agent. I can help you with code, files, and terminal commands right from your phone. What would you like to do?' },
    },
  },
  // After user sends a message, these continue:
  {
    delay: 1500,
    msg: {
      id: 'demo-2',
      time: Date.now(),
      role: 'agent',
      event: { type: 'text', content: 'Let me look at the project structure first.' },
    },
  },
  {
    delay: 800,
    msg: {
      id: 'demo-3',
      time: Date.now(),
      role: 'agent',
      event: { type: 'tool-call-start', tool: 'Bash', toolCallId: 'tc-1', input: { command: 'ls -la src/' } },
    },
  },
  {
    delay: 2000,
    msg: {
      id: 'demo-4',
      time: Date.now(),
      role: 'agent',
      event: {
        type: 'tool-call-end',
        tool: 'Bash',
        toolCallId: 'tc-1',
        output: 'total 24\ndrwxr-xr-x  6 user  staff  192 Mar 25 14:30 .\ndrwxr-xr-x  8 user  staff  256 Mar 25 14:30 ..\n-rw-r--r--  1 user  staff  842 Mar 25 14:30 index.ts\n-rw-r--r--  1 user  staff  1205 Mar 25 14:30 server.ts\ndrwxr-xr-x  3 user  staff  96 Mar 25 14:30 routes\ndrwxr-xr-x  3 user  staff  96 Mar 25 14:30 utils',
        status: 'completed',
      },
    },
  },
  {
    delay: 500,
    msg: {
      id: 'demo-5',
      time: Date.now(),
      role: 'agent',
      event: { type: 'file', path: 'src/index.ts' },
    },
  },
  {
    delay: 1000,
    msg: {
      id: 'demo-6',
      time: Date.now(),
      role: 'agent',
      event: {
        type: 'permission-request',
        requestId: 'perm-1',
        tool: 'Edit',
        input: { file: 'src/index.ts', description: 'Add error handling to the main function' },
      },
    },
  },
  // After permission is granted:
  {
    delay: 1200,
    msg: {
      id: 'demo-7',
      time: Date.now(),
      role: 'agent',
      event: { type: 'tool-call-start', tool: 'Edit', toolCallId: 'tc-2', input: { file: 'src/index.ts', old_string: 'app.listen(3000)', new_string: 'app.listen(3000).catch((err) => {\n  console.error("Failed to start:", err);\n  process.exit(1);\n})' } },
    },
  },
  {
    delay: 1500,
    msg: {
      id: 'demo-8',
      time: Date.now(),
      role: 'agent',
      event: { type: 'tool-call-end', tool: 'Edit', toolCallId: 'tc-2', output: 'File edited successfully', status: 'completed' },
    },
  },
  {
    delay: 800,
    msg: {
      id: 'demo-9',
      time: Date.now(),
      role: 'agent',
      event: {
        type: 'text',
        content: 'Done! I\'ve added error handling to the server startup. Here\'s what I changed:\n\n- Added a `.catch()` handler to `app.listen()`\n- On failure, it logs the error and exits with code **1**\n\nThis ensures the process doesn\'t hang silently if the port is already in use. Want me to do anything else?',
      },
    },
  },
];

export type DemoController = {
  start: () => void;
  onUserMessage: (text: string) => void;
  onPermissionResponse: (approved: boolean) => void;
  stop: () => void;
};

export function createDemoSession(
  addMessage: (msg: DecryptedMessage) => void,
  setAgentStatus: (status: 'idle' | 'running' | 'waiting-permission') => void,
  setPendingPermission: (p: { requestId: string; tool: string; input: unknown } | null) => void,
): DemoController {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let phase: 'greeting' | 'responding' | 'waiting-permission' | 'post-permission' | 'done' = 'greeting';

  function schedule(fn: () => void, delay: number) {
    timers.push(setTimeout(fn, delay));
  }

  function playMessages(msgs: typeof DEMO_MESSAGES, startIndex: number, onDone?: () => void) {
    let cumDelay = 0;
    for (let i = startIndex; i < msgs.length; i++) {
      const { delay, msg } = msgs[i];
      cumDelay += delay;

      // Pause at permission request
      if (msg.event.type === 'permission-request') {
        const d = cumDelay;
        schedule(() => {
          setAgentStatus('waiting-permission');
          addMessage({ ...msg, time: Date.now() });
          setPendingPermission({
            requestId: (msg.event as { requestId: string }).requestId,
            tool: (msg.event as { tool: string }).tool,
            input: (msg.event as { input: unknown }).input,
          });
          phase = 'waiting-permission';
        }, d);
        return; // Stop here, wait for permission response
      }

      const idx = i;
      schedule(() => {
        setAgentStatus('running');
        addMessage({ ...msgs[idx].msg, time: Date.now() });
      }, cumDelay);
    }

    // All messages played
    schedule(() => {
      setAgentStatus('idle');
      phase = 'done';
      onDone?.();
    }, cumDelay + 500);
  }

  return {
    start() {
      // Play the greeting message
      setAgentStatus('running');
      schedule(() => {
        addMessage({ ...DEMO_MESSAGES[0].msg, time: Date.now() });
        setAgentStatus('idle');
        phase = 'greeting';
      }, DEMO_MESSAGES[0].delay);
    },

    onUserMessage(text: string) {
      // Add user message to chat
      addMessage({
        id: `demo-user-${Date.now()}`,
        time: Date.now(),
        role: 'user',
        event: { type: 'text', content: text },
      });

      if (phase === 'greeting') {
        // Start the main demo sequence (from index 1 onward)
        phase = 'responding';
        setAgentStatus('running');
        playMessages(DEMO_MESSAGES, 1);
      } else if (phase === 'done') {
        // After demo is complete, give a canned response
        setAgentStatus('running');
        schedule(() => {
          addMessage({
            id: `demo-reply-${Date.now()}`,
            time: Date.now(),
            role: 'agent',
            event: { type: 'text', content: 'This is a demo session showcasing the app\'s features. In a real session, your desktop CLI agent would respond to your messages, run tools, and ask for permissions — all controlled from your phone.\n\nTo connect to a real session, go back and scan a QR code from your terminal.' },
          });
          setAgentStatus('idle');
        }, 1500);
      }
    },

    onPermissionResponse(approved: boolean) {
      setPendingPermission(null);
      if (phase !== 'waiting-permission') return;

      if (approved) {
        // Continue with post-permission messages (index 6 onward)
        phase = 'post-permission';
        setAgentStatus('running');
        playMessages(DEMO_MESSAGES, 6);
      } else {
        // Permission denied — agent acknowledges
        setAgentStatus('running');
        schedule(() => {
          addMessage({
            id: `demo-denied-${Date.now()}`,
            time: Date.now(),
            role: 'agent',
            event: { type: 'text', content: 'Understood, I won\'t make that edit. Let me know if you\'d like me to try a different approach.' },
          });
          setAgentStatus('idle');
          phase = 'done';
        }, 800);
      }
    },

    stop() {
      for (const t of timers) clearTimeout(t);
      timers.length = 0;
    },
  };
}

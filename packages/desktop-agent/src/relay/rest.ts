export class RelayRestClient {
  constructor(private baseUrl: string, private token: string) {}

  private headers() {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` };
  }

  async createSession(encryptedDataKey: string, workdir?: string): Promise<{ sessionId: string }> {
    const res = await fetch(`${this.baseUrl}/v1/sessions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ encryptedDataKey, workdir }),
    });
    if (!res.ok) throw new Error(`Failed to create session: ${res.status} ${await res.text()}`);
    return res.json();
  }

  async postMessage(sessionId: string, seq: number, role: string, encryptedContent: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/v1/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ seq, role, content: { t: 'encrypted', c: encryptedContent } }),
    });
    if (!res.ok) throw new Error(`Failed to post message: ${res.status}`);
  }

  async registerPushToken(token: string, sessionId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/v1/push-tokens`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ token, sessionId }),
    });
    if (!res.ok) throw new Error(`Failed to register push token: ${res.status}`);
  }
}

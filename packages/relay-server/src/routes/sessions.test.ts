import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../index.js';

describe('POST /v1/sessions', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    app = await buildApp({ testing: true });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a session and returns sessionId + encryptedDataKey', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      headers: { authorization: 'Bearer test-token' },
      payload: {
        encryptedDataKey: 'base64encodedkey==',
        workdir: '/home/user/myproject',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body);
    expect(body).toHaveProperty('sessionId');
    expect(body).toHaveProperty('encryptedDataKey', 'base64encodedkey==');
  });

  it('rejects requests without auth token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: {},
    });
    expect(res.statusCode).toBe(401);
  });
});

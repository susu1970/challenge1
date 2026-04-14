import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

describe('auth demo', () => {
  const tmpDir = path.join(os.tmpdir(), `challenge1-${Date.now()}`);
  const dataFilePath = path.join(tmpDir, 'demo-db.json');
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    await fs.mkdir(tmpDir, { recursive: true });
    app = await createApp({
      dataFilePath,
      frontendPath: path.resolve(process.cwd(), 'public'),
      rpName: 'test',
      rpID: 'localhost',
      expectedOrigin: 'http://localhost:3000',
    });
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('logs in with password and returns session list', async () => {
    const login = await request(app).post('/api/auth/password/login').send({
      subjectType: 'member',
      username: 'member.alice',
      password: 'Member123!',
      deviceLabel: 'Test Browser',
    });

    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();

    const token = login.body.token;
    const sessions = await request(app)
      .get('/api/sessions')
      .set('Authorization', `Bearer ${token}`);

    expect(sessions.status).toBe(200);
    expect(sessions.body.sessions.length).toBeGreaterThan(0);
  });
});

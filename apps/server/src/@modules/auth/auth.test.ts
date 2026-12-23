/* ── POST /auth/google tests (8c) ────────────────────────────────────────────
 * Run: npm test  (et-postgres must be up; the dev server need NOT be running).
 *
 * google.test.ts already covers the kinds of bad tokens. These tests cover the
 * way through the server: limiter → validate → checkGoogleToken → Postgres.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';

import { eq, sql } from 'drizzle-orm';

import app from '../../app.ts';
import { closeDB, db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { makeToken, useTestKeys } from '../../testing/googleToken.ts';
import { start, stop } from '../../testing/serve.ts';
import { loginLimiter } from './auth.router.ts';

type Answer = {
  status: number;
  body: {
    data: { user: { id: string; email: string } };
    error: { code: string };
  };
};

// Every token from makeToken belongs to this one person.
const isTestPerson = eq(users.googleSub, 'test-person');
const testRows = () => db.select().from(users).where(isTestPerson);

describe('POST /auth/google', () => {
  let url: string;
  let server: Server;

  before(async () => {
    ({ url, server } = await start(app));
  });

  // Every test starts the same: our test key, no tries counted, nobody saved.
  beforeEach(async () => {
    useTestKeys();
    loginLimiter.resetKey('127.0.0.1');
    await db.delete(users).where(isTestPerson);
  });

  afterEach(() => mock.restoreAll());

  after(async () => {
    await db.delete(users).where(isTestPerson);
    await stop(server);
    await closeDB();
  });

  const login = async (sent: object): Promise<Answer> => {
    const res = await fetch(`${url}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sent),
    });
    return { status: res.status, body: (await res.json()) as Answer['body'] };
  };

  test('a good token → 200, and one new user', async () => {
    const { status, body } = await login({ idToken: makeToken() });
    const rows = await testRows();

    assert.equal(status, 200);
    assert.equal(rows.length, 1);
    assert.deepEqual(body.data.user, { id: rows[0]?.id, email: 'person@example.com' });
  });

  test('the same person with a new email → the same user, updated', async () => {
    const first = await login({ idToken: makeToken() });
    const second = await login({ idToken: makeToken({ email: 'new@example.com' }) });
    const rows = await testRows();

    assert.equal(rows.length, 1, 'the person got a second row');
    assert.equal(rows[0]?.email, 'new@example.com');
    assert.equal(second.body.data.user.id, first.body.data.user.id);
  });

  test('eight first logins at the same moment → still one user', async () => {
    const eight = [1, 2, 3, 4, 5, 6, 7, 8];
    // Open eight database connections first. Without them the logins would wait
    // for each other, and never really run at the same moment.
    await Promise.all(eight.map(() => db.execute(sql`SELECT 1`)));

    const answers = await Promise.all(eight.map(() => login({ idToken: makeToken() })));

    assert.deepEqual(answers.filter((answer) => answer.status !== 200), []);
    assert.equal((await testRows()).length, 1);
  });

  test('a bad token → 401, and nobody saved', async () => {
    const { status, body } = await login({ idToken: makeToken({ aud: 'other-app' }) });

    assert.equal(status, 401);
    assert.equal(body.error.code, 'UNAUTHORIZED');
    assert.equal((await testRows()).length, 0, 'a bad token made a user');
  });

  test('no token → 400', async () => {
    const { status, body } = await login({});

    assert.equal(status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  test('the 11th try in a minute → 429, even with a good token', async () => {
    for (let i = 1; i <= 10; i++) await login({});
    const { status, body } = await login({ idToken: makeToken() });

    assert.equal(status, 429);
    assert.equal(body.error.code, 'RATE_LIMITED');
  });
});
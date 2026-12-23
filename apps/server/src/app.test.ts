/* ── Bad input, against the real server ──────────────────────────────────────
 * Run: npm test  (et-postgres must be up; the dev server need NOT be running).
 *
 * expense.test.ts covers what Zod refuses. These three cover what gets past
 * Zod: a body that is too big, a character that Postgres can't store, and a
 * query that never ends.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { like, sql } from 'drizzle-orm';

import app from './app.ts';
import { closeDB, db } from './db/index.ts';
import { expenses } from './db/schema.ts';
import { start, stop } from './testing/serve.ts';

// Passes every rule in expenseSchema. Each test breaks one thing in it.
const goodExpense = {
  id: `test-bad-${Date.now()}`,
  title: 'Lunch',
  amountMinor: 12000,
  currencyCode: 'BDT',
  createdAt: Date.now(),
  categoryId: 'food',
};

type ErrorBody = { error: { code: string; message: string } };

describe('bad input', () => {
  let url: string;
  let server: Server;

  before(async () => {
    ({ url, server } = await start(app));
  });

  after(async () => {
    await stop(server);
    // A row is saved only when a test fails. Remove it either way.
    await db.delete(expenses).where(like(expenses.id, 'test-bad-%'));
    await closeDB();
  });

  const post = (body: unknown): Promise<globalThis.Response> =>
    fetch(`${url}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  test('a body of 100 KB → 400', async () => {
    // expenseSchema ignores unknown fields, so `junk` alone is no reason for a
    // 400. Only the size limit in app.ts can refuse this body.
    const res = await post({ ...goodExpense, junk: 'x'.repeat(100_000) });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 400);
    assert.equal(body.error.message, 'Request body is too large');
  });

  test('a character Postgres cannot store → 400, not 500', async () => {
    // \u0000 is the zero byte. JavaScript and Zod accept it inside a text.
    const res = await post({ ...goodExpense, title: 'Lu\u0000nch' });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  test('the time limit for one query is 5 seconds', async () => {
    // SHOW asks Postgres for one of its settings. '0' would mean "no limit".
    const { rows } = await db.execute(sql`SHOW statement_timeout`);

    assert.equal(rows[0]?.statement_timeout, '5s');
  });
});
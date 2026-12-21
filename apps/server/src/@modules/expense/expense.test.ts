/* ── POST /expenses tests (7f) ───────────────────────────────────────────────
 * Run: npm test  (et-postgres must be up; the dev server need NOT be running).
 *
 * This uses the REAL app.ts, so it tests the whole path a phone request takes:
 * router → validate → controller → Postgres → errorHandler.
 * Every row it writes has an id starting with 'test-7f-', and all of them are
 * deleted at the end.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { eq, like } from 'drizzle-orm';

import app from '../../app.ts';
import { closeDB, db } from '../../db/index.ts';
import { expenses } from '../../db/schema.ts';
import { start, stop } from '../../testing/serve.ts';

// A new id each run, so a row left by an earlier run can't change the result.
const id = `test-7f-${Date.now()}`;

const goodExpense = {
  id,
  title: ' Lunch ',
  amountMinor: 12000,
  currencyCode: 'BDT',
  createdAt: Date.now(),
  categoryId: 'food',
};

// How many rows in Postgres have this id. 0 or 1.
async function rowsWithId(rowId: string): Promise<number> {
  const rows = await db.select().from(expenses).where(eq(expenses.id, rowId));
  return rows.length;
}

describe('POST /expenses', () => {
  let url: string;
  let server: Server;

  before(async () => {
    ({ url, server } = await start(app));
  });

  after(async () => {
    await stop(server);
    await db.delete(expenses).where(like(expenses.id, 'test-7f-%'));
    await closeDB();
  });

  const post = (body: unknown): Promise<globalThis.Response> =>
    fetch(`${url}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  test('a good expense → 201, and one row in Postgres', async () => {
    const res = await post(goodExpense);
    const body = (await res.json()) as { data: { title: string } };

    assert.equal(res.status, 201);
    assert.equal(body.data.title, 'Lunch', 'the title was not trimmed');
    assert.equal(await rowsWithId(id), 1);
  });

  test('the same expense again → 409, and still one row', async () => {
    const res = await post(goodExpense);
    const body = (await res.json()) as { error: { code: string } };

    assert.equal(res.status, 409);
    assert.equal(body.error.code, 'CONFLICT');
    assert.equal(await rowsWithId(id), 1, 'the expense was saved twice');
  });

  test('a negative amount → 400, and nothing saved', async () => {
    const badId = `${id}-bad`;
    const res = await post({ ...goodExpense, id: badId, amountMinor: -5 });
    const body = (await res.json()) as { error: { code: string } };

    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(await rowsWithId(badId), 0, 'a bad expense reached the database');
  });
});
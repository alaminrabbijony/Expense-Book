/* ── errorHandler tests (7d) ─────────────────────────────────────────────────
 * Run: npm test  (from apps/server, with et-postgres up; the server need NOT
 * be running — each block starts its own app on a free port and closes it).
 *
 * Two apps, on purpose:
 *  - the REAL app (app.ts) for broken JSON, because what is being tested is
 *    where express.json() sits relative to the error handler in the real file;
 *  - a SMALL test-only app for the duplicate id, because the real app has no
 *    insert route until 7f. It still uses the real `db` and the real
 *    `errorHandler`, so the error that reaches the handler is exactly the one
 *    drizzle throws.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';

import { eq } from 'drizzle-orm';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';

import app from '../app.ts';
import { closeDB, db } from '../db/index.ts';
import { expenses } from '../db/schema.ts';
import { errorHandler } from './errorHandler.ts';

/* The parts of the envelope these tests read. `res.json()` returns unknown,
   so the shape is asserted by the tests below, not trusted from this type. */
type ErrorBody = {
  status: string;
  error: { code: string; message: string; requestId: string };
};

/* ── Start an app on a free port ─────────────────────────────────────────────
 * Port 0 = the operating system picks any free port, so a test never collides
 * with a dev server on 4000. Express 5 passes a listen failure to the callback
 * (the Session 39 bug), so the error is checked here too.
 * ─────────────────────────────────────────────────────────────────────────── */
async function start(a: Express): Promise<{ url: string; server: Server }> {
  return new Promise((resolve, reject) => {
    const server = a.listen(0, '127.0.0.1', (err?: Error) => {
      if (err) {
        reject(err);
        return;
      }
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}`, server });
    });
  });
}

/* close() resolves only when every connection has ended. Forget it and the
   test run never exits — the known weakness of option C. */
function stop(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

// One pool for the whole file, closed once at the very end. If it stayed
// open, the run could wait on it instead of exiting.
after(async () => {
  await closeDB();
});

/* ════════════════════════════════════════════════════════════════════════════
   1. A repeated id → 409 CONFLICT
   The ⭐ test of 7d. drizzle-orm 0.45 wraps the Postgres error, so the
   23505 is on err.cause.code. A handler that reads err.code sees undefined
   and answers 500 — and this test goes red.
════════════════════════════════════════════════════════════════════════════ */
describe('duplicate id', () => {
  // A fresh id per run: a row left behind by a crashed run can never be the
  // reason this test passes or fails.
  const id = `test-dup-${Date.now()}`;
  const row = {
    id,
    title: 'duplicate-id test',
    amountMinor: 100,
    currencyCode: 'BDT',
    createdAt: Date.now(),
    categoryId: null,
  };

  const dupApp = express();
  dupApp.use(express.json());
  dupApp.use((req: Request, _res: Response, next: NextFunction) => {
    req.requestId = 'test-request-id'; // errorHandler puts this in the envelope
    next();
  });
  // The shape 7f's POST /expenses will have: one insert. The row is already
  // there (see `before`), so this insert is the second one.
  dupApp.post('/insert', async (_req: Request, res: Response) => {
    await db.insert(expenses).values(row);
    res.status(201).json({ status: 'success' });
  });
  dupApp.use(errorHandler);

  let url = '';
  let server: Server | undefined;

  before(async () => {
    await db.insert(expenses).values(row); // the first insert, outside HTTP
    ({ url, server } = await start(dupApp));
  });

  after(async () => {
    if (server) await stop(server);
    await db.delete(expenses).where(eq(expenses.id, id));
  });

  test('the same id twice → 409 CONFLICT in the one envelope', async () => {
    const res = await fetch(`${url}/insert`, { method: 'POST' });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 409);
    assert.equal(body.status, 'fail');
    assert.equal(body.error.code, 'CONFLICT');
    assert.equal(body.error.requestId, 'test-request-id');
  });
});

/* ════════════════════════════════════════════════════════════════════════════
   2. Broken JSON → 400 VALIDATION_ERROR
   Uses the REAL app. express.json() runs before any route, so the path does
   not matter: the body fails to parse before routing starts.
════════════════════════════════════════════════════════════════════════════ */
describe('broken JSON body', () => {
  let url = '';
  let server: Server | undefined;

  before(async () => {
    ({ url, server } = await start(app));
  });

  after(async () => {
    if (server) await stop(server);
  });

  test('an unparseable body → 400 VALIDATION_ERROR, not a masked 500', async () => {
    const res = await fetch(`${url}/anything`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"title": ', // cut off mid-object
    });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 400);
    assert.equal(body.status, 'fail');
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    // The request id must survive a body that fails to parse. It does only
    // if the request-context middleware runs BEFORE express.json() in
    // app.ts. With the old order this was undefined, JSON.stringify dropped
    // the key, and the header was missing too.
    assert.equal(typeof body.error.requestId, 'string');
    assert.equal(body.error.requestId, res.headers.get('x-request-id'));
  });
});
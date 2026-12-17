/* ── validate tests (7e) ─────────────────────────────────────────────────────
 * Run: npm test  (from apps/server). This file needs no database.
 *
 * It builds its own small app with the same three pieces a real route has:
 * router → validate → controller. The schema is made up for the test; the
 * real expense schema and the real POST /expenses arrive at 7f.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';

import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';


import { errorHandler } from './errorHandler.ts';
import { validate } from './validate.ts';
import { start, stop } from '../testing/serve.ts';

const testSchema = z.object({
  title: z.string().trim().min(1),
  amountMinor: z.number().int().positive(),
});
type TestInput = z.output<typeof testSchema>;

type ErrorBody = {
  status: string;
  error: {
    code: string;
    requestId: string;
    details: { field: string; message: string }[];
  };
};

/* Every body the controller was given. Its length is how many times the
   controller ran — the 400 alone does not prove the controller was skipped. */
let controllerGot: unknown[] = [];

const controller = (req: Request<Request['params'], unknown, TestInput>, res: Response): void => {
  controllerGot.push(req.body);
  res.status(201).json({ status: 'success', data: req.body });
};

const router = express.Router();
router.post('/', validate(testSchema), controller);

const app = express();
app.use((req: Request, _res: Response, next: NextFunction) => {
  req.requestId = 'test-request-id';
  next();
});
app.use(express.json());
app.use('/things', router);
app.use(errorHandler);

describe('validate', () => {
  let url: string;
  let server: Server;

  before(async () => {
    ({ url, server } = await start(app));
  });
  after(async () => {
    await stop(server);
  });
  beforeEach(() => {
    controllerGot = [];
  });

  const post = (body: unknown): Promise<globalThis.Response> =>
    fetch(`${url}/things`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  test('a good body reaches the controller, cleaned', async () => {
    const res = await post({ title: '  Lunch  ', amountMinor: 12000, extra: 'not in the schema' });

    assert.equal(res.status, 201);
    // Spaces trimmed and `extra` gone: the controller got the schema's
    // output, not the raw body.
    assert.deepEqual(controllerGot, [{ title: 'Lunch', amountMinor: 12000 }]);
  });

  test('a bad body → 400 VALIDATION_ERROR, and the controller never runs', async () => {
    const res = await post({ title: '', amountMinor: -5 });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 400);
    assert.equal(body.status, 'fail');
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.requestId, 'test-request-id');
    // Both problems at once, so the phone can mark both fields in one go.
    assert.deepEqual(
      body.error.details.map((d) => d.field),
      ['title', 'amountMinor'],
    );
    assert.equal(controllerGot.length, 0, 'the controller ran on a bad body');
  });

  test('no body at all → 400, not a crash', async () => {
    const res = await fetch(`${url}/things`, { method: 'POST' });
    const body = (await res.json()) as ErrorBody;

    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(
      body.error.details.map((d) => d.field),
      ['(body)'],
    );
    assert.equal(controllerGot.length, 0, 'the controller ran with no body');
  });
});
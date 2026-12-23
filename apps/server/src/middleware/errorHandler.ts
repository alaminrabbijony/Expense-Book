import type { NextFunction, Request, Response } from 'express';

import env from '../config/env.ts';
import {
  AppError,
  ConflictError,
  type ErrorCode,
  InternalError,
  ValidationError,
} from '../lib/errors.ts';
import { logger } from '../lib/logger.ts';

/* ── Error types, and their icons ────────────────────────────────────────────
 * DOMAIN:  an AppError we threw on purpose (404), or a client mistake we
 *          translated into one (broken JSON → 400). Expected.
 * INFRA:   a database error translated into an AppError (23505 → 409).
 *          Expected, but it came from Postgres, not from our own code.
 * UNKNOWN: anything else. A bug — read the stack.
 *
 * The icon goes at the start of the log MESSAGE only. Meaning lives in the
 * plain-text fields `errType` and `code`, so a log search never depends on an
 * emoji, and a terminal that cannot draw one loses nothing but decoration.
 * ─────────────────────────────────────────────────────────────────────────── */
type ErrType = 'DOMAIN' | 'INFRA' | 'UNKNOWN';

const ICON: Record<ErrType, string> = {
  DOMAIN: '🟡',
  INFRA: '🔌',
  UNKNOWN: '💥',
};

/* ── The one envelope ────────────────────────────────────────────────────────
 * Every error response this server sends has this shape, because this file
 * is the only place an error response is built. Routes, the 404 and (7e)
 * validate THROW; they never call res.status().json() for an error.
 * ─────────────────────────────────────────────────────────────────────────── */
type ErrorBody = {
  status: 'fail' | 'error';
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: Record<string, unknown> | unknown[];
    stack?: string;
  };
};

/* What Step 2 decides about an error: what the client gets (appErr), how it
   is logged (errType), and anything extra the LOG needs that the response
   must not carry (logExtra). */
type Classified = {
  appErr: AppError;
  errType: ErrType;
  logExtra?: Record<string, unknown>;
};

/* ── Catcher 1: Postgres error codes ─────────────────────────────────────────
 * Postgres names every failure with a five-character SQLSTATE code.
 * 23505 = unique_violation: a row with this key already exists.
 *
 * drizzle-orm 0.45 does NOT hand us pg's error. It throws its own wrapper
 * ("Failed query: insert into …"), whose `code` is undefined, and puts pg's
 * error on `.cause`. So the code is read from err.cause.code. Reading
 * err.code here is the planted fault of checkpoint run 4: the test goes red.
 *
 * Every query goes through `db` (db/index.ts), so every database error
 * arrives wrapped. There is deliberately no fallback to err.code — a
 * fallback would let the test pass for the wrong reason.
 * ─────────────────────────────────────────────────────────────────────────── */
const PG_UNIQUE_VIOLATION = '23505';

type PgInfo = { code: string; constraint?: string };

function readPgError(err: unknown): PgInfo | undefined {
  const pgErr = typeof err === 'object' && err !== null && 'cause' in err ? err.cause : undefined;

  if (typeof pgErr !== 'object' || pgErr === null) return undefined;
  const code = 'code' in pgErr ? pgErr.code : undefined;
  if (typeof code !== 'string') return undefined;

  // `constraint` names which unique rule fired (expenses_pkey). It goes in
  // the LOG only: it is a piece of the schema, and the phone has no use for it.
  const constraint = 'constraint' in pgErr ? pgErr.constraint : undefined;
  return typeof constraint === 'string' ? { code, constraint } : { code };
}

/* ── Catcher 2: a value that Postgres refuses ────────────────────────────────
 *   22021  a character it can't store (the zero byte)
 *   22P02  a text that should be a number or an id, but isn't one
 *   23514  a broken CHECK rule (step 8d adds the first one)
 * Sending the same value again can never work, so these three are a 400.
 *
 * 23502, a missing value, is left out on purpose. validate has already checked
 * the body, so a value that is missing by now is our own bug, and stays a 500.
 * ─────────────────────────────────────────────────────────────────────────── */
const PG_BAD_VALUE = new Set(['22021', '22P02', '23514']);

/* ── Catcher 3: a body that express.json() refuses ───────────────────────────
 * It throws its own error with a `type` on it (body-parser 2.4, lib/read.js).
 * Not an AppError, so without this it left as a masked 500, which blames the
 * server for the client's bytes.
 *
 * The check is on `type`, not on `instanceof SyntaxError`: a JSON.parse
 * inside our OWN code also throws SyntaxError, and that one IS a bug.
 * ─────────────────────────────────────────────────────────────────────────── */
const BODY_ERRORS: Record<string, string> = {
  'entity.parse.failed': 'Request body is not valid JSON',
  'entity.too.large': 'Request body is too large',
};

function readBodyError(err: unknown): string | undefined {
  const type = typeof err === 'object' && err !== null && 'type' in err ? err.type : undefined;
  return typeof type === 'string' ? BODY_ERRORS[type] : undefined;
}

/* ── Step 2, as one function ─────────────────────────────────────────────────
 * Assign, never throw: a throw inside the error handler has no error handler
 * left to catch it. Order matters — our own AppErrors first, then the
 * translations, and only then the fallback that calls it a bug.
 * ─────────────────────────────────────────────────────────────────────────── */
function classify(err: unknown): Classified {
  if (err instanceof AppError) return { appErr: err, errType: 'DOMAIN' };

  const pg = readPgError(err);
  if (pg?.code === PG_UNIQUE_VIOLATION) {
    return {
      appErr: new ConflictError('This record already exists'),
      errType: 'INFRA',
      logExtra: { pg },
    };
  }
  if (pg && PG_BAD_VALUE.has(pg.code)) {
    return {
      appErr: new ValidationError('The data was refused by the database'),
      errType: 'INFRA',
      logExtra: { pg },
    };
  }

  const bodyError = readBodyError(err);
  if (bodyError) return { appErr: new ValidationError(bodyError), errType: 'DOMAIN' };

  // Everything else is a bug. The ORIGINAL goes in the log — message and
  // stack — because the response will not carry it. Any other pg code
  // (a NOT NULL violation, say) lands here too, until we choose to map it.
  return {
    appErr: new InternalError(),
    errType: 'UNKNOWN',
    logExtra: {
      original:
        err instanceof Error
          ? { name: err.name, message: err.message, stack: err.stack }
          : { raw: err },
    },
  };
}

/* ── Global error handler ────────────────────────────────────────────────────
 * Express recognises an error handler by its FOUR parameters. Remove `next`
 * and Express treats this as ordinary middleware: errors skip it silently.
 * Registered last in app.ts.
 * ─────────────────────────────────────────────────────────────────────────── */
export const errorHandler = (err: unknown, req: Request, res: Response, next: NextFunction): void => {
  // Step 1. Part of the response already went out (a stream failed midway).
  // A second status line is impossible; Express's own handler closes the
  // connection, which is the only honest thing left to do.
  if (res.headersSent) {
    next(err);
    return;
  }

  // Step 2. Classify.
  const { appErr, errType, logExtra } = classify(err);

  // Step 3. Log once. 4xx is the client's mistake → warn. 5xx is ours → error.
  const logContext = {
    requestId: req.requestId,
    errType,
    code: appErr.code,
    statusCode: appErr.statusCode,
    method: req.method,
    path: req.path,
    ...logExtra,
  };
  const line = `${ICON[errType]} ${appErr.code}: ${appErr.message}`;
  if (appErr.statusCode >= 500) logger.error(logContext, line);
  else logger.warn(logContext, line);

  // Step 4. Build the response. A 5xx never carries its message or details:
  // either could hold internals (a query, a value, a path on disk).
  const isSafe = appErr.statusCode < 500;
  const body: ErrorBody = {
    status: appErr.status,
    error: {
      code: appErr.code,
      message: isSafe ? appErr.message : 'An unexpected error occurred',
      requestId: req.requestId,
    },
  };
  if (isSafe && appErr.details !== undefined) body.error.details = appErr.details;

  // Development only: the stack of what was actually thrown. It starts with
  // the original message, so in development a 500 is NOT fully masked — on
  // purpose. Production never sends it.
  if (env.NODE_ENV === 'development' && err instanceof Error && err.stack) {
    body.error.stack = err.stack;
  }

  res.status(appErr.statusCode).json(body);
};
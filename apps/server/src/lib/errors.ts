/* ── Error codes ─────────────────────────────────────────────────────────────
 * Every error this API returns carries one of these. The phone switches on
 * `code`, never on `message`, so adding a code is a change to the contract
 * with the phone.
 * ─────────────────────────────────────────────────────────────────────────── */
export type ErrorCode =
  | 'VALIDATION_ERROR' //    400 — the body has the wrong shape (7e)
  | 'UNAUTHORIZED' //        401 — we don't accept who you say you are (8c)
  | 'NOT_FOUND' //           404 — no such route or row
  | 'CONFLICT' //            409 — a repeated id (7d)
  | 'RATE_LIMITED' //        429 — too many tries in a short time (8c)
  | 'INTERNAL_ERROR' //      500 — a bug. The client never sees why
  | 'SERVICE_UNAVAILABLE'; // 503 — something we need is down. Try later (8c)

type Details = Record<string, unknown> | unknown[];

/* ── AppError ────────────────────────────────────────────────────────────────
 * The POS system's base class, unchanged in shape. Every error we throw ON
 * PURPOSE is a subclass. The constructor is protected, so `new AppError()`
 * does not compile: only a subclass, which fixes statusCode and code
 * together, can be thrown.
 *
 * Plain class fields, not constructor parameter properties: Node strips
 * types to run this file, and parameter properties cannot be stripped.
 * ─────────────────────────────────────────────────────────────────────────── */
export class AppError extends Error {
  readonly status: 'fail' | 'error';
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details: Details | undefined;

  protected constructor(message: string, statusCode: number, code: ErrorCode, details?: Details) {
    super(message);
    // 'fail' = the client sent something wrong (4xx); 'error' = we broke (5xx).
    // Same word pair as the success envelope's `status: 'success'`.
    this.status = statusCode >= 500 ? 'error' : 'fail';
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/* ── The subclasses ──────────────────────────────────────────────────────────
 * Each one locks its status and code; a caller only chooses the message.
 * Every one has a default message, so a response never says `undefined`.
 * ─────────────────────────────────────────────────────────────────────────── */
export class ValidationError extends AppError {
  constructor(message = 'Invalid request data', details?: Details) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Request conflicts with current state', details?: Details) {
    super(message, 409, 'CONFLICT', details);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = 'Too many requests, please slow down') {
    super(message, 429, 'RATE_LIMITED');
  }
}

/* InternalError is ASSIGNED by the error handler to anything that is not an
   AppError. Nothing throws it on purpose: a bug is, by definition, not on
   purpose. */
export class InternalError extends AppError {
  constructor(message = 'An unexpected error occurred') {
    super(message, 500, 'INTERNAL_ERROR');
  }
}

/* Not a bug: something outside this server is down. The errorHandler hides the
   message of every 5xx from the client, so the phone goes by the code. */
export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable') {
    super(message, 503, 'SERVICE_UNAVAILABLE');
  }
}
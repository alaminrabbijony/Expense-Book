import { googleLoginSchema } from '@et/shared/auth';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';

import { RateLimitedError } from '../../lib/errors.ts';
import { validate } from '../../middleware/validate.ts';
import { loginWithGoogle } from './auth.controller.ts';

/* ── At most 10 login tries a minute from one address ────────────────────────
 * The numbers are the POS system's (authLimiter). One difference: that one
 * writes its own answer. This one hands an error to next(), so errorHandler
 * writes the answer, like for every other error on this server.
 *
 * Exported for auth.test.ts, which has to start each test from zero.
 * ─────────────────────────────────────────────────────────────────────────── */
export const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new RateLimitedError('Too many login tries. Try again in a minute.'));
  },
});

const authRouter = Router();

// The limiter comes first, so a bad body counts as a try too.
authRouter.post('/google', loginLimiter, validate(googleLoginSchema), loginWithGoogle);

export default authRouter;
import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

import { ValidationError } from '../lib/errors.ts';

/* ── validate ────────────────────────────────────────────────────────────────
 * Give it a Zod schema; it gives back a middleware. Put that middleware
 * between the route's path and its controller:
 *
 *   router.post('/', validate(schema), controller)
 *
 * Same idea as the POS system's validate, with two differences:
 *
 * 1. It THROWS instead of answering. The POS system's version built its own
 *    400 here, which is how that server ended up with three error shapes.
 *
 * 2. It puts the checked data back on req.body. The POS system used a second
 *    field (req.validatedBody, typed `any`) plus a rule: never read req.body.
 *    Here the raw body is gone, so nobody has to remember the rule.
 * ─────────────────────────────────────────────────────────────────────────── */

export function validate<S extends z.ZodType>(schema: S) {
  return (
    // The third slot is the type of req.body. A controller that expects a
    // different type for a field (amountMinor as a string, say) is a typecheck
    // error. A controller that expects a field the schema does NOT have is not
    // caught, so a controller takes its type from the schema: z.output<…>.
    req: Request<Request['params'], unknown, z.output<S>>,
    _res: Response,
    next: NextFunction,
  ): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        // An empty path means the body itself is wrong (missing, or a list
        // instead of an object), so there is no field to name.
        field: issue.path.join('.') || '(body)',
        message: issue.message,
      }));

      // throw also ENDS this function. Answering here with res.status(400) and
      // forgetting `return` would not: next() below would still run, and so
      // would the controller, on a bad body.
       throw new ValidationError('Invalid request data', details);
   // _res.status(400).json({ status: 'fail', error: { code: 'VALIDATION_ERROR', requestId: req.requestId, details } }); // PLANTED FAULT
    }

    req.body = result.data;
    next();
  };
}
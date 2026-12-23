import type { GoogleLoginInput } from '@et/shared/auth';
import type { Request, Response } from 'express';

import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { checkGoogleToken } from './google.ts';

// validate has already run, so req.body is a clean GoogleLoginInput.
export const loginWithGoogle = async (
  req: Request<object, unknown, GoogleLoginInput>,
  res: Response,
): Promise<void> => {
  const { sub, email } = await checkGoogleToken(req.body.idToken);

  // One statement, not "look first, then add". Two logins at the same moment
  // could both look, both find nobody, and both try to add the same person.
  const [user] = await db
    .insert(users)
    .values({ googleSub: sub, email })
    .onConflictDoUpdate({ target: users.googleSub, set: { email } })
    .returning({ id: users.id, email: users.email });

  res.status(200).json({ status: 'success', data: { user } });
};
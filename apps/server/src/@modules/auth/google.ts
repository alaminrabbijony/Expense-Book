import { OAuth2Client } from 'google-auth-library';

import env from '../../config/env.ts';
import { ServiceUnavailableError, UnauthorizedError } from '../../lib/errors.ts';

/* ── Is this token really from Google? ───────────────────────────────────────
 * Google signs every ID token with a private key that only Google has. It
 * publishes the public keys that belong to it. A public key can check a
 * signature, but it can't make one.
 *
 * The POS system's jwt.verify(token, SECRET) can't do this job: there, one
 * secret both signs and checks. We share no secret with Google.
 * ─────────────────────────────────────────────────────────────────────────── */

// The library tries three times. With 2 seconds for each try, a Google that
// never answers becomes a 503 after about 7 seconds. The phone waits 10.
// Exported for the tests, which give it a test key in place of Google's.
export const googleClient = new OAuth2Client({ transporterOptions: { timeout: 2_000 } });

/* Why the library said no. Its messages can hold the whole token or the
 * person's email, like this one:
 *   Token used too late, 1798… > 1797…: {"email":"…"}
 * So only the words before the first comma or colon may go in our log. */
const reasonOf = (err: unknown): string =>
  err instanceof Error ? (err.message.split(/[,:]/)[0] ?? '') : 'unknown';

/**
 * Check a token, and say whose it is.
 * Throws a 503 if Google can't be reached, and a 401 if the token is bad.
 */
export async function checkGoogleToken(
  idToken: string,
): Promise<{ sub: string; email: string }> {
  // Step 1. Get Google's public keys. verifyIdToken would do this by itself,
  // but it throws the same plain Error for "Google is down" and "bad token".
  // Here, a failure can only mean the first one.
  // The library keeps the keys until they expire, so most logins skip the wait.
  try {
    await googleClient.getFederatedSignonCertsAsync();
  } catch {
    throw new ServiceUnavailableError('Could not get the public keys from Google');
  }

  // Step 2. Check the signature, the dates, and which app the token is for.
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      // Without this line, a token made for ANY app would be accepted.
      audience: env.GOOGLE_WEB_CLIENT_ID,
    });
    const person = ticket.getPayload();
    if (!person?.email) throw new Error('No email in the token');

    return { sub: person.sub, email: person.email };
  } catch (err) {
    throw new UnauthorizedError(`Google sign-in refused: ${reasonOf(err)}`);
  }
}
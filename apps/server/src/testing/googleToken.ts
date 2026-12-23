import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { mock } from 'node:test';

import { googleClient } from '../@modules/auth/google.ts';
import env from '../config/env.ts';

/* ── Tokens for tests ────────────────────────────────────────────────────────
 * We can't sign as Google, because its private key is secret. So the tests have
 * a key pair of their own. They sign with the private key, and useTestKeys()
 * gives the library the public key in place of Google's.
 * Used by tests only, never by server.ts.
 * ─────────────────────────────────────────────────────────────────────────── */
const testKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });

// From here on, the library trusts our test key. mock.restoreAll() undoes it.
export function useTestKeys(): void {
  mock.method(googleClient, 'getFederatedSignonCertsAsync', async () => ({
    certs: { 'test-key': testKeys.publicKey.export({ type: 'spki', format: 'pem' }) },
    format: 'PEM',
  }));
}

/* Build a token the way Google does: two pieces of JSON, and a signature over
   both. `changes` replaces fields in the second piece, to make a bad token. */
export function makeToken(changes: object = {}, key: KeyObject = testKeys.privateKey): string {
  const encode = (json: object): string => Buffer.from(JSON.stringify(json)).toString('base64url');
  const now = Math.floor(Date.now() / 1000); // a token counts in seconds

  const head = encode({ alg: 'RS256', kid: 'test-key' });
  const body = encode({
    iss: 'https://accounts.google.com', // who made it
    aud: env.GOOGLE_WEB_CLIENT_ID, //      which app it is for
    sub: 'test-person', //                 whose it is
    email: 'person@example.com',
    iat: now, //                           when it was made
    exp: now + 3600, //                    when it ends
    ...changes,
  });
  const signature = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');

  return `${head}.${body}.${signature}`;
}
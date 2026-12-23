/* ── checkGoogleToken tests (8c) ─────────────────────────────────────────────
 * Run: npm test  (this file needs no database and no internet).
 *
 * The checks are the library's real ones. Only Google's keys are replaced, by
 * a test key from testing/googleToken.ts.
 * ─────────────────────────────────────────────────────────────────────────── */
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import { makeToken, useTestKeys } from '../../testing/googleToken.ts';
import { checkGoogleToken, googleClient } from './google.ts';

const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
const twoHoursAgo = Math.floor(Date.now() / 1000) - 7200;

// What is wrong with the token, the token, and the reason we expect. Without
// the reason, a test could pass because its token was refused for something else.
const badTokens = [
  ['made for another app', makeToken({ aud: 'other-app' }), 'Wrong recipient'],
  ['signed by a stranger', makeToken({}, stranger.privateKey), 'Invalid token signature'],
  ['too old', makeToken({ iat: twoHoursAgo, exp: twoHoursAgo + 3600 }), 'Token used too late'],
  ['not made by Google', makeToken({ iss: 'https://example.com' }), 'Invalid issuer'],
  ['just a word', 'hello', 'Wrong number of segments in token'],
] as const;

describe('checkGoogleToken', () => {
  beforeEach(useTestKeys);
  afterEach(() => mock.restoreAll());

  test('a good token → whose it is', async () => {
    const person = await checkGoogleToken(makeToken());

    assert.deepEqual(person, { sub: 'test-person', email: 'person@example.com' });
  });

  for (const [problem, token, reason] of badTokens) {
    test(`a token that is ${problem} → 401`, async () => {
      await assert.rejects(checkGoogleToken(token), {
        statusCode: 401,
        message: `Google sign-in refused: ${reason}`,
      });
    });
  }

  test('Google cannot be reached → 503', async () => {
    mock.method(googleClient, 'getFederatedSignonCertsAsync', async () => {
      throw new Error('no internet');
    });

    await assert.rejects(checkGoogleToken(makeToken()), { statusCode: 503 });
  });
});
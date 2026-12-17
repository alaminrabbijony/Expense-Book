import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Express } from 'express';

/* ── Start and stop an app for a test ────────────────────────────────────────
 * The same two functions as in errorHandler.test.ts. A second test file needs
 * them, so they live here now. Used by tests only, never by server.ts.
 * ─────────────────────────────────────────────────────────────────────────── */

// Port 0 = the operating system picks a free port, so a test never collides
// with the dev server on 4000. Express 5 reports a listen failure through this
// callback, so the error is checked.
export function start(app: Express): Promise<{ url: string; server: Server }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', (err?: Error) => {
      if (err) {
        reject(err);
        return;
      }
      const { port } = server.address() as AddressInfo;
      resolve({ url: `http://127.0.0.1:${port}`, server });
    });
  });
}

// A server left open keeps the test run from ending.
export function stop(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}
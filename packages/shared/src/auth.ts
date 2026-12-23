import { z } from 'zod';

// What the phone sends to POST /auth/google.
export const googleLoginSchema = z.object({
  // The text Google gave the phone. google.ts on the server checks what's in it.
  idToken: z.string().min(1),
});

export type GoogleLoginInput = z.output<typeof googleLoginSchema>;
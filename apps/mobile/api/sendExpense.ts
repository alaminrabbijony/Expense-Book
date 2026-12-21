import type { ExpenseInput } from "@et/shared/expense";
import { request } from "./server";

export type SendResult = { ok: true } | { ok: false; reason: string };

/**
 * Send one expense to the server.
 *
 * It never throws. The expense is already saved on the phone when this runs,
 * so a failure here is an answer, not a crash.
 */
export const sendExpense = async (
  expense: ExpenseInput,
): Promise<SendResult> => {
  try {
    const res = await request("/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(expense),
    });

    // fetch does not throw on a 400 or a 500, so we have to look.
    if (!res.ok) return { ok: false, reason: `Server answered ${res.status}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
};
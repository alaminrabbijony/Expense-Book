import { z } from 'zod';

// The rules for one expense, as the phone sends it to the server.
export const expenseSchema = z.object({
  // The phone makes the id, so the server only checks that it's there.
  id: z.string().min(1).max(64),

  // 60 = maxLength of the title field in ExpenseForm.tsx. Change both together.
  title: z.string().trim().min(1).max(60),

  // Paisa, so always a whole number. 12000 means 120 taka.
  amountMinor: z.number().int().positive(),

  // Three capital letters, like BDT.
  currencyCode: z.string().regex(/^[A-Z]{3}$/),

  // Date.now() on the phone.
  createdAt: z.number().int().positive(),

  // Can be null, because the column can be null too.
  categoryId: z.string().min(1).nullable(),
});

export type ExpenseInput = z.output<typeof expenseSchema>;
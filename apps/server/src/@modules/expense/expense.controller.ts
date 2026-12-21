import type { ExpenseInput } from '@et/shared/expense';
import type { Request, Response } from 'express';

import { db } from '../../db/index.ts';
import { expenses } from '../../db/schema.ts';

// validate has already run, so req.body is a clean ExpenseInput.
export const createExpense = async (
  req: Request<object, unknown, ExpenseInput>,
  res: Response,
): Promise<void> => {
  const [row] = await db.insert(expenses).values(req.body).returning();

  res.status(201).json({ status: 'success', data: row });
};
import { expenseSchema } from '@et/shared/expense';
import { Router } from 'express';

import { validate } from '../../middleware/validate.ts';
import { createExpense } from './expense.controller.ts';

const expenseRouter = Router();

expenseRouter.post('/', validate(expenseSchema), createExpense);

export default expenseRouter;
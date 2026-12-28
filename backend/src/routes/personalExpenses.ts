import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { fromPaise, tryToPaise } from '../utils/currency';
import { recordTransaction } from '../services/ledger';

const router = Router();

const CATEGORIES = ['food', 'shopping', 'transport', 'entertainment', 'education', 'utilities', 'health', 'other'] as const;
const categorySchema = z.string().transform((value) => value.toLowerCase()).pipe(z.enum(CATEGORIES));
const moneyInput = z.union([z.number(), z.string()]);

function parseAmount(value: unknown, label: string, allowZero = false): number {
  const paise = tryToPaise(value as any);
  if (paise === null || (!allowZero && paise <= 0) || (allowZero && paise < 0)) {
    throw ApiError.badRequest(`${label} must be ${allowZero ? 'zero or ' : ''}a positive amount with at most two decimal places`);
  }
  return paise;
}

function monthRange(month?: string): { monthKey: string; start: Date; end: Date } {
  const now = new Date();
  const key = month && /^\d{4}-\d{2}$/.test(month)
    ? month
    : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const [year, monthNumber] = key.split('-').map(Number);
  if (monthNumber < 1 || monthNumber > 12) throw ApiError.badRequest('Month must use YYYY-MM');
  const start = new Date(Date.UTC(year, monthNumber - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthNumber, 1, 0, 0, 0, 0));
  return { monthKey: key, start, end };
}

function mapPersonalExpense(expense: any) {
  const amountPaise = Number(expense.amountPaise);
  return {
    ...expense,
    amountPaise,
    amount: fromPaise(amountPaise),
  };
}

const createSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(160),
    amount: moneyInput,
    category: categorySchema.default('other'),
    date: z.string().min(1).optional(),
    description: z.string().max(500).optional(),
    idempotencyKey: z.string().max(200).optional(),
  }),
});

const updateSchema = z.object({
  params: z.object({ id: z.string() }),
  body: z.object({
    title: z.string().trim().min(1).max(160).optional(),
    amount: moneyInput.optional(),
    category: categorySchema.optional(),
    date: z.string().min(1).optional(),
    description: z.string().max(500).optional(),
  }),
});

const budgetSchema = z.object({
  body: z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    amount: moneyInput,
  }),
});

async function buildSummary(userId: string, month?: string) {
  const { monthKey, start, end } = monthRange(month);
  const now = new Date();
  const trendStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

  const [monthExpenses, budget, trendExpenses] = await Promise.all([
    prisma.personalExpense.findMany({
      where: { userId, deletedAt: null, date: { gte: start, lt: end } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.personalBudget.findUnique({ where: { userId_month: { userId, month: monthKey } } }),
    prisma.personalExpense.findMany({
      where: { userId, deletedAt: null, date: { gte: trendStart, lt: end } },
      select: { amountPaise: true, category: true, date: true },
    }),
  ]);

  const totalSpentPaise = monthExpenses.reduce((sum, expense) => sum + Number(expense.amountPaise), 0);
  const categoryBreakdown = CATEGORIES.map((category) => {
    const spentPaise = monthExpenses
      .filter((expense) => expense.category === category)
      .reduce((sum, expense) => sum + Number(expense.amountPaise), 0);
    return {
      category,
      spentPaise,
      spent: fromPaise(spentPaise),
      percentage: totalSpentPaise > 0 ? Math.round((spentPaise / totalSpentPaise) * 1000) / 10 : 0,
    };
  });

  const budgetPaise = budget ? Number(budget.amountPaise) : 0;
  const remainingPaise = Math.max(0, budgetPaise - totalSpentPaise);

  const trends: Array<{ month: string; spentPaise: number; spent: any }> = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    const spentPaise = trendExpenses
      .filter((expense) => {
        const d = new Date(expense.date);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}` === key;
      })
      .reduce((sum, expense) => sum + Number(expense.amountPaise), 0);
    trends.push({ month: key, spentPaise, spent: fromPaise(spentPaise) });
  }

  return {
    month: monthKey,
    expenses: monthExpenses.map(mapPersonalExpense),
    summary: {
      month: monthKey,
      totalSpentPaise,
      totalSpent: fromPaise(totalSpentPaise),
      budgetPaise,
      budget: fromPaise(budgetPaise),
      remainingPaise,
      remaining: fromPaise(remainingPaise),
      utilizationPercent: budgetPaise > 0 ? Math.round((totalSpentPaise / budgetPaise) * 1000) / 10 : 0,
      overBudget: budgetPaise > 0 && totalSpentPaise > budgetPaise,
      categoryBreakdown,
      trends,
    },
  };
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const data = await buildSummary(req.user!.id, typeof req.query.month === 'string' ? req.query.month : undefined);
  res.json(data);
}));

router.get('/summary', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const data = await buildSummary(req.user!.id, typeof req.query.month === 'string' ? req.query.month : undefined);
  res.json({ summary: data.summary });
}));

router.post('/', authenticate, validate(createSchema), asyncHandler(async (req: Request, res: Response) => {
  const { title, amount, category, date, description } = req.body;
  const idempotencyKey = String(req.header('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;
  const amountPaise = parseAmount(amount, 'Amount');

  if (idempotencyKey) {
    const existing = await prisma.personalExpense.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.userId !== req.user!.id) throw ApiError.forbidden('Not your personal expense');
      return res.status(200).json({ expense: mapPersonalExpense(existing), idempotent: true });
    }
  }

  const expenseDate = date ? new Date(date) : new Date();
  if (Number.isNaN(expenseDate.getTime())) throw ApiError.badRequest('Invalid expense date');

  const expense = await prisma.$transaction(async (tx: any) => {
    const created = await tx.personalExpense.create({
      data: {
        userId: req.user!.id,
        title,
        amountPaise: BigInt(amountPaise),
        category,
        date: expenseDate,
        description,
        idempotencyKey,
      },
    });
    await recordTransaction(tx, {
      expenseId: null,
      amountPaise,
      type: 'PERSONAL_EXPENSE',
      status: 'RECORDED',
      description: `Personal expense "${title}"`,
      idempotencyKey: idempotencyKey ? `personal:${idempotencyKey}` : `personal:${created.id}`,
      createdBy: req.user!.id,
      metadata: { personalExpenseId: created.id, category },
    });
    return created;
  });

  res.status(201).json({ expense: mapPersonalExpense(expense) });
}));

router.patch('/:id', authenticate, validate(updateSchema), asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.personalExpense.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw ApiError.notFound('Personal expense not found');
  if (existing.userId !== req.user!.id) throw ApiError.forbidden('Not your personal expense');

  const amountPaise = req.body.amount !== undefined ? parseAmount(req.body.amount, 'Amount') : undefined;
  const date = req.body.date !== undefined ? new Date(req.body.date) : undefined;
  if (date && Number.isNaN(date.getTime())) throw ApiError.badRequest('Invalid expense date');

  const expense = await prisma.personalExpense.update({
    where: { id: existing.id },
    data: {
      ...(req.body.title !== undefined && { title: req.body.title }),
      ...(req.body.category !== undefined && { category: req.body.category }),
      ...(req.body.description !== undefined && { description: req.body.description }),
      ...(date !== undefined && { date }),
      ...(amountPaise !== undefined && { amountPaise: BigInt(amountPaise) }),
    },
  });

  res.json({ expense: mapPersonalExpense(expense) });
}));

router.delete('/:id', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.personalExpense.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.deletedAt) throw ApiError.notFound('Personal expense not found');
  if (existing.userId !== req.user!.id) throw ApiError.forbidden('Not your personal expense');
  await prisma.personalExpense.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
  res.json({ success: true });
}));

router.put('/budget', authenticate, validate(budgetSchema), asyncHandler(async (req: Request, res: Response) => {
  const { month, amount } = req.body;
  const { monthKey } = monthRange(month);
  const amountPaise = parseAmount(amount, 'Budget', true);

  if (amountPaise === 0) {
    await prisma.personalBudget.deleteMany({ where: { userId: req.user!.id, month: monthKey } });
    return res.json({ budget: null, month: monthKey });
  }

  const budget = await prisma.personalBudget.upsert({
    where: { userId_month: { userId: req.user!.id, month: monthKey } },
    update: { amountPaise: BigInt(amountPaise) },
    create: { userId: req.user!.id, month: monthKey, amountPaise: BigInt(amountPaise) },
  });

  res.json({
    budget: {
      id: budget.id,
      month: budget.month,
      amountPaise,
      amount: fromPaise(amountPaise),
    },
  });
}));

export default router;

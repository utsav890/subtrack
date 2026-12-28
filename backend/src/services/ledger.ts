export type LedgerTransactionType =
  | 'EXPENSE'
  | 'CONTRIBUTION'
  | 'ALLOCATION'
  | 'PAYMENT_REPORTED'
  | 'PAYMENT_PARTIAL'
  | 'PAYMENT_RECEIVED'
  | 'PAYMENT_FULL'
  | 'PAYMENT_REJECTED'
  | 'SETTLEMENT'
  | 'REFUND'
  | 'EXPENSE_CORRECTION'
  | 'EXPENSE_REVERSAL'
  | 'PERSONAL_EXPENSE'
  | 'REVERSAL';

export interface LedgerEntryInput {
  groupId?: string | null;
  expenseId?: string | null;
  settlementId?: string | null;
  paymentId?: string | null;
  fromMemberId?: string | null;
  toMemberId?: string | null;
  amountPaise: number;
  type: LedgerTransactionType;
  status?: string;
  description?: string | null;
  idempotencyKey?: string | null;
  reversalOfId?: string | null;
  createdBy: string;
  metadata?: Record<string, unknown> | null;
}

/**
 * Append an immutable ledger entry. Repeating the same idempotency key returns
 * the original entry instead of creating a duplicate transaction.
 */
export async function recordTransaction(db: any, input: LedgerEntryInput) {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise < 0) {
    throw new Error('Ledger amount must be a non-negative integer paise amount');
  }
  if (!db.financialTransaction) return null;

  if (input.idempotencyKey) {
    const existing = await db.financialTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return existing;
  }

  try {
    return await db.financialTransaction.create({
      data: {
        groupId: input.groupId ?? null,
        expenseId: input.expenseId ?? null,
        settlementId: input.settlementId ?? null,
        paymentId: input.paymentId ?? null,
        fromMemberId: input.fromMemberId ?? null,
        toMemberId: input.toMemberId ?? null,
        amountPaise: BigInt(input.amountPaise),
        type: input.type,
        status: input.status || 'CONFIRMED',
        description: input.description ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        reversalOfId: input.reversalOfId ?? null,
        createdBy: input.createdBy,
        metadata: input.metadata ?? undefined,
      },
    });
  } catch (error: any) {
    if (error?.code === 'P2002' && input.idempotencyKey) {
      return db.financialTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    }
    throw error;
  }
}

export async function recordExpenseLedger(
  db: any,
  params: {
    expenseId: string;
    groupId: string;
    amountPaise: number;
    title: string;
    createdBy: string;
    payers: Array<{ memberId: string; amountPaise: number }>;
    shares: Array<{ memberId: string; amountPaise: number }>;
    idempotencyKey?: string | null;
  },
) {
  const suffix = params.idempotencyKey ? `:${params.idempotencyKey}` : '';
  await recordTransaction(db, {
    groupId: params.groupId,
    expenseId: params.expenseId,
    amountPaise: params.amountPaise,
    type: 'EXPENSE',
    status: 'RECORDED',
    description: `Expense "${params.title}"`,
    idempotencyKey: `expense:${params.expenseId}${suffix}`,
    createdBy: params.createdBy,
  });

  for (const payer of params.payers) {
    if (payer.amountPaise <= 0) continue;
    await recordTransaction(db, {
      groupId: params.groupId,
      expenseId: params.expenseId,
      fromMemberId: payer.memberId,
      amountPaise: payer.amountPaise,
      type: 'CONTRIBUTION',
      description: `Contribution for "${params.title}"`,
      idempotencyKey: `expense:${params.expenseId}:contribution:${payer.memberId}${suffix}`,
      createdBy: params.createdBy,
    });
  }

  for (const share of params.shares) {
    if (share.amountPaise <= 0) continue;
    await recordTransaction(db, {
      groupId: params.groupId,
      expenseId: params.expenseId,
      fromMemberId: share.memberId,
      amountPaise: share.amountPaise,
      type: 'ALLOCATION',
      description: `Share allocation for "${params.title}"`,
      idempotencyKey: `expense:${params.expenseId}:allocation:${share.memberId}${suffix}`,
      createdBy: params.createdBy,
    });
  }
}

export async function recordPaymentReportedLedger(
  db: any,
  params: {
    paymentId: string;
    settlementId: string;
    groupId: string;
    expenseId?: string | null;
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    createdBy: string;
  },
) {
  return recordTransaction(db, {
    groupId: params.groupId,
    expenseId: params.expenseId ?? null,
    settlementId: params.settlementId,
    paymentId: params.paymentId,
    fromMemberId: params.fromMemberId,
    toMemberId: params.toMemberId,
    amountPaise: params.amountPaise,
    type: 'PAYMENT_REPORTED',
    status: 'AWAITING_CONFIRMATION',
    description: 'Payment reported, waiting for receiver confirmation',
    idempotencyKey: `payment-reported:${params.paymentId}`,
    createdBy: params.createdBy,
  });
}

export async function recordPaymentConfirmedLedger(
  db: any,
  params: {
    paymentId: string;
    settlementId: string;
    groupId: string;
    expenseId?: string | null;
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    isFull: boolean;
    createdBy: string;
  },
) {
  return recordTransaction(db, {
    groupId: params.groupId,
    expenseId: params.expenseId ?? null,
    settlementId: params.settlementId,
    paymentId: params.paymentId,
    fromMemberId: params.fromMemberId,
    toMemberId: params.toMemberId,
    amountPaise: params.amountPaise,
    type: params.isFull ? 'PAYMENT_FULL' : 'PAYMENT_PARTIAL',
    status: 'CONFIRMED',
    description: params.isFull ? 'Payment confirmed in full' : 'Partial payment confirmed',
    idempotencyKey: `payment-confirmed:${params.paymentId}`,
    createdBy: params.createdBy,
  });
}


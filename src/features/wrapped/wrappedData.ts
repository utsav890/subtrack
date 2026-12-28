import { apiClient } from '../../services/apiClient';

export interface WrappedCategorySlice {
  category: string;
  label: string;
  amount: number;
  percentage: number;
  color: string;
}

export interface WrappedMoneyFlow {
  id: string;
  fromName: string;
  toName: string;
  amount: number;
  kind: 'paid' | 'outstanding';
}

export interface WrappedSummaryData {
  monthLabel: string;
  totalSpent: number;
  sharedSpent: number;
  personalSpent: number;
  expenseCount: number;
  topGroupName: string;
  topCategoryLabel: string;
  settledCount: number;
  outstandingTotal: number;
  categories: WrappedCategorySlice[];
  flows: WrappedMoneyFlow[];
}

const CATEGORY_META: Record<string, { label: string; color: string }> = {
  food: { label: 'Food & Dining', color: '#C6F352' },
  subscriptions: { label: 'Subscriptions', color: '#58D68D' },
  travel: { label: 'Travel & Rides', color: '#38BDF8' },
  utilities: { label: 'Utilities', color: '#FBBF24' },
  rent: { label: 'Rent & Housing', color: '#A7F3D0' },
  entertainment: { label: 'Entertainment', color: '#F472B6' },
  shopping: { label: 'Shopping', color: '#FB923C' },
  other: { label: 'Other', color: '#94A3B8' },
};

function normalizeCategoryKey(raw?: string | null): string {
  const key = String(raw || 'other').toLowerCase().trim();
  if (key in CATEGORY_META) return key;
  if (key.includes('food') || key.includes('grocer') || key.includes('dining')) return 'food';
  if (key.includes('sub') || key.includes('stream')) return 'subscriptions';
  if (key.includes('travel') || key.includes('cab') || key.includes('ride')) return 'travel';
  if (key.includes('util') || key.includes('wifi') || key.includes('bill')) return 'utilities';
  if (key.includes('rent') || key.includes('house')) return 'rent';
  return 'other';
}

export async function loadMonthlyWrappedData(userName: string): Promise<WrappedSummaryData> {
  const now = new Date();
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(now);

  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [dashboard, personalRes] = await Promise.all([
    apiClient.getDashboardData().catch(() => null),
    apiClient.listPersonalExpenses(monthKey).catch(() => ({ expenses: [] })),
  ]);

  const topGroup = (dashboard?.groups ?? [])
    .slice()
    .sort((a: { totalExpenses: number }, b: { totalExpenses: number }) => b.totalExpenses - a.totalExpenses)[0];

  const groupSettlementData = topGroup?.group?.id
    ? await apiClient.listGroupSettlementsWithNetted(topGroup.group.id).catch(() => null)
    : null;

  const categoryTotals = new Map<string, number>();
  let sharedSpent = 0;
  let personalSpent = 0;
  let expenseCount = 0;

  const recentExpenses = dashboard?.recentExpenses ?? [];
  for (const exp of recentExpenses) {
    const amt = Number(exp.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    sharedSpent += amt;
    expenseCount += 1;
    const key = normalizeCategoryKey(exp.category);
    categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + amt);
  }

  const personalExpenses = Array.isArray((personalRes as any)?.expenses)
    ? (personalRes as any).expenses
    : [];
  for (const pe of personalExpenses) {
    const amt = Number(pe.amount ?? (pe.amountPaise ? Number(pe.amountPaise) / 100 : 0));
    if (!Number.isFinite(amt) || amt <= 0) continue;
    personalSpent += amt;
    expenseCount += 1;
    const key = normalizeCategoryKey(pe.category);
    categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + amt);
  }

  const totalSpent = Math.round((sharedSpent + personalSpent) * 100) / 100;

  const categories: WrappedCategorySlice[] = Array.from(categoryTotals.entries())
    .map(([key, amount]) => {
      const meta = CATEGORY_META[key] || CATEGORY_META.other;
      return {
        category: key,
        label: meta.label,
        amount: Math.round(amount * 100) / 100,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
        color: meta.color,
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const flows: WrappedMoneyFlow[] = [];
  const pendingSettlements = dashboard?.pendingSettlements ?? [];
  for (const s of pendingSettlements.slice(0, 4)) {
    const amt = Number(s.amount || 0);
    if (amt <= 0) continue;
    flows.push({
      id: `out-${s.id}`,
      fromName: s.fromMemberName || userName,
      toName: s.toMemberName || 'Member',
      amount: amt,
      kind: 'outstanding',
    });
  }

  const groupSettlements = groupSettlementData?.settlements ?? [];
  let settledCount = 0;
  for (const st of groupSettlements) {
    if (st.status === 'completed') {
      settledCount += 1;
      if (flows.length < 6 && Number(st.amount) > 0) {
        flows.push({
          id: `paid-${st.id}`,
          fromName: st.fromMemberName || st.fromMember?.name || userName,
          toName: st.toMemberName || st.toMember?.name || 'Member',
          amount: Number(st.amount),
          kind: 'paid',
        });
      }
    }
  }

  const outstandingTotal = pendingSettlements.reduce(
    (sum: number, s: { amount?: number }) => sum + Number(s.amount || 0),
    0,
  );

  return {
    monthLabel,
    totalSpent,
    sharedSpent,
    personalSpent,
    expenseCount,
    topGroupName: topGroup?.group?.name || 'Personal & Shared',
    topCategoryLabel: categories[0]?.label || 'No expenses yet',
    settledCount,
    outstandingTotal,
    categories,
    flows,
  };
}

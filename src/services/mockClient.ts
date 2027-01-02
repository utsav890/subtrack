import type {
  Expense,
  ExpenseCategory,
  Group,
  GroupMember,
  PaymentMethod,
  SplitMethod,
  User,
  MemberDashboardData,
} from '../types/domain';
import { initialMockDatabase, type MockDatabase, type MockPayment } from '../data/mockData';
import { mockService } from './mockService';

const clone = <T>(data: T): T => JSON.parse(JSON.stringify(data));
const mockApiError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

let db: MockDatabase = clone(initialMockDatabase);
let currentUser: User | null = null;
const mockNotificationPreferences = new Map<
  string,
  { pushNotifications: boolean; weeklyEmailSummaries: boolean; settlementReminders: boolean }
>();

function requireUser(): User {
  if (!currentUser) throw new Error('Not authenticated');
  return currentUser;
}

function memberOfGroup(groupId: string): GroupMember | undefined {
  return mockService.getMemberByUserId(db, groupId, requireUser().id);
}

function balanceFor(memberId: string, groupId: string): number {
  return mockService.getMemberBalance(db, memberId, groupId);
}

export const mockApiClient = {
  // Auth
  async login(credentials: { email: string; password: string }) {
    await new Promise((r) => setTimeout(r, 300));
    const user = mockService.getUserByEmail(db, credentials.email);
    if (!user) throw new Error('Invalid credentials');
    currentUser = user;
    const groups = mockService.getGroupsForUser(db, user.id);
    return { user, groups, access_token: 'mock-token' };
  },

  async register(data: { email: string; password: string; display_name: string }) {
    await new Promise((r) => setTimeout(r, 300));
    if (mockService.getUserByEmail(db, data.email)) {
      throw new Error('Email already registered');
    }
    const next = clone(db);
    const id = `usr_${Date.now()}`;
    const user: User = {
      id,
      email: data.email,
      name: data.display_name,
      role: 'member',
      themePreference: 'light',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    next.users.push(user);
    db = next;
    currentUser = user;
    return { user, groups: [], access_token: 'mock-token' };
  },

  async logout() {
    currentUser = null;
    return { success: true };
  },

  async requestPasswordReset(_email: string) {
    return { message: 'If an account exists for that email, reset instructions will be sent.' };
  },

  async resetPassword(_data: { token: string; password: string }) {
    return { message: 'Password reset successful' };
  },

  async updateProfile(data: {
    name?: string;
    avatarUrl?: string;
    themePreference?: User['themePreference'];
  }) {
    const user = requireUser();
    const next = clone(db);
    const updatedUser = next.users.find((item) => item.id === user.id);
    if (!updatedUser) throw new Error('User not found');
    Object.assign(updatedUser, data, { updatedAt: new Date().toISOString() });
    db = next;
    currentUser = updatedUser;
    return { user: updatedUser };
  },

  async refreshSession() {
    const u = requireUser();
    const groups = mockService.getGroupsForUser(db, u.id);
    return { user: u, groups };
  },

  async getMe() {
    const u = requireUser();
    const groups = mockService.getGroupsForUser(db, u.id);
    return { user: u, groups };
  },

  // Groups
  async listGroups() {
    const u = requireUser();
    return mockService.getGroupsForUser(db, u.id);
  },

  async getMonthlyActivitySummary(month: string) {
    const u = requireUser();
    const offset = new Date().getTimezoneOffset();
    const [year, monthNumber] = month.split('-').map(Number);
    const startMs = Date.UTC(year, monthNumber - 1, 1) + offset * 60_000;
    const endMs = Date.UTC(year, monthNumber, 1) + offset * 60_000;
    const memberships = db.groupMembers.filter((m) => m.userId === u.id && m.status === 'active');
    const groupIds = new Set(memberships.map((m) => m.groupId));
    const memberIds = new Set(memberships.map((m) => m.id));

    let totalExpensesPaise = 0;
    let expenseCount = 0;
    for (const expense of db.expenses) {
      if (!groupIds.has(expense.groupId)) continue;
      if ((expense as any).deletedAt || (expense as any).reversedAt) continue;
      const time = new Date(expense.date).getTime();
      if (!(time >= startMs && time < endMs)) continue;
      totalExpensesPaise += Math.round(expense.amount * 100);
      expenseCount += 1;
    }

    let moneyReceivedPaise = 0;
    let moneyPaidPaise = 0;
    let receivedPaymentCount = 0;
    let paidPaymentCount = 0;
    const seen = new Set<string>();
    for (const payment of db.payments) {
      if (payment.status !== 'confirmed' || seen.has(payment.id)) continue;
      const settlement = db.settlements.find((s) => s.id === payment.settlementId);
      if (!settlement || !groupIds.has(settlement.groupId)) continue;
      const time = new Date(payment.paidAt).getTime();
      if (!(time >= startMs && time < endMs)) continue;
      seen.add(payment.id);
      const paise = Math.round(payment.amount * 100);
      const isReceiver = memberIds.has(settlement.toMemberId);
      const isPayer = memberIds.has(settlement.fromMemberId);
      if (isReceiver && !isPayer) {
        moneyReceivedPaise += paise;
        receivedPaymentCount += 1;
      } else if (isPayer && !isReceiver) {
        moneyPaidPaise += paise;
        paidPaymentCount += 1;
      }
    }

    return {
      month,
      periodStart: new Date(startMs).toISOString(),
      periodEnd: new Date(endMs).toISOString(),
      currency: 'INR',
      totalExpensesPaise,
      totalExpenses: totalExpensesPaise / 100,
      moneyReceivedPaise,
      moneyReceived: moneyReceivedPaise / 100,
      moneyPaidPaise,
      moneyPaid: moneyPaidPaise / 100,
      expenseCount,
      receivedPaymentCount,
      paidPaymentCount,
      transactionCount: expenseCount + receivedPaymentCount + paidPaymentCount,
    };
  },

  async listPersonalExpenses(month: string) {
    return {
      expenses: [],
      summary: {
        month,
        totalSpent: 0,
        totalSpentPaise: 0,
        budget: 0,
        budgetPaise: 0,
        remaining: 0,
        remainingPaise: 0,
        utilizationPercent: 0,
        overBudget: false,
        categoryBreakdown: [],
        trends: [],
      },
    };
  },

  async getSpendingAnalytics(month: string) {
    const u = requireUser();
    const offset = new Date().getTimezoneOffset();
    const [year, monthNumber] = month.split('-').map(Number);
    const startMs = Date.UTC(year, monthNumber - 1, 1) + offset * 60_000;
    const endMs = Date.UTC(year, monthNumber, 1) + offset * 60_000;
    const memberships = db.groupMembers.filter((m) => m.userId === u.id && m.status === 'active');
    const groupIds = new Set(memberships.map((m) => m.groupId));
    const localKey = (value: string | Date) => {
      const local = new Date(new Date(value).getTime() - offset * 60_000);
      return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`;
    };
    const groupNames = new Map(db.groups.map((g) => [g.id, g.name]));
    const rows = db.expenses
      .filter((expense) => {
        if (!groupIds.has(expense.groupId)) return false;
        if ((expense as any).deletedAt || (expense as any).reversedAt) return false;
        const time = new Date(expense.date).getTime();
        return time >= startMs && time < endMs;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const todayKey = localKey(new Date());
    const dayTotals = new Map<string, { paise: number; count: number }>();
    const categoryTotals = new Map<string, { paise: number; count: number }>();
    let totalPaise = 0;
    const expenses = rows.map((expense) => {
      const paise = Math.round(Number(expense.amount) * 100);
      const key = localKey(expense.date);
      const day = dayTotals.get(key) ?? { paise: 0, count: 0 };
      day.paise += paise;
      day.count += 1;
      dayTotals.set(key, day);
      const category = String(expense.category || 'other').toLowerCase();
      const cat = categoryTotals.get(category) ?? { paise: 0, count: 0 };
      cat.paise += paise;
      cat.count += 1;
      categoryTotals.set(category, cat);
      totalPaise += paise;
      return {
        id: expense.id,
        title: expense.title,
        amountPaise: paise,
        amount: paise / 100,
        category,
        date: new Date(expense.date).toISOString(),
        groupName: groupNames.get(expense.groupId) || 'Group',
      };
    });
    const days = Array.from({ length: daysInMonth }, (_, index) => {
      const key = `${year}-${String(monthNumber).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
      const totals = dayTotals.get(key) ?? { paise: 0, count: 0 };
      return {
        date: key,
        amountPaise: totals.paise,
        amount: totals.paise / 100,
        count: totals.count,
        isFuture: key > todayKey,
      };
    });
    const categories = Array.from(categoryTotals.entries())
      .map(([category, totals]) => ({
        category,
        amountPaise: totals.paise,
        amount: totals.paise / 100,
        percentage: totalPaise > 0 ? Math.round((totals.paise / totalPaise) * 1000) / 10 : 0,
        count: totals.count,
      }))
      .sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category));
    const hasEarlierHistory = db.expenses.some(
      (expense) =>
        groupIds.has(expense.groupId) &&
        !(expense as any).deletedAt &&
        !(expense as any).reversedAt &&
        new Date(expense.date).getTime() < startMs,
    );

    return {
      month,
      periodStart: new Date(startMs).toISOString(),
      periodEnd: new Date(endMs).toISOString(),
      hasGroups: groupIds.size > 0,
      hasActivity: expenses.length > 0,
      hasEarlierHistory,
      daysInMonth,
      days,
      totalPaise,
      total: totalPaise / 100,
      expenseCount: expenses.length,
      categories,
      expenses,
    };
  },

  async getGroup(groupId: string) {
    const u = requireUser();
    const membership = memberOfGroup(groupId);
    if (!membership) throw new Error('Not a member of this group');
    const summary = mockService.getGroupSummary(db, groupId, u.id);
    if (!summary) throw new Error('Group not found');
    const members = mockService.getGroupMembers(db, groupId);
    const balances = members.map((m: GroupMember) => ({
      memberId: m.id,
      netBalance: balanceFor(m.id, groupId),
    }));
    const membersById = new Map<string, GroupMember>(members.map((member: GroupMember) => [member.id, member]));
    return {
      group: summary.group,
      members,
      balances,
      currentMember: { id: membership.id },
      recentExpenses: summary.recentExpenses.map((expense: any) => ({
        ...expense,
        groupName: summary.group.name,
        paidByName: membersById.get(expense.paidBy)?.name || 'Unknown',
      })),
    };
  },

  async createGroup(data: { name: string; description: string }) {
    const u = requireUser();
    const next = mockService.createGroup(db, {
      name: data.name,
      description: data.description,
      ownerId: u.id,
    });
    db = next;
    const group = next.groups[next.groups.length - 1];
    return group;
  },

  async updateGroup(groupId: string, data: Partial<Group>) {
    const next = mockService.updateGroup(db, groupId, data);
    db = next;
    const g = next.groups.find((x: Group) => x.id === groupId);
    if (!g) throw new Error('Group not found');
    return g;
  },

  async deleteGroup(groupId: string) {
    const next = mockService.deleteGroup(db, groupId);
    db = next;
    return { success: true };
  },

  // Group Members
  async listGroupMembers(groupId: string) {
    return mockService.getGroupMembers(db, groupId);
  },

  async addGroupMember(groupId: string, data: { email: string }) {
    const caller = memberOfGroup(groupId);
    if (!caller || caller.status !== 'active' || caller.role !== 'admin') {
      throw mockApiError('Group admin access required', 403);
    }

    const next = mockService.addMember(db, {
      groupId,
      email: data.email,
    });
    db = next;
    const normalizedEmail = data.email.trim().toLowerCase();
    const member = mockService
      .getGroupMembers(db, groupId)
      .find((candidate) => candidate.email.trim().toLowerCase() === normalizedEmail);
    if (!member) throw new Error('Added member was not found');
    return member;
  },

  async removeGroupMember(memberId: string) {
    const next = mockService.removeMember(db, memberId);
    db = next;
    return { success: true };
  },

  async updateMemberRole(memberId: string, role: 'ADMIN' | 'MEMBER') {
    const next = mockService.updateMemberRole(db, memberId, role.toLowerCase() as 'admin' | 'member');
    db = next;
    const m = next.groupMembers.find((x: GroupMember) => x.id === memberId);
    if (!m) throw new Error('Member not found');
    return m;
  },

  async getGroupBalances(groupId: string) {
    const members = mockService.getGroupMembers(db, groupId);
    const memberBalances = members.map((m: GroupMember) => ({
      memberId: m.id,
      netBalance: balanceFor(m.id, groupId),
    }));
    return { memberBalances };
  },

  async getGroupActivity(groupId: string) {
    return mockService.getGroupActivities(db, groupId, 50);
  },

  // Expenses
  async listGroupExpenses(groupId: string) {
    const group = db.groups.find((item) => item.id === groupId);
    const members = mockService.getGroupMembers(db, groupId);
    return mockService.getGroupExpenses(db, groupId).map((expense: any) => ({
      ...expense,
      groupName: group?.name || 'Unknown group',
      paidByName: members.find((member: GroupMember) => member.id === expense.paidBy)?.name || 'Unknown',
    }));
  },

  async getExpense(expenseId: string) {
    const e = mockService.getExpense(db, expenseId);
    if (!e) throw new Error('Expense not found');
    const membership = memberOfGroup(e.groupId);
    if (!membership) throw new Error('Not a member of this group');
    const group = db.groups.find((item) => item.id === e.groupId);
    const payer = db.groupMembers.find((member) => member.id === e.paidBy);
    return {
      ...e,
      groupName: group?.name,
      paidByName: payer?.name || 'Unknown',
      settlements: db.settlements.filter((settlement) => settlement.expenseId === e.id),
    };
  },

  async createExpense(data: {
    groupId: string;
    title: string;
    amount: number;
    category: ExpenseCategory;
    date: string;
    paidBy: string;
    participants: string[];
    splitMethod: SplitMethod;
    customShares?: Record<string, number>;
    description?: string;
  }) {
    const u = requireUser();
    const next = mockService.createExpense(db, {
      ...data,
      createdBy: u.id,
    });
    db = next;
    const e = next.expenses[next.expenses.length - 1];
    return e;
  },

  async updateExpense(expenseId: string, data: Partial<Expense>) {
    const next = mockService.updateExpense(db, expenseId, data);
    db = next;
    const e = next.expenses.find((x: Expense) => x.id === expenseId);
    if (!e) throw new Error('Expense not found');
    return e;
  },

  async deleteExpense(expenseId: string) {
    const next = mockService.deleteExpense(db, expenseId);
    db = next;
    return { success: true };
  },

  // Settlements
  async listGroupSettlements(groupId: string) {
    return mockService.getGroupSettlements(db, groupId).map((settlement) => {
      const fromMember = db.groupMembers.find((member) => member.id === settlement.fromMemberId);
      const toMember = db.groupMembers.find((member) => member.id === settlement.toMemberId);
      const group = db.groups.find((item) => item.id === groupId);
      const expense = db.expenses.find((item) => item.id === settlement.expenseId);
      return {
        ...settlement,
        fromMember,
        toMember,
        fromMemberName: fromMember?.name,
        toMemberName: toMember?.name,
        group: group ? { id: group.id, name: group.name } : undefined,
        groupName: group?.name,
        expense: expense ? { id: expense.id, title: expense.title, amount: expense.amount } : null,
        expenseTitle: expense?.title,
        payments: db.payments.filter((payment) => payment.settlementId === settlement.id),
      };
    });
  },

  async listMemberSettlements(memberId: string) {
    return mockService.getMemberSettlements(db, memberId);
  },

  async getSettlement(settlementId: string) {
    const s = db.settlements.find((x: { id: string }) => x.id === settlementId);
    if (!s) throw new Error('Settlement not found');
    return s;
  },

  async reportPayment(groupId: string, data: { settlementId: string; amount: number; method: PaymentMethod; reference?: string; notes?: string; screenshot?: File }) {
    requireUser();
    const member = memberOfGroup(groupId);
    const settlement = db.settlements.find((item) => item.id === data.settlementId && item.groupId === groupId);
    if (!member || !settlement || settlement.fromMemberId !== member.id) {
      throw mockApiError('You can only report payments for settlements you owe', 403);
    }
    const reservedAmount = db.payments
      .filter((payment) => payment.settlementId === settlement.id && (payment.status === 'confirmed' || payment.status === 'awaiting_confirmation'))
      .reduce((sum, payment) => sum + payment.amount, 0);
    const remaining = settlement.amount - reservedAmount;
    if (data.amount <= 0 || data.amount > remaining) throw new Error('Payment amount exceeds the remaining settlement balance');

    const next = clone(db);
    const payment: MockPayment = {
      id: `payment_${Date.now()}`,
      settlementId: settlement.id,
      memberId: member.id,
      amount: data.amount,
      method: data.method,
      status: 'awaiting_confirmation',
      reference: data.reference,
      paidAt: new Date().toISOString(),
    };
    next.payments.push(payment);
    next.settlements.find((item) => item.id === settlement.id)!.status = db.payments.some(
      (item) => item.settlementId === settlement.id && item.status === 'confirmed',
    ) ? 'partial' : 'pending';
    db = next;
    return { payment };
  },

  async confirmPayment(paymentId: string) {
    const user = requireUser();
    const payment = db.payments.find((item) => item.id === paymentId);
    if (!payment || payment.status !== 'awaiting_confirmation') throw new Error('Payment is not awaiting confirmation');
    const settlement = db.settlements.find((item) => item.id === payment.settlementId);
    const receiver = settlement && db.groupMembers.find((item) => item.id === settlement.toMemberId);
    if (!settlement || receiver?.userId !== user.id) throw mockApiError('Only the receiver can confirm payments', 403);

    const next = clone(db);
    const updatedPayment = next.payments.find((item) => item.id === paymentId)!;
    updatedPayment.status = 'confirmed';
    const confirmedTotal = next.payments
      .filter((item) => item.settlementId === settlement.id && item.status === 'confirmed')
      .reduce((sum, item) => sum + item.amount, 0);
    const updatedSettlement = next.settlements.find((item) => item.id === settlement.id)!;
    updatedSettlement.status = confirmedTotal >= settlement.amount ? 'completed' : confirmedTotal > 0 ? 'partial' : 'pending';
    if (updatedSettlement.status === 'completed') updatedSettlement.completedAt = new Date().toISOString();
    const expense = next.expenses.find((item) => item.id === settlement.expenseId);
    if (expense && confirmedTotal >= settlement.amount) {
      const share = expense.shares.find((item) => item.memberId === settlement.fromMemberId);
      if (share) {
        share.paid = true;
        share.paidAt = new Date().toISOString();
      }
    }
    db = next;
    return { payment: updatedPayment };
  },

  async rejectPayment(paymentId: string, reason?: string) {
    const user = requireUser();
    const payment = db.payments.find((item) => item.id === paymentId);
    if (!payment || payment.status !== 'awaiting_confirmation') throw new Error('Payment is not awaiting confirmation');
    const settlement = db.settlements.find((item) => item.id === payment.settlementId);
    const receiver = settlement && db.groupMembers.find((item) => item.id === settlement.toMemberId);
    if (!settlement || receiver?.userId !== user.id) throw mockApiError('Only the receiver can reject payments', 403);

    const next = clone(db);
    next.payments.find((item) => item.id === paymentId)!.status = 'rejected';
    const confirmedTotal = next.payments
      .filter((item) => item.settlementId === settlement.id && item.status === 'confirmed')
      .reduce((sum, item) => sum + item.amount, 0);
    const updatedSettlement = next.settlements.find((item) => item.id === settlement.id)!;
    updatedSettlement.status = confirmedTotal >= settlement.amount ? 'completed' : confirmedTotal > 0 ? 'partial' : 'pending';
    if (reason) next.payments.find((item) => item.id === paymentId)!.reference = reason;
    db = next;
    return { payment: next.payments.find((item) => item.id === paymentId) };
  },

  async getMyPaymentProfile() {
    const user = requireUser();
    const profile = db.paymentProfiles.find((item) => item.userId === user.id);
    return {
      profile: profile || {
        userId: user.id,
        upiHandle: db.groupMembers.find((member) => member.userId === user.id)?.upiHandle || null,
        qrCodeUrl: null,
      },
    };
  },

  async updateMyPaymentProfile(upiHandle: string | null) {
    const user = requireUser();
    const next = clone(db);
    let profile = next.paymentProfiles.find((item) => item.userId === user.id);
    if (!profile) {
      profile = { userId: user.id, upiHandle: null, qrCodeUrl: null };
      next.paymentProfiles.push(profile);
    }
    profile.upiHandle = upiHandle;
    db = next;
    return { profile };
  },

  async getPaymentProfile(userId: string) {
    const user = requireUser();
    const sharesGroup = db.groupMembers.some((member) =>
      member.userId === user.id
      && member.status === 'active'
      && db.groupMembers.some((candidate) => candidate.groupId === member.groupId && candidate.userId === userId && candidate.status === 'active'),
    );
    if (!sharesGroup) throw mockApiError('Not authorized to view this payment profile', 403);
    const profile = db.paymentProfiles.find((item) => item.userId === userId);
    const fallbackUpi = db.groupMembers.find((member) => member.userId === userId && member.status === 'active')?.upiHandle || null;
    return { profile: profile || { upiHandle: fallbackUpi, qrCodeUrl: null } };
  },

  async uploadMyQrCode(file: File, onProgress?: (percent: number) => void) {
    const user = requireUser();
    const next = clone(db);
    let profile = next.paymentProfiles.find((item) => item.userId === user.id);
    if (!profile) {
      profile = { userId: user.id, upiHandle: null, qrCodeUrl: null };
      next.paymentProfiles.push(profile);
    }
    profile.qrCodeUrl = URL.createObjectURL(file);
    db = next;
    if (onProgress) onProgress(100);
    return { qrCodeUrl: profile.qrCodeUrl };
  },

  async uploadMyAvatar(_file: File | Blob, onProgress?: (percent: number) => void) {
    const user = requireUser();
    const avatarUrl = `https://mock.local/avatar/${user.id}-${Date.now()}.png`;
    const next = clone(db);
    const updatedUser = next.users.find((item) => item.id === user.id);
    if (updatedUser) updatedUser.avatar = avatarUrl;
    db = next;
    currentUser = updatedUser ?? user;
    if (onProgress) onProgress(100);
    return { avatarUrl };
  },

  async getMyNotificationPreferences() {
    const user = requireUser();
    const stored = mockNotificationPreferences.get(user.id);
    return {
      preferences: stored ?? {
        pushNotifications: true,
        weeklyEmailSummaries: false,
        settlementReminders: true,
      },
    };
  },

  async updateMyNotificationPreferences(preferences: {
    pushNotifications: boolean;
    weeklyEmailSummaries: boolean;
    settlementReminders: boolean;
  }) {
    const user = requireUser();
    mockNotificationPreferences.set(user.id, { ...preferences });
    return { preferences: { ...preferences } };
  },

  async deleteMyAccount(_data: { password: string; confirmation: 'DELETE' }) {
    const user = requireUser();
    if (user.role === 'super_admin') {
      throw mockApiError('The permanent Super Admin account cannot be deleted.', 403);
    }
    if (db.groups.some((g) => g.ownerId === user.id)) {
      throw mockApiError('You own groups. Transfer or delete your groups before deleting your account.', 409);
    }
    if (
      db.expenses.some((e) => e.createdBy === user.id) ||
      db.settlements.some((s) => {
        const memberIds = new Set(db.groupMembers.filter((m) => m.userId === user.id).map((m) => m.id));
        return memberIds.has(s.fromMemberId) || memberIds.has(s.toMemberId);
      })
    ) {
      throw mockApiError(
        'Your account is part of group expense or settlement history, so it cannot be deleted automatically.',
        409,
      );
    }
    db = clone({
      ...db,
      users: db.users.filter((item) => item.id !== user.id),
    });
    currentUser = null;
    return { success: true };
  },

  async deleteMyQrCode() {
    const user = requireUser();
    const next = clone(db);
    const profile = next.paymentProfiles.find((item) => item.userId === user.id);
    if (profile) profile.qrCodeUrl = null;
    db = next;
    return { success: true };
  },

  // Activity & Notifications
  async listGroupActivities(groupId: string, limit = 20) {
    return mockService.getGroupActivities(db, groupId, limit);
  },

  async listMyNotifications(_groupId?: string, filters?: { type?: string; eventType?: string; unreadOnly?: boolean; limit?: number }) {
    const u = requireUser();
    const memberIds = new Set(db.groupMembers.filter((m) => m.userId === u.id).map((m) => m.id));
    let notifs = db.notifications
      .filter((n) => Boolean(n.memberId) && memberIds.has(n.memberId as string))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const unreadCount = notifs.filter((n) => !n.read).length;
    if (filters?.type) notifs = notifs.filter((n) => n.type === filters.type!.toLowerCase());
    if (filters?.eventType) notifs = notifs.filter((n) => n.eventType === filters.eventType);
    if (filters?.unreadOnly) notifs = notifs.filter((n) => !n.read);
    if (filters?.limit) notifs = notifs.slice(0, filters.limit);
    return { notifications: notifs, unread_count: unreadCount, total: notifs.length };
  },

  async getUnreadNotificationCount() {
    const res = await this.listMyNotifications();
    return res.unread_count;
  },

  async markNotificationRead(notificationId: string) {
    const next = mockService.markNotificationRead(db, notificationId);
    db = next;
    return { success: true };
  },

  async markAllNotificationsRead() {
    const u = requireUser();
    const memberIds = new Set(db.groupMembers.filter((m) => m.userId === u.id).map((m) => m.id));
    const next = clone(db);
    next.notifications.forEach((n) => {
      if (n.memberId && memberIds.has(n.memberId)) n.read = true;
    });
    db = next;
    return { success: true };
  },

  async deleteNotification(notificationId: string) {
    const next = clone(db);
    next.notifications = next.notifications.filter((n) => n.id !== notificationId);
    db = next;
    return { success: true };
  },

  async scanReceipt(_file: File) {
    throw new Error('Receipt scanning requires the SubTrack backend server (turn off mock mode).');
  },

  // Dashboard
  async getDashboardData(): Promise<MemberDashboardData> {
    const u = requireUser();
    return mockService.getDashboardData(db, u.id);
  },

  // Admin
  async adminListUsers() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    return mockService.getAllUsers(db);
  },

  async adminGetUserDetail(userId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const target = db.users.find((item) => item.id === userId);
    if (!target) throw new Error('User not found');
    const memberships = db.groupMembers.filter((m) => m.userId === userId);
    const activeMemberships = memberships
      .filter((m) => m.status === 'active')
      .map((m) => ({
        role: String(m.role).toUpperCase(),
        group: {
          id: m.groupId,
          name: db.groups.find((g) => g.id === m.groupId)?.name || 'Unknown group',
        },
      }));
    const memberIds = new Set(memberships.map((m) => m.id));
    const expensesCreated = db.expenses.filter((e) => e.createdBy === userId).length;
    const expensesPaid = db.expenses.filter((e) => memberIds.has(e.paidBy)).length;
    const settlements = db.settlements.filter(
      (s) => memberIds.has(s.fromMemberId) || memberIds.has(s.toMemberId)
    );
    const latestActivity = db.activities
      .filter((a) => a.actorId === userId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
    const status =
      target.role === 'super_admin' || memberships.length === 0 || activeMemberships.length > 0
        ? 'active'
        : 'inactive';

    return {
      user: {
        ...target,
        avatarUrl: target.avatar ?? null,
        status,
        groupMembers: activeMemberships,
        _count: { groupMembers: memberships.length, createdExpenses: expensesCreated },
      },
      activity: {
        expensesCreated,
        expensesPaid,
        settlementsTotal: settlements.length,
        settlementsCompleted: settlements.filter((s) => s.status === 'completed').length,
        lastActivity: latestActivity
          ? {
              timestamp: latestActivity.timestamp,
              action: latestActivity.action,
              target: latestActivity.target,
            }
          : null,
      },
    };
  },

  async adminListAllExpenses() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const groupsById = new Map(db.groups.map((g) => [g.id, g]));
    const membersById = new Map(db.groupMembers.map((m) => [m.id, m]));
    return mockService.getAllExpenses(db).map((e: any) => {
      const group = groupsById.get(e.groupId);
      const payer = membersById.get(e.paidBy);
      return {
        ...e,
        group: group ? { id: group.id, name: group.name } : e.group,
        groupName: group?.name || 'Unknown group',
        paidBy: payer ? { id: payer.id, name: payer.name } : e.paidBy,
        paidByName: payer?.name || 'Unknown',
      };
    });
  },

  async adminListAllSettlements() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const groupsById = new Map(db.groups.map((g) => [g.id, g]));
    const membersById = new Map(db.groupMembers.map((m) => [m.id, m]));
    return mockService.getAllSettlements(db).map((s: any) => {
      const group = groupsById.get(s.groupId);
      const fromMember = membersById.get(s.fromMemberId);
      const toMember = membersById.get(s.toMemberId);
      const expense = db.expenses.find((e) => e.id === s.expenseId);
      return {
        ...s,
        group: group ? { id: group.id, name: group.name } : s.group,
        fromMember: fromMember ? { id: fromMember.id, name: fromMember.name } : s.fromMember,
        toMember: toMember ? { id: toMember.id, name: toMember.name } : s.toMember,
        fromMemberName: fromMember?.name,
        toMemberName: toMember?.name,
        expenseTitle: expense?.title,
        expense: expense ? { id: expense.id, title: expense.title, amount: expense.amount } : s.expense,
      };
    });
  },

  async adminListAllSettlementsWithNetted() {
    const settlements = await this.adminListAllSettlements();
    return { settlements, nettedSettlements: [] as any[] };
  },

  async adminDeleteSettlement(settlementId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const settlement = db.settlements.find((item) => item.id === settlementId);
    if (!settlement) throw new Error('Settlement not found');
    // Guard against COMPLETED or confirmed payments
    if (settlement.status === 'completed') throw new Error('Cannot delete a completed settlement');
    const hasConfirmed = db.payments.some(
      (p) => p.settlementId === settlementId && p.status === 'confirmed'
    );
    if (hasConfirmed) throw new Error('Cannot delete a settlement with confirmed payments');
    // Delete notifications referencing this settlement
    db.notifications = (db.notifications as any[]).filter((n) => n.relatedId !== settlementId);
    // Delete payments for this settlement
    db.payments = db.payments.filter((p) => p.settlementId !== settlementId);
    // Delete the settlement
    db.settlements = db.settlements.filter((item) => item.id !== settlementId);
    return {
      deletedSettlementId: settlementId,
      deletedNotificationCount: 0,
    };
  },

  async adminSuspendUser(userId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = mockService.suspendUser(db, userId);
    db = next;
    return { success: true };
  },

  async adminActivateUser(userId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = mockService.activateUser(db, userId);
    db = next;
    return { success: true };
  },

  async adminDashboard(_options?: { months?: number }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const users = mockService.getAllUsers(db);
    const expenses = mockService.getAllExpenses(db);
    const settlements = mockService.getAllSettlements(db);
    const groups = mockService.getAllGroups(db);
    const totalAmount = expenses.reduce((sum: number, e: Expense) => sum + e.amount, 0);
    const pendingSettlements = settlements.filter((s) => s.status !== 'completed').length;
    const completedSettlements = settlements.filter((s) => s.status === 'completed').length;
    return {
      stats: {
        totalUsers: users.length,
        activeUsers: users.length,
        totalGroups: groups.length,
        activeGroups: groups.length,
        totalExpenses: expenses.length,
        totalAmount,
        totalOutstanding: 0,
        settlementVolume: db.payments
          .filter((p) => p.status === 'confirmed')
          .reduce((sum: number, p) => sum + Number(p.amount ?? 0), 0),
        pendingSettlements,
        completedSettlements,
        activeSubscriptions: 0,
        pendingBillingCycles: 0,
        pendingFeedback: 0,
        suspendedUsers: 0,
      },
      analytics: [],
      analyticsDaily: [],
      nettedSettlements: [],
      recentUsers: users.slice(0, 5),
      recentExpenses: expenses.slice(0, 5).map((e: Expense) => ({ ...e, amount: Number(e.amount) })),
      recentSettlements: [],
    };
  },

  async adminHealthCheck() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    return { status: 'ok', database: 'connected', timestamp: new Date().toISOString() };
  },

  async adminListGroups() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const expenses = mockService.getAllExpenses(db);
    return mockService.getAllGroups(db).map((g: any) => {
      const memberCount = db.groupMembers.filter(
        (m) => m.groupId === g.id && m.status === 'active'
      ).length;
      const groupExpenses = expenses.filter((e) => e.groupId === g.id);
      return {
        ...g,
        memberCount,
        expenseCount: groupExpenses.length,
        totalAmount: groupExpenses.reduce((sum, e) => sum + Number(e.amount ?? 0), 0),
        expenses: groupExpenses.map((e) => ({ id: e.id, amount: e.amount })),
      };
    });
  },

  async adminCreateGroup(data: { name: string; description: string; ownerId: string; memberIds?: string[] }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = mockService.createGroup(db, {
      name: data.name,
      description: data.description,
      ownerId: data.ownerId,
    });
    db = next;
    return next.groups[next.groups.length - 1];
  },

  async adminGetGroup(groupId: string) {
    const g = db.groups.find((x: Group) => x.id === groupId);
    if (!g) throw new Error('Group not found');
    return { group: g };
  },

  async adminUpdateGroup(groupId: string, data: Partial<Group>) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = mockService.updateGroup(db, groupId, data);
    db = next;
    const g = next.groups.find((x: Group) => x.id === groupId);
    if (!g) throw new Error('Group not found');
    return g;
  },

  async adminDeleteGroup(groupId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = mockService.deleteGroup(db, groupId);
    db = next;
    return { success: true };
  },

  async adminListAllExpensesFull() {
    return this.adminListAllExpenses();
  },

  async adminListAllSettlementsFull() {
    return this.adminListAllSettlements();
  },

  async adminDashboardStats() {
    const d = await this.adminDashboard();
    return d.stats;
  },

  async submitFeedback(data: { type: string; title: string; description: string }) {
    const u = requireUser();
    const next = clone(db);
    const id = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const feedback = {
      id,
      type: data.type,
      title: data.title.trim(),
      description: data.description.trim(),
      status: 'open',
      priority: 'medium',
      adminNotes: null,
      adminId: null,
      userId: u.id,
      resolvedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      user: { id: u.id, name: u.name, email: u.email },
    };
    if (!next.feedback) next.feedback = [];
    next.feedback.unshift(feedback);
    db = next;
    return { feedback };
  },

  async listMyFeedback(filters?: {
    status?: string;
    type?: string;
    search?: string;
    limit?: string;
    offset?: string;
  }) {
    const u = requireUser();
    let feedback = [...(db.feedback || [])].filter((f: any) => f.userId === u.id);
    if (filters?.status) feedback = feedback.filter((f: any) => f.status === filters.status);
    if (filters?.type) feedback = feedback.filter((f: any) => f.type === filters.type);
    if (filters?.search) {
      const s = filters.search.toLowerCase();
      feedback = feedback.filter((f: any) =>
        f.title.toLowerCase().includes(s) || f.description.toLowerCase().includes(s)
      );
    }
    const total = feedback.length;
    const limit = parseInt(filters?.limit || '20');
    const offset = parseInt(filters?.offset || '0');
    feedback = feedback.slice(offset, offset + limit);
    return { feedback, total };
  },

  async adminListFeedback(filters?: {
    status?: string;
    type?: string;
    priority?: string;
    search?: string;
    limit?: string;
    offset?: string;
  }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    let feedback = [...(db.feedback || [])];
    if (filters?.status) feedback = feedback.filter((f: any) => f.status === filters.status);
    if (filters?.type) feedback = feedback.filter((f: any) => f.type === filters.type);
    if (filters?.priority) feedback = feedback.filter((f: any) => f.priority === filters.priority);
    if (filters?.search) {
      const s = filters.search.toLowerCase();
      feedback = feedback.filter((f: any) =>
        f.title.toLowerCase().includes(s) ||
        f.description.toLowerCase().includes(s) ||
        f.user.name.toLowerCase().includes(s) ||
        f.user.email.toLowerCase().includes(s)
      );
    }
    const total = feedback.length;
    const limit = parseInt(filters?.limit || '50');
    const offset = parseInt(filters?.offset || '0');
    feedback = feedback.slice(offset, offset + limit);
    return { feedback, total };
  },

  async adminUpdateFeedback(id: string, data: { status?: string; priority?: string; adminNotes?: string }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const idx = next.feedback?.findIndex((f: any) => f.id === id);
    if (idx === undefined || idx < 0) throw new Error('Feedback not found');
    const existing = next.feedback[idx];
    const updateData: any = {};
    if (data.status !== undefined) updateData.status = data.status;
    if (data.priority !== undefined) updateData.priority = data.priority;
    if (data.adminNotes !== undefined) updateData.adminNotes = data.adminNotes;
    if (data.status === 'resolved' && existing.status !== 'resolved') {
      updateData.resolvedAt = new Date().toISOString();
      updateData.adminId = u.id;
    }
    next.feedback[idx] = { ...existing, ...updateData, updatedAt: new Date().toISOString() };
    db = next;
    return { feedback: next.feedback[idx] };
  },

  async adminResetPassword(_userId: string, _password: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const targetUser = next.users.find((user) => user.id === _userId);
    if (!targetUser) throw new Error('User not found');
    if (targetUser.role === 'super_admin') throw new Error('Cannot reset Super Admin password');
    db = next;
    return { success: true, message: 'Password reset successful' };
  },

  async adminDirectAddMember(groupId: string, data: { userId: string; role: 'ADMIN' | 'MEMBER' }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const group = next.groups.find((g) => g.id === groupId);
    if (!group) throw new Error('Group not found');
    const targetUser = next.users.find((user) => user.id === data.userId);
    if (!targetUser) throw new Error('User not found');
    const existing = next.groupMembers.find(
      (m) => m.groupId === groupId && m.userId === data.userId
    );
    if (existing) {
      existing.status = 'active';
      existing.role = data.role.toLowerCase() as 'admin' | 'member';
    } else {
      next.groupMembers.push({
        id: `mem_${Date.now()}`,
        groupId,
        userId: data.userId,
        name: targetUser.name,
        email: targetUser.email,
        role: data.role.toLowerCase() as 'admin' | 'member',
        status: 'active',
        joinedAt: new Date().toISOString(),
      });
    }
    db = next;
    return { success: true, message: 'Member added to group' };
  },

  async adminClearGroupExpenses(groupId: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const group = next.groups.find((g) => g.id === groupId);
    if (!group) throw new Error('Group not found');
    const deletedCount = next.expenses.filter((e) => e.groupId === groupId).length;
    next.expenses = next.expenses.filter((e) => e.groupId !== groupId);
    next.settlements = next.settlements.filter((s) => s.groupId !== groupId);
    db = next;
    return { success: true, message: `Cleared ${deletedCount} expenses`, deletedCount };
  },

  async adminListSubscriptions(filters?: { groupId?: string; isActive?: boolean }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    let subscriptions = [...(next.subscriptions || [])];
    if (filters?.groupId) subscriptions = subscriptions.filter((s: any) => s.groupId === filters.groupId);
    if (filters?.isActive !== undefined) subscriptions = subscriptions.filter((s: any) => s.isActive === filters.isActive);
    return { subscriptions };
  },

  async adminCreateSubscription(data: {
    groupId: string;
    name: string;
    amount: number;
    currency?: string;
    billingCycle?: string;
    nextRenewalDate: string;
  }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const id = `sub_${Date.now()}`;
    const subscription = {
      id,
      groupId: data.groupId,
      name: data.name,
      amount: data.amount,
      currency: data.currency || 'INR',
      billingCycle: data.billingCycle || 'monthly',
      nextRenewalDate: data.nextRenewalDate,
      isActive: true,
      createdBy: u.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (!next.subscriptions) next.subscriptions = [];
    next.subscriptions.push(subscription);
    db = next;
    return { subscription };
  },

  async adminUpdateSubscription(id: string, data: {
    name?: string;
    amount?: number;
    currency?: string;
    billingCycle?: string;
    nextRenewalDate?: string;
    isActive?: boolean;
  }) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const idx = next.subscriptions?.findIndex((s: any) => s.id === id);
    if (idx === undefined || idx < 0) throw new Error('Subscription not found');
    next.subscriptions[idx] = { ...next.subscriptions[idx], ...data, updatedAt: new Date().toISOString() };
    db = next;
    return { subscription: next.subscriptions[idx] };
  },

  async adminRenewSubscription(id: string) {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    const next = clone(db);
    const sub = next.subscriptions?.find((s: any) => s.id === id);
    if (!sub) throw new Error('Subscription not found');
    if (!sub.isActive) throw new Error('Subscription is not active');
    const groupMembers = next.groupMembers.filter(
      (m: any) => m.groupId === sub.groupId && m.status === 'active'
    );
    if (groupMembers.length === 0) throw new Error('No active members in group');
    const shareAmount = sub.amount / groupMembers.length;
    const expenseId = `exp_${Date.now()}`;
    next.expenses.push({
      id: expenseId,
      groupId: sub.groupId,
      title: `${sub.name} - Renewal`,
      amount: sub.amount,
      category: 'bills',
      date: new Date().toISOString(),
      paidBy: sub.createdBy,
      participants: groupMembers.map((m: any) => m.id),
      splitMethod: 'equal',
      description: `Subscription renewal: ${sub.name}`,
      createdBy: u.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      shares: groupMembers.map((m: any) => ({
        memberId: m.id,
        amount: shareAmount,
        paid: m.id === u.id,
        paidAt: m.id === u.id ? new Date().toISOString() : undefined,
      })),
    });
    // Create settlements for non-payer members
    for (const member of groupMembers) {
      if (member.id !== u.id) {
        next.settlements.push({
          id: `set_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          groupId: sub.groupId,
          expenseId,
          fromMemberId: member.id,
          toMemberId: sub.createdBy,
          amount: shareAmount,
          status: 'pending',
          notes: `For "${sub.name}" subscription renewal`,
          createdAt: new Date().toISOString(),
        });
      }
    }
    // Update next renewal date
    const nextRenewalDate = new Date(sub.nextRenewalDate);
    if (sub.billingCycle === 'monthly') nextRenewalDate.setMonth(nextRenewalDate.getMonth() + 1);
    else if (sub.billingCycle === 'quarterly') nextRenewalDate.setMonth(nextRenewalDate.getMonth() + 3);
    else if (sub.billingCycle === 'yearly') nextRenewalDate.setFullYear(nextRenewalDate.getFullYear() + 1);
    sub.nextRenewalDate = nextRenewalDate.toISOString();
    db = next;
    return { success: true, expenseId, message: `Subscription renewed. Split among ${groupMembers.length} members.` };
  },
};

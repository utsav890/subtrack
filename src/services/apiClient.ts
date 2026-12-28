import type {
  ActivityEvent,
  Expense,
  ExpenseCategory,
  Group,
  GroupMember,
  MemberNotification,
  PaymentMethod,
  Settlement,
  SettlementPayment,
  SplitMethod,
  User,
} from '../types/domain';

const API_BASE = import.meta.env.VITE_API_BASE
  || import.meta.env.VITE_API_BASE_URL
  || '';

import { mockApiClient } from './mockClient';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

type ApiGroupMember = Omit<GroupMember, 'avatar' | 'role' | 'status'> & {
  avatar?: string | null;
  avatarUrl?: string | null;
  role: string;
  status: string;
};

function createApiError(message: string, statusCode: number = 500, code?: string): Error & { statusCode: number; code?: string } {
  const error = new Error(message) as Error & { statusCode: number; code?: string };
  error.statusCode = statusCode;
  error.code = code;
  error.name = 'ApiError';
  return error;
}

function normalizeUser(user: User): User {
  const themePreference = String(user.themePreference).toLowerCase() === 'dark' ? 'dark' : 'light';
  switch (String(user.role).toUpperCase()) {
    case 'SUPER_ADMIN':
      return { ...user, role: 'super_admin', themePreference };
    case 'ADMIN':
      return { ...user, role: 'admin', themePreference };
    case 'MEMBER':
      return { ...user, role: 'member', themePreference };
    default:
      throw new Error(`Unsupported user role: ${String(user.role)}`);
  }
}

function normalizeGroupMember(member: ApiGroupMember): GroupMember {
  const role = String(member.role).toLowerCase();
  const status = String(member.status).toLowerCase();
  if (role !== 'admin' && role !== 'member') {
    throw new Error(`Unsupported group member role: ${member.role}`);
  }
  if (status !== 'active' && status !== 'invited' && status !== 'inactive') {
    throw new Error(`Unsupported group member status: ${member.status}`);
  }

  return {
    id: (member as any).membership_id ?? member.id,
    groupId: (member as any).group_id ?? '',
    userId: (member as any).user_id ?? (member as any).userId,
    name: (member as any).display_name ?? member.name,
    email: member.email,
    avatar: member.avatar ?? member.avatarUrl ?? undefined,
    role,
    status,
    upiHandle: (member as any).upi_handle ?? member.upiHandle,
    joinedAt: (member as any).joined_at ?? member.joinedAt,
  };
}

type ApiExpenseResponse = Record<string, any>;

export type NormalizedExpense = Expense & {
  paidByName?: string;
  groupName?: string;
};

function normalizeExpense(raw: ApiExpenseResponse | any): NormalizedExpense {
  const paidByRelation = raw.paidBy && typeof raw.paidBy === 'object' ? raw.paidBy : null;
  const groupRelation = raw.group && typeof raw.group === 'object' ? raw.group : null;
  const paidByName: string | undefined = raw.paidByName ?? paidByRelation?.name;
  const groupName: string | undefined = raw.groupName ?? groupRelation?.name;

  return {
    ...raw,
    amount: Number(raw.amount ?? 0),
    category: typeof raw.category === 'string' ? raw.category.toLowerCase() : raw.category,
    splitMethod: typeof raw.splitMethod === 'string' ? raw.splitMethod.toLowerCase() : raw.splitMethod,
    paidBy: raw.paidById ?? (typeof raw.paidBy === 'string' ? raw.paidBy : paidByRelation?.id) ?? '',
    participants: raw.participants ?? [],
    shares: Array.isArray(raw.shares)
      ? raw.shares.map((share: any) => ({ ...share, amount: Number(share.amount ?? 0) }))
      : [],
    createdBy: raw.createdBy ?? raw.createdById ?? '',
    date: raw.date ?? raw.createdAt,
    ...(paidByName ? { paidByName } : {}),
    ...(groupName ? { groupName } : {}),
  } as NormalizedExpense;
}

type ApiSettlementResponse = Omit<Settlement, 'status' | 'payments'> & {
  status: string;
  payments?: Array<Omit<SettlementPayment, 'status' | 'method'> & { status: string; method: string }>;
  fromMemberName?: string;
  toMemberName?: string;
  expenseTitle?: string;
  groupName?: string;
};

export type NormalizedSettlement = Settlement & {
  fromMemberName?: string;
  toMemberName?: string;
  expenseTitle?: string;
  groupName?: string;
};

function normalizeSettlement(settlement: ApiSettlementResponse): NormalizedSettlement {
  const fromMemberName: string | undefined = settlement.fromMemberName ?? settlement.fromMember?.name;
  const toMemberName: string | undefined = settlement.toMemberName ?? settlement.toMember?.name;
  const expenseTitle: string | undefined = settlement.expenseTitle ?? settlement.expense?.title;
  const groupName: string | undefined = settlement.groupName ?? settlement.group?.name;

  return {
    ...settlement,
    amount: Number(settlement.amount),
    status: settlement.status.toLowerCase() as Settlement['status'],
    totalPaid: settlement.totalPaid === undefined ? undefined : Number(settlement.totalPaid),
    pendingAmount: settlement.pendingAmount === undefined ? undefined : Number(settlement.pendingAmount),
    remainingAmount: settlement.remainingAmount === undefined ? undefined : Number(settlement.remainingAmount),
    expense: settlement.expense
      ? { ...settlement.expense, amount: settlement.expense.amount === undefined ? undefined : Number(settlement.expense.amount) }
      : settlement.expense,
    payments: settlement.payments?.map((payment) => ({
      ...payment,
      amount: Number(payment.amount),
      method: payment.method.toLowerCase() as PaymentMethod,
      status: payment.status.toLowerCase() as SettlementPayment['status'],
    })),
    ...(fromMemberName ? { fromMemberName } : {}),
    ...(toMemberName ? { toMemberName } : {}),
    ...(expenseTitle ? { expenseTitle } : {}),
    ...(groupName ? { groupName } : {}),
  };
}

async function fetchApiList<T>(endpoint: string, key: string): Promise<T[]> {
  const result = await fetchApi<T[] | Record<string, T[]>>(endpoint);
  if (Array.isArray(result)) return result;
  const items = result[key];
  if (!Array.isArray(items)) {
    throw new Error(`Invalid list response from ${endpoint}`);
  }
  return items;
}

async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('access_token');
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: HeadersInit = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch (err) {
    throw createApiError(
      'Unable to connect to the server. Please check your internet connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw createApiError(error.message || error.detail || error.error || 'Request failed', response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

const realApiClient = {
  // Auth
  async login(credentials: { email: string; password: string }) {
    const result = await fetchApi<{ user: User; groups: Group[]; access_token?: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    return { ...result, user: normalizeUser(result.user) };
  },

  async register(data: { email: string; password: string; display_name: string }) {
    const result = await fetchApi<{ user: User; groups: Group[]; access_token?: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return { ...result, user: normalizeUser(result.user) };
  },

  async logout() {
    return fetchApi('/auth/logout', { method: 'POST' });
  },

  async requestPasswordReset(email: string) {
    return fetchApi<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(data: { token: string; password: string }) {
    return fetchApi<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateProfile(data: {
    name?: string;
    avatarUrl?: string;
    themePreference?: User['themePreference'];
  }) {
    const body = {
      ...data,
      ...(data.themePreference ? { themePreference: data.themePreference.toUpperCase() } : {}),
    };
    const result = await fetchApi<{ user: User }>('/users/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return { ...result, user: normalizeUser(result.user) };
  },

  async refreshSession() {
    const result = await fetchApi<{ user: User; groups?: Group[] }>('/auth/refresh', { method: 'POST' });
    return { ...result, user: normalizeUser(result.user) };
  },

  async getMe() {
    const result = await fetchApi<{ user: User; groups: Group[] }>('/auth/me');
    return { ...result, user: normalizeUser(result.user) };
  },

  // Groups
  async listGroups() {
    return fetchApiList<Group>('/groups', 'groups');
  },

  async getGroup(groupId: string) {
    const result = await fetchApi<{
      group: Group;
      members: GroupMember[];
      balances: Array<{ memberId: string; netBalance: number }>;
      currentMember: { id: string } | null;
      recentExpenses: Expense[];
    }>(`/groups/${groupId}`);
    return {
      ...result,
      recentExpenses: (result.recentExpenses ?? []).map((expense: any) =>
        normalizeExpense({
          ...expense,
          groupName: expense.groupName ?? result.group?.name,
        }),
      ),
    };
  },

  async createGroup(data: { name: string; description: string }) {
    return fetchApi<Group>('/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateGroup(groupId: string, data: Partial<Group>) {
    return fetchApi<Group>(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deleteGroup(groupId: string) {
    return fetchApi(`/groups/${groupId}`, { method: 'DELETE' });
  },

  // Group Members
  async listGroupMembers(groupId: string) {
    const members = await fetchApiList<ApiGroupMember>(`/groups/${groupId}/members`, 'members');
    return members.map(normalizeGroupMember);
  },

  async addGroupMember(groupId: string, data: { email: string }) {
    const result = await fetchApi<{ member: ApiGroupMember }>(`/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return normalizeGroupMember(result.member);
  },

  async removeGroupMember(memberId: string) {
    return fetchApi(`/groups/${memberId}/members/${memberId}`, { method: 'DELETE' });
  },

  async updateMemberRole(memberId: string, role: 'ADMIN' | 'MEMBER') {
    return fetchApi<GroupMember>(`/groups/${memberId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  async getGroupBalances(groupId: string) {
    return fetchApi(`/groups/${groupId}/balances`);
  },

  async getGroupActivity(groupId: string) {
    return fetchApi(`/groups/${groupId}/activity`);
  },

  // Expenses
  async listGroupExpenses(groupId: string) {
    const expenses = await fetchApiList<ApiExpenseResponse>(`/expenses?groupId=${groupId}`, 'expenses');
    return expenses.map(normalizeExpense);
  },

  async getExpense(expenseId: string) {
    const result = await fetchApi<ApiExpenseResponse | { expense: ApiExpenseResponse }>(`/expenses/${expenseId}`);
    const raw = result && typeof result === 'object' && 'expense' in result ? result.expense : result;
    return normalizeExpense(raw);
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
    return fetchApi<Expense>('/expenses', {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        category: data.category.toUpperCase(),
        splitMethod: data.splitMethod.toUpperCase(),
      }),
    });
  },

  async updateExpense(expenseId: string, data: Partial<Expense>) {
    const body = {
      ...data,
      category: data.category?.toUpperCase(),
      splitMethod: data.splitMethod?.toUpperCase(),
    };
    return fetchApi<Expense>(`/expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  async deleteExpense(expenseId: string) {
    return fetchApi(`/expenses/${expenseId}`, { method: 'DELETE' });
  },

  // Settlements
  async listGroupSettlements(groupId: string) {
    const settlements = await fetchApiList<ApiSettlementResponse>(`/settlements?groupId=${groupId}`, 'settlements');
    return settlements.map(normalizeSettlement);
  },

  async listMemberSettlements(memberId: string) {
    return fetchApi<Settlement[]>(`/settlements?memberId=${memberId}`);
  },

  async getSettlement(settlementId: string) {
    return fetchApi<Settlement>(`/settlements/${settlementId}`);
  },

  async reportPayment(groupId: string, data: { settlementId: string; amount: number; method: PaymentMethod; reference?: string; notes?: string; screenshot?: File }) {
    const formData = new FormData();
    formData.append('settlementId', data.settlementId);
    formData.append('amount', data.amount.toString());
    formData.append('method', data.method.toUpperCase());
    if (data.reference) formData.append('reference', data.reference);
    if (data.notes) formData.append('notes', data.notes);
    if (data.screenshot) formData.append('screenshot', data.screenshot);

    return fetchApi(`/settlements/${groupId}/report-payment`, {
      method: 'POST',
      body: formData,
    });
  },

  async confirmPayment(paymentId: string) {
    return fetchApi(`/settlements/payments/${paymentId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async rejectPayment(paymentId: string, reason?: string) {
    return fetchApi(`/settlements/payments/${paymentId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async getMyPaymentProfile() {
    return fetchApi<{ profile: { upiHandle: string | null; qrCodeUrl: string | null } }>('/users/me/payment-profile');
  },

  async updateMyPaymentProfile(upiHandle: string | null) {
    return fetchApi<{ profile: { upiHandle: string | null; qrCodeUrl?: string | null } }>('/users/me/payment-profile/upi', {
      method: 'PATCH',
      body: JSON.stringify({ upiHandle }),
    });
  },

  async getPaymentProfile(userId: string) {
    return fetchApi<{ profile: { upiHandle: string | null; qrCodeUrl: string | null } | null }>(`/users/${userId}/payment-profile`);
  },

  async uploadMyQrCode(file: File) {
    const formData = new FormData();
    formData.append('qrCode', file);
    return fetchApi<{ qrCodeUrl: string }>('/users/me/payment-profile/qr-code', {
      method: 'POST',
      body: formData,
    });
  },

  async deleteMyQrCode() {
    return fetchApi<{ success: boolean }>('/users/me/payment-profile/qr-code', { method: 'DELETE' });
  },

  // Activity & Notifications
  async listGroupActivities(groupId: string, limit = 20) {
    return fetchApi<ActivityEvent[]>(`/groups/${groupId}/activity?limit=${limit}`);
  },

  async listMyNotifications(groupId: string) {
    return fetchApi<{ notifications: MemberNotification[]; unread_count: number }>(`/notifications?groupId=${groupId}`);
  },

  async markNotificationRead(notificationId: string) {
    return fetchApi(`/notifications/${notificationId}/read`, { method: 'PATCH' });
  },

  async markAllNotificationsRead() {
    return fetchApi('/notifications/read-all', { method: 'PATCH' });
  },

  // Dashboard
  async getDashboardData(): Promise<{
    totalOwed: number;
    totalOwe: number;
    groups: Array<{ group: Group; memberCount: number; totalExpenses: number; myBalance: number; recentExpenses: Expense[] }>;
    recentExpenses: Expense[];
    pendingSettlements: Settlement[];
  }> {
    const groups = await apiClient.listGroups();
    const groupSummaries: Array<{ group: Group; memberCount: number; totalExpenses: number; myBalance: number; recentExpenses: Expense[] }> = [];
    let totalOwed = 0;
    let totalOwe = 0;
    const allRecentExpenses: Expense[] = [];
    const allPendingSettlements: Settlement[] = [];

    for (const group of groups ?? []) {
      try {
        const detail = await apiClient.getGroup(String(group.id));
        const memberCount = (group as any).memberCount ?? (detail.group as any).memberCount ?? detail.balances?.length ?? 0;
        const [allExpenses, allSettlements] = await Promise.all([
          apiClient.listGroupExpenses(String(group.id)).catch(() => []),
          apiClient.listGroupSettlements(String(group.id)).catch(() => []),
        ]);
        const totalExpenses = allExpenses.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0);
        const currentMemberId = detail.currentMember?.id || '';
        const myBalance = detail.balances?.find((b: any) => b.memberId === currentMemberId)?.netBalance ?? 0;
        const groupRecentExpenses = (detail.recentExpenses || []).map((expense: any) =>
          normalizeExpense({
            ...expense,
            groupName: expense.groupName ?? detail.group?.name ?? group.name,
          }),
        );

        if (myBalance > 0) totalOwed += myBalance;
        else totalOwe += Math.abs(myBalance);

        groupSummaries.push({
          group: detail.group,
          memberCount: Number(memberCount),
          totalExpenses,
          myBalance,
          recentExpenses: groupRecentExpenses,
        });

        allRecentExpenses.push(...groupRecentExpenses);
        allPendingSettlements.push(
          ...(allSettlements as NormalizedSettlement[]).filter((settlement) => settlement.status !== 'completed'),
        );
      } catch {
        groupSummaries.push({
          group,
          memberCount: 0,
          totalExpenses: 0,
          myBalance: 0,
          recentExpenses: [],
        });
      }
    }

    const recentExpenses = allRecentExpenses
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);

    return {
      totalOwed,
      totalOwe,
      groups: groupSummaries,
      recentExpenses,
      pendingSettlements: allPendingSettlements.slice(0, 5),
    };
  },

  async getGroupSummary(groupId: string) {
    return fetchApi(`/groups/${groupId}`);
  },

  // Admin
  async adminListUsers() {
    return (await fetchApiList<User>('/admin/users', 'users')).map(normalizeUser);
  },

  async adminListAllExpenses() {
    return fetchApiList<Expense>('/admin/expenses', 'expenses');
  },

  async adminListAllSettlements() {
    return fetchApiList<Settlement>('/admin/settlements', 'settlements');
  },

  async adminDeleteSettlement(settlementId: string) {
    return fetchApi<{
      deletedSettlementId: string;
      deletedNotificationCount: number;
    }>(`/admin/settlements/${settlementId}`, { method: 'DELETE' });
  },

  async adminSuspendUser(userId: string) {
    return fetchApi(`/admin/users/${userId}/suspend`, { method: 'POST' });
  },

  async adminActivateUser(userId: string) {
    return fetchApi(`/admin/users/${userId}/activate`, { method: 'POST' });
  },

  async adminDashboard() {
    return fetchApi('/admin/dashboard');
  },

  async adminListGroups() {
    return fetchApiList<Group>('/admin/groups', 'groups');
  },

  async adminCreateGroup(data: { name: string; description: string; ownerId: string; memberIds?: string[] }) {
    return fetchApi<Group>('/admin/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async adminGetGroup(groupId: string) {
    return fetchApi(`/admin/groups/${groupId}`);
  },

  async adminUpdateGroup(groupId: string, data: Partial<Group>) {
    return fetchApi(`/admin/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async adminDeleteGroup(groupId: string) {
    return fetchApi(`/admin/groups/${groupId}`, { method: 'DELETE' });
  },

  async adminListAllExpensesFull() {
    return fetchApi<Expense[]>('/admin/expenses');
  },

  async adminListAllSettlementsFull() {
    return fetchApi<Settlement[]>('/admin/settlements');
  },

  async adminDashboardStats() {
    return fetchApi('/admin/dashboard');
  },

  async submitFeedback(data: { type: string; title: string; description: string }) {
    return fetchApi<{ feedback: any }>('/feedback', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async listMyFeedback(filters?: {
    status?: string;
    type?: string;
    search?: string;
    limit?: string;
    offset?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.type) params.set('type', filters.type);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit) params.set('limit', filters.limit);
    if (filters?.offset) params.set('offset', filters.offset);
    return fetchApi<{ feedback: any[]; total: number }>(`/feedback?${params.toString()}`);
  },

  async adminListFeedback(filters?: {
    status?: string;
    type?: string;
    priority?: string;
    search?: string;
    limit?: string;
    offset?: string;
  }) {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.type) params.set('type', filters.type);
    if (filters?.priority) params.set('priority', filters.priority);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit) params.set('limit', filters.limit);
    if (filters?.offset) params.set('offset', filters.offset);
    return fetchApi<{ feedback: any[]; total: number }>(`/admin/feedback?${params.toString()}`);
  },

  async adminUpdateFeedback(id: string, data: { status?: string; priority?: string; adminNotes?: string }) {
    return fetchApi<{ feedback: any }>(`/admin/feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async adminResetPassword(userId: string, password: string) {
    return fetchApi<{ success: true; message: string }>(`/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async adminDirectAddMember(groupId: string, data: { userId: string; role: 'ADMIN' | 'MEMBER' }) {
    return fetchApi<{ success: true; message: string }>(
      `/admin/groups/${groupId}/members/direct-add`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  async adminClearGroupExpenses(groupId: string) {
    return fetchApi<{ success: true; message: string; deletedCount: number }>(
      `/admin/groups/${groupId}/expenses/clear`,
      { method: 'DELETE' }
    );
  },

  async adminListSubscriptions(filters?: { groupId?: string; isActive?: boolean }) {
    const params = new URLSearchParams();
    if (filters?.groupId) params.set('groupId', filters.groupId);
    if (filters?.isActive !== undefined) params.set('isActive', filters.isActive.toString());
    return fetchApi<{ subscriptions: any[] }>(`/admin/subscriptions?${params.toString()}`);
  },

  async adminCreateSubscription(data: {
    groupId: string;
    name: string;
    amount: number;
    currency?: string;
    billingCycle?: string;
    nextRenewalDate: string;
  }) {
    return fetchApi<{ subscription: any }>('/admin/subscriptions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async adminUpdateSubscription(id: string, data: {
    name?: string;
    amount?: number;
    currency?: string;
    billingCycle?: string;
    nextRenewalDate?: string;
    isActive?: boolean;
  }) {
    return fetchApi<{ subscription: any }>(`/admin/subscriptions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async adminRenewSubscription(id: string) {
    return fetchApi<{ success: true; expense: any; message: string }>(
      `/admin/subscriptions/${id}/renew`,
      { method: 'POST' }
    );
  },
};

export const apiClient = USE_MOCK ? mockApiClient : realApiClient;

export const tokenStorage = {
  getAccess: () => localStorage.getItem('access_token'),
  setAccess: (token: string) => localStorage.setItem('access_token', token),
  clear: () => localStorage.removeItem('access_token'),
};

export async function refreshSessionViaCookie() {
  try {
    const result = await fetchApi<{ user: User; groups?: Group[] }>('/auth/refresh', { method: 'POST' });
    return { ...result, user: normalizeUser(result.user) };
  } catch {
    return null;
  }
}

export type ApiUser = User;
export type ApiGroup = Group;
export type ApiExpense = Expense;
export type ApiSettlement = Settlement;
export type ApiMember = GroupMember;
export type ApiActivity = ActivityEvent;
export type ApiNotification = MemberNotification;
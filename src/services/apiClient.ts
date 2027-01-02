import type {
  ActivityEvent,
  Expense,
  ExpenseCategory,
  Group,
  GroupMember,
  MemberNotification,
  NotificationType,
  PaymentMethod,
  Settlement,
  SettlementPayment,
  SplitMethod,
  User,
  ThemePreference,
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
  const rawTheme = String(user.themePreference).toLowerCase();
  const themePreference: ThemePreference =
    rawTheme === 'dark' ? 'dark' : rawTheme === 'system' ? 'system' : 'light';
  const avatar = (user as any).avatar ?? (user as any).avatarUrl ?? undefined;
  switch (String(user.role).toUpperCase()) {
    case 'SUPER_ADMIN':
      return { ...user, avatar, role: 'super_admin', themePreference };
    case 'ADMIN':
      return { ...user, avatar, role: 'admin', themePreference };
    case 'MEMBER':
      return { ...user, avatar, role: 'member', themePreference };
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

export interface MonthlyActivitySummaryResponse {
  month: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  totalExpensesPaise: number;
  totalExpenses: number;
  moneyReceivedPaise: number;
  moneyReceived: number;
  moneyPaidPaise: number;
  moneyPaid: number;
  expenseCount: number;
  receivedPaymentCount: number;
  paidPaymentCount: number;
  transactionCount: number;
}

export interface DailySpendResponse {
  date: string;
  amountPaise: number;
  amount: number;
  count: number;
  isFuture: boolean;
}

export interface CategorySpendResponse {
  category: string;
  amountPaise: number;
  amount: number;
  percentage: number;
  count: number;
}

export interface SpendingAnalyticsExpenseResponse {
  id: string;
  title: string;
  amountPaise: number;
  amount: number;
  category: string;
  date: string;
  groupName: string;
}

export interface SpendingAnalyticsResponse {
  month: string;
  periodStart: string;
  periodEnd: string;
  hasGroups: boolean;
  hasActivity: boolean;
  hasEarlierHistory: boolean;
  daysInMonth: number;
  days: DailySpendResponse[];
  totalPaise: number;
  total: number;
  expenseCount: number;
  categories: CategorySpendResponse[];
  expenses: SpendingAnalyticsExpenseResponse[];
}

export interface MemberInsights {
  month: string;
  previousMonth: string;
  currency: string;
  daysElapsed: number;
  daysInMonth: number;
  current: {
    personalSharePaise: number;
    personalShare: number;
    totalPaidPaise: number;
    totalPaid: number;
    personalExpensesPaise: number;
    personalExpenses: number;
    totalSpendingPaise: number;
    totalSpending: number;
  };
  previous: {
    hasData: boolean;
    personalSharePaise: number;
    personalShare: number;
    personalExpensesPaise: number;
    personalExpenses: number;
    totalSpendingPaise: number;
    totalSpending: number;
  };
  categories: Array<{ category: string; amountPaise: number; amount: number; percentage: number }>;
  weekly: Array<{ week: number; start: string; end: string; amountPaise: number; amount: number }>;
  monthly: Array<{ month: string; amountPaise: number; amount: number }>;
  averageDailyPaise: number;
  averageDaily: number;
}

function normalizeInsights(raw: any): MemberInsights | null {
  if (!raw || typeof raw !== 'object') return null;
  const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  return {
    month: String(raw.month ?? ''),
    previousMonth: String(raw.previousMonth ?? ''),
    currency: String(raw.currency ?? 'INR'),
    daysElapsed: num(raw.daysElapsed),
    daysInMonth: num(raw.daysInMonth),
    current: {
      personalSharePaise: num(raw.current?.personalSharePaise),
      personalShare: num(raw.current?.personalShare),
      totalPaidPaise: num(raw.current?.totalPaidPaise),
      totalPaid: num(raw.current?.totalPaid),
      personalExpensesPaise: num(raw.current?.personalExpensesPaise),
      personalExpenses: num(raw.current?.personalExpenses),
      totalSpendingPaise: num(raw.current?.totalSpendingPaise),
      totalSpending: num(raw.current?.totalSpending),
    },
    previous: {
      hasData: Boolean(raw.previous?.hasData),
      personalSharePaise: num(raw.previous?.personalSharePaise),
      personalShare: num(raw.previous?.personalShare),
      personalExpensesPaise: num(raw.previous?.personalExpensesPaise),
      personalExpenses: num(raw.previous?.personalExpenses),
      totalSpendingPaise: num(raw.previous?.totalSpendingPaise),
      totalSpending: num(raw.previous?.totalSpending),
    },
    categories: Array.isArray(raw.categories)
      ? raw.categories.map((row: any) => ({
          category: String(row?.category ?? 'other'),
          amountPaise: num(row?.amountPaise),
          amount: num(row?.amount),
          percentage: num(row?.percentage),
        }))
      : [],
    weekly: Array.isArray(raw.weekly)
      ? raw.weekly.map((row: any) => ({
          week: num(row?.week),
          start: String(row?.start ?? ''),
          end: String(row?.end ?? ''),
          amountPaise: num(row?.amountPaise),
          amount: num(row?.amount),
        }))
      : [],
    monthly: Array.isArray(raw.monthly)
      ? raw.monthly.map((row: any) => ({
          month: String(row?.month ?? ''),
          amountPaise: num(row?.amountPaise),
          amount: num(row?.amount),
        }))
      : [],
    averageDailyPaise: num(raw.averageDailyPaise),
    averageDaily: num(raw.averageDaily),
  };
}

function normalizeExpense(raw: ApiExpenseResponse | any): NormalizedExpense {
  const paidByRelation = raw.paidBy && typeof raw.paidBy === 'object' ? raw.paidBy : null;
  const groupRelation = raw.group && typeof raw.group === 'object' ? raw.group : null;
  const paidByName: string | undefined = raw.paidByName ?? paidByRelation?.name;
  const groupName: string | undefined = raw.groupName ?? groupRelation?.name;
  const toMajor = (paise: unknown) => Number(Number(paise ?? 0) / 100);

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
    items: Array.isArray(raw.items)
      ? raw.items.map((item: any) => ({
        ...item,
        quantity: Number(item.quantity ?? 1),
        unitPrice: item.unitPrice !== undefined ? Number(item.unitPrice) : toMajor(item.unitPricePaise),
        total: item.total !== undefined ? Number(item.total) : toMajor(item.totalPaise),
        assignments: Array.isArray(item.assignments)
          ? item.assignments.map((assignment: any) => ({
            ...assignment,
            share: assignment.share !== undefined
              ? Number(assignment.share)
              : toMajor(assignment.sharePaise),
          }))
          : [],
      }))
      : undefined,
    createdBy: raw.createdBy ?? raw.createdById ?? '',
    date: raw.date ?? raw.createdAt,
    ...(paidByName ? { paidByName } : {}),
    ...(groupName ? { groupName } : {}),
  } as NormalizedExpense;
}

function normalizeNotification(raw: any): MemberNotification {
  return {
    ...raw,
    type: String(raw.type ?? 'INFO').toLowerCase() as NotificationType,
    eventType: raw.eventType ?? null,
    actionUrl: raw.actionUrl ?? null,
    groupId: raw.groupId ?? null,
    relatedId: raw.relatedId ?? null,
  } as MemberNotification;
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
    payments: (settlement.payments ?? (settlement as any).awaitingPayments)?.map((payment: any) => ({
      ...payment,
      amount: Number(payment.amount),
      method: String(payment.method || 'upi').toLowerCase() as PaymentMethod,
      status: String(payment.status || 'awaiting_confirmation').toLowerCase() as SettlementPayment['status'],
    })),
    awaitingPayments: (settlement as any).awaitingPayments?.map((payment: any) => ({
      ...payment,
      amount: Number(payment.amount),
      method: String(payment.method || 'upi').toLowerCase() as PaymentMethod,
      status: String(payment.status || 'awaiting_confirmation').toLowerCase() as SettlementPayment['status'],
    })),
    ...(fromMemberName ? { fromMemberName } : {}),
    ...(toMemberName ? { toMemberName } : {}),
    ...(expenseTitle ? { expenseTitle } : {}),
    ...(groupName ? { groupName } : {}),
  };
}

// In-flight GET request deduplication with safe, reference-counted abort semantics.
//
// Only safe, idempotent GET requests are deduplicated: concurrent callers for the same
// method+endpoint share a single network promise. Mutations (POST/PUT/PATCH/DELETE) and
// requests carrying a caller-supplied AbortSignal are never coalesced, because they represent
// discrete user intent that must reach the backend exactly once and/or be controlled by the
// caller.
//
// Reference counting guarantees that one component navigating away cannot abort a shared GET
// request that another component still needs. abortRequest() only aborts the underlying fetch
// when this is the sole remaining consumer; otherwise it merely detaches this consumer.
type InFlightEntry = {
  promise: Promise<any>;
  refCount: number;
  controller: AbortController;
};

const inFlight = new Map<string, InFlightEntry>();
const activeUploads = new Set<XMLHttpRequest>();

function requestKey(method: string, endpoint: string): string {
  return `${method.toUpperCase()} ${endpoint}`;
}

/**
 * Cancel an in-flight request by its method+endpoint key. Returns true if a request was
 * cancelled or detached. Safe to call for requests that have already settled (no-op).
 *
 * Aborts the underlying fetch only when this is the sole consumer. When multiple components
 * share the same GET request, this just detaches the caller so the shared request continues
 * for the remaining consumers.
 */
export function abortRequest(method: string, endpoint: string): boolean {
  const key = requestKey(method, endpoint);
  const entry = inFlight.get(key);
  if (!entry) return false;
  if (entry.refCount === 1) {
    entry.controller.abort();
    inFlight.delete(key);
  }
  // When refCount > 1: leave refCount untouched. The fetch continues for the remaining
  // consumers, and each consumer's own `finally` block decrements refCount normally when the
  // shared promise settles. Decrementing here too would cause a double-decrement (negative
  // refCount) because the detached consumer's `finally` still runs.
  return true;
}

/** Cancel every in-flight tracked request. Used on logout / navigation cleanup. */
export function abortAllRequests(): void {
  for (const entry of inFlight.values()) entry.controller.abort();
  inFlight.clear();
  for (const xhr of Array.from(activeUploads)) {
    try {
      xhr.abort();
    } catch {
      // Ignore abort errors for finished uploads.
    }
  }
  activeUploads.clear();
}

/** Number of distinct requests currently tracked in flight (diagnostics only). */
export function getInFlightCount(): number {
  return inFlight.size;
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
  const method = (options.method ?? 'GET').toUpperCase();
  const key = requestKey(method, endpoint);
  const isMutation = method !== 'GET' && method !== 'HEAD';

  // Only dedup idempotent GET requests that don't carry a caller-supplied AbortSignal.
  // A custom signal could abort the shared fetch for other consumers, so those requests
  // always run standalone.
  const shouldDedup = !isMutation && !(options.signal instanceof AbortSignal);

  if (shouldDedup) {
    const existing = inFlight.get(key);
    if (existing) {
      existing.refCount += 1;
      // Await the shared promise and release this consumer's reference once it
      // settles, mirroring the cleanup below so the entry is removed when the
      // last consumer detaches.
      try {
        return await existing.promise;
      } finally {
        existing.refCount -= 1;
        if (existing.refCount <= 0) {
          inFlight.delete(key);
        }
      }
    }
  }

  const token = localStorage.getItem('access_token');
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const controller = new AbortController();
  const signal =
    options.signal instanceof AbortSignal ? options.signal : controller.signal;

  const headers: HeadersInit = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const run = async (): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        signal,
        headers,
        credentials: 'include',
      });
    } catch (err) {
      // Aborted requests surface as a DOMException named 'AbortError'. Surface those
      // as a distinct, cancellable error rather than a generic network failure.
      if (err instanceof DOMException && err.name === 'AbortError') {
        const abortError = new Error('Request cancelled') as Error & { code: string };
        abortError.code = 'ABORTED';
        throw abortError;
      }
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
  };

  let entry: InFlightEntry | undefined;
  if (shouldDedup) {
    entry = { promise: run(), refCount: 1, controller };
    inFlight.set(key, entry);
  }

  try {
    return await (entry?.promise ?? run());
  } finally {
    // Release tracking once this consumer's await settles so a subsequent identical GET
    // (e.g. after a navigation refetch) is allowed to proceed. The underlying shared fetch
    // only stops being tracked once the last consumer detaches (refCount reaches 0).
    if (entry) {
      entry.refCount -= 1;
      if (entry.refCount <= 0) {
        inFlight.delete(key);
      }
    }
  }
}

function uploadWithProgress<T>(
  endpoint: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${endpoint}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    const token = localStorage.getItem('access_token');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    const finish = () => {
      activeUploads.delete(xhr);
    };

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      finish();
      let payload: Record<string, unknown> = {};
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        payload = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        resolve(payload as T);
      } else {
        const message =
          (typeof payload.error === 'string' && payload.error) ||
          (typeof payload.message === 'string' && payload.message) ||
          'Request failed';
        reject(createApiError(message, xhr.status));
      }
    };
    xhr.onerror = () => {
      finish();
      reject(
        createApiError(
          'Unable to connect to the server. Please check your internet connection and try again.',
          0,
          'NETWORK_ERROR',
        ),
      );
    };
    xhr.onabort = () => {
      finish();
      const abortError = new Error('Request cancelled') as Error & { code: string };
      abortError.code = 'ABORTED';
      reject(abortError);
    };

    activeUploads.add(xhr);
    xhr.send(formData);
  });
}

export interface NotificationPreferences {
  pushNotifications: boolean;
  weeklyEmailSummaries: boolean;
  settlementReminders: boolean;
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
    avatarUrl?: string | null;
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
      pairwiseBalances?: Array<{ fromMemberId: string; toMemberId: string; amount: string | number }>;
      currentMember: { id: string } | null;
      recentExpenses: Expense[];
      nettedSettlements?: ApiSettlementResponse[];
      totalExpenses?: string | number;
      totalOutstanding?: string | number;
    }>(`/groups/${groupId}`);
    return {
      ...result,
      nettedSettlements: (result.nettedSettlements ?? []).map(normalizeSettlement),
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
    paidBy?: string;
    payers?: Array<{ memberId: string; amount: number | string }>;
    participants: string[];
    splitMethod: SplitMethod;
    customShares?: Record<string, number | string>;
    percentageShares?: Record<string, number | string>;
    shareWeights?: Record<string, number | string>;
    items?: Array<{
      name: string;
      quantity: number;
      unitPrice: number | string;
      assignments: Array<{ memberId: string; share?: number | string }>;
    }>;
    taxPercent?: number | string;
    discountPercent?: number | string;
    tipPercent?: number | string;
    taxAmount?: number | string;
    discountAmount?: number | string;
    tipAmount?: number | string;
    additionalCharge?: number | string;
    description?: string;
    idempotencyKey?: string;
  }) {
    const idempotencyKey = data.idempotencyKey || (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    const result = await fetchApi<{ expense: ApiExpenseResponse }>('/expenses', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({
        ...data,
        idempotencyKey,
        category: data.category.toUpperCase(),
        splitMethod: data.splitMethod.toUpperCase(),
      }),
    });
    return result.expense ? normalizeExpense(result.expense) : result;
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

  async listGroupSettlementsWithNetted(groupId: string) {
    const result = await fetchApi<{
      settlements?: ApiSettlementResponse[];
      nettedSettlements?: ApiSettlementResponse[];
    }>(`/settlements?groupId=${groupId}`);
    return {
      settlements: (result.settlements ?? []).map(normalizeSettlement),
      nettedSettlements: (result.nettedSettlements ?? []).map(normalizeSettlement),
    };
  },

  async reportNettedPayment(
    groupId: string,
    data: {
      toMemberId: string;
      amount: number;
      method: PaymentMethod;
      reference?: string;
      notes?: string;
      screenshot?: File;
      idempotencyKey?: string;
    },
  ) {
    const formData = new FormData();
    formData.append('toMemberId', data.toMemberId);
    formData.append('amount', data.amount.toString());
    formData.append('method', data.method.toUpperCase());
    if (data.reference) formData.append('reference', data.reference);
    if (data.notes) formData.append('notes', data.notes);
    if (data.screenshot) formData.append('screenshot', data.screenshot);
    if (data.idempotencyKey) formData.append('idempotencyKey', data.idempotencyKey);

    return fetchApi(`/settlements/${groupId}/report-netted-payment`, {
      method: 'POST',
      headers: data.idempotencyKey ? { 'Idempotency-Key': data.idempotencyKey } : undefined,
      body: formData,
    });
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

  async confirmPayment(paymentId: string): Promise<{
    payment: Record<string, unknown>;
    settlementCompleted?: boolean;
    completedSettlementIds?: string[];
  }> {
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

  async uploadMyAvatar(file: File | Blob, onProgress?: (percent: number) => void) {
    const formData = new FormData();
    formData.append('avatar', file, file instanceof File ? file.name : 'avatar.jpg');
    return uploadWithProgress<{ avatarUrl: string }>('/users/me/profile/avatar', formData, onProgress);
  },

  async uploadMyQrCode(file: File, onProgress?: (percent: number) => void) {
    const formData = new FormData();
    formData.append('qrCode', file);
    return uploadWithProgress<{ qrCodeUrl: string }>('/users/me/payment-profile/qr-code', formData, onProgress);
  },

  async getMyNotificationPreferences() {
    return fetchApi<{ preferences: NotificationPreferences }>('/users/me/notification-preferences');
  },

  async updateMyNotificationPreferences(preferences: NotificationPreferences) {
    return fetchApi<{ preferences: NotificationPreferences }>('/users/me/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(preferences),
    });
  },

  async deleteMyAccount(data: { password: string; confirmation: 'DELETE' }) {
    return fetchApi<{ success: boolean }>('/users/me', {
      method: 'DELETE',
      body: JSON.stringify(data),
    });
  },

  async deleteMyQrCode() {
    return fetchApi<{ success: boolean }>('/users/me/payment-profile/qr-code', { method: 'DELETE' });
  },

  // Activity & Notifications
  async listGroupActivities(groupId: string, limit = 20) {
    return fetchApi<ActivityEvent[]>(`/groups/${groupId}/activity?limit=${limit}`);
  },

  async listMyNotifications(_groupId?: string, filters?: { type?: string; eventType?: string; unreadOnly?: boolean; limit?: number }) {
    const params = new URLSearchParams();
    if (filters?.type) params.set('type', filters.type);
    if (filters?.eventType) params.set('eventType', filters.eventType);
    if (filters?.unreadOnly) params.set('unreadOnly', 'true');
    if (filters?.limit) params.set('limit', String(filters.limit));
    const query = params.toString();
    const result = await fetchApi<{ notifications: any[]; unread_count: number; total?: number }>(`/notifications${query ? `?${query}` : ''}`);
    return {
      notifications: (result.notifications ?? []).map(normalizeNotification),
      unread_count: Number(result.unread_count ?? 0),
      total: Number(result.total ?? (result.notifications ?? []).length),
    };
  },

  async getUnreadNotificationCount() {
    const result = await fetchApi<{ count: number }>('/notifications/unread-count');
    return Number(result.count ?? 0);
  },

  async markNotificationRead(notificationId: string) {
    return fetchApi(`/notifications/${notificationId}/read`, { method: 'PATCH' });
  },

  async markAllNotificationsRead() {
    return fetchApi('/notifications/read-all', { method: 'PATCH' });
  },

  async deleteNotification(notificationId: string) {
    return fetchApi(`/notifications/${notificationId}`, { method: 'DELETE' });
  },

  async scanReceipt(file: File) {
    const formData = new FormData();
    formData.append('receipt', file);
    return fetchApi<{ receipt: any; meta: { mimeType: string; fileSize: number; ocrConfidence: number } }>('/receipts/scan', {
      method: 'POST',
      body: formData,
    });
  },

  async getFinancialSummary() {
    return fetchApi<any>('/financial/summary');
  },

  async getMonthlyActivitySummary(month: string): Promise<MonthlyActivitySummaryResponse> {
    const params = new URLSearchParams({
      month,
      timezoneOffset: String(new Date().getTimezoneOffset()),
    });
    return fetchApi<MonthlyActivitySummaryResponse>(`/financial/monthly-activity?${params.toString()}`);
  },

  async getSpendingAnalytics(month: string): Promise<SpendingAnalyticsResponse> {
    const params = new URLSearchParams({
      month,
      timezoneOffset: String(new Date().getTimezoneOffset()),
    });
    return fetchApi<SpendingAnalyticsResponse>(`/financial/spending-analytics?${params.toString()}`);
  },

  async getGroupSettlementPlan(groupId: string) {
    return fetchApi<{
      groupId: string;
      groupName: string;
      transfers: Array<{ fromMemberId: string; toMemberId: string; amount: string | number }>;
      pairwiseBalances: Array<{ fromMemberId: string; toMemberId: string; amount: string | number }>;
      memberBalances: Array<{ memberId: string; netBalance: string | number; netBalancePaise: number }>;
    }>(`/groups/${groupId}/settlement-plan`);
  },

  async leaveGroup(groupId: string) {
    return fetchApi<{ success: boolean }>(`/groups/${groupId}/members/me`, { method: 'DELETE' });
  },

  // Dashboard
  async getDashboardData(): Promise<{
    totalOwed: number;
    totalOwe: number;
    netBalance: number;
    groups: Array<{ group: Group; memberCount: number; totalExpenses: number; myBalance: number; currentMemberId?: string; recentExpenses: Expense[]; membersPreview?: Array<{ id?: string; name: string; avatarUrl?: string | null }> }>;
    recentExpenses: Expense[];
    pendingSettlements: Settlement[];
    upcomingSubscriptions: any[];
    personalSummary: { month: string; spent: number; budget: number; utilizationPercent: number } | null;
    insights?: MemberInsights | null;
  }> {
    // One backend calculation feeds the dashboard. React never recalculates balances.
    const summary = await fetchApi<any>('/financial/summary');
    const groups = (summary.groups || []).map((row: any) => ({
      group: row.group,
      memberCount: Number(row.memberCount ?? 0),
      totalExpenses: Number(row.totalExpenses ?? 0),
      myBalance: Number(row.myBalance ?? 0),
      currentMemberId: row.currentMemberId,
      membersPreview: Array.isArray(row.membersPreview)
        ? row.membersPreview.map((member: any) => ({
            id: member.id,
            name: String(member.name ?? '').trim(),
            avatarUrl: member.avatarUrl ?? null,
          })).filter((member: { name: string }) => member.name)
        : [],
      recentExpenses: (row.recentExpenses || []).map((expense: any) =>
        normalizeExpense({ ...expense, groupName: expense.groupName ?? row.group?.name }),
      ),
    }));

    return {
      totalOwed: Number(summary.totalOwed ?? 0),
      totalOwe: Number(summary.totalOwe ?? 0),
      netBalance: Number(summary.netBalance ?? 0),
      groups,
      recentExpenses: (summary.recentExpenses || []).map((expense: any) => normalizeExpense(expense)),
      pendingSettlements: (summary.pendingSettlements || []).map((settlement: any) => normalizeSettlement(settlement)),
      upcomingSubscriptions: summary.upcomingSubscriptions || [],
      personalSummary: summary.personalSummary
        ? {
          month: summary.personalSummary.month,
          spent: Number(summary.personalSummary.spent ?? 0),
          budget: Number(summary.personalSummary.budget ?? 0),
          utilizationPercent: Number(summary.personalSummary.utilizationPercent ?? 0),
        }
        : null,
      insights: normalizeInsights(summary.insights),
    };
  },

  // Personal expenses
  async listPersonalExpenses(month?: string) {
    const query = month ? `?month=${encodeURIComponent(month)}` : '';
    const result = await fetchApi<any>(`/personal-expenses${query}`);
    return {
      expenses: (result.expenses || []).map((expense: any) => ({
        ...expense,
        amount: Number(expense.amount ?? 0),
        amountPaise: Number(expense.amountPaise ?? 0),
      })),
      summary: {
        ...result.summary,
        totalSpent: Number(result.summary?.totalSpent ?? 0),
        budget: Number(result.summary?.budget ?? 0),
        remaining: Number(result.summary?.remaining ?? 0),
        categoryBreakdown: (result.summary?.categoryBreakdown || []).map((row: any) => ({
          ...row,
          spent: Number(row.spent ?? 0),
        })),
        trends: (result.summary?.trends || []).map((row: any) => ({
          ...row,
          spent: Number(row.spent ?? 0),
        })),
      },
    };
  },

  async createPersonalExpense(data: { title: string; amount: number | string; category: string; date?: string; description?: string; idempotencyKey?: string }) {
    const idempotencyKey = data.idempotencyKey || (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    const result = await fetchApi<{ expense: any }>('/personal-expenses', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ ...data, idempotencyKey }),
    });
    return { ...result, expense: { ...result.expense, amount: Number(result.expense.amount ?? 0), amountPaise: Number(result.expense.amountPaise ?? 0) } };
  },

  async updatePersonalExpense(id: string, data: { title?: string; amount?: number | string; category?: string; date?: string; description?: string }) {
    const result = await fetchApi<{ expense: any }>(`/personal-expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    return { ...result, expense: { ...result.expense, amount: Number(result.expense.amount ?? 0), amountPaise: Number(result.expense.amountPaise ?? 0) } };
  },

  async deletePersonalExpense(id: string) {
    return fetchApi<{ success: boolean }>(`/personal-expenses/${id}`, { method: 'DELETE' });
  },

  async setPersonalBudget(data: { month?: string; amount: number | string }) {
    return fetchApi<{ budget: any }>('/personal-expenses/budget', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  // Subscriptions (member/group scope)
  async listSubscriptions() {
    return fetchApi<{ subscriptions: any[] }>('/subscriptions');
  },

  async createSubscription(data: { groupId: string; name: string; amount: number | string; billingCycle: string; nextRenewalDate: string; ownerMemberId?: string; participantIds?: string[]; memberShares?: Record<string, number | string> }) {
    return fetchApi<{ subscription: any }>('/subscriptions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async renewSubscription(id: string) {
    return fetchApi<{ success: boolean; expense: any; message: string; alreadyProcessed?: boolean }>(`/subscriptions/${id}/renew`, { method: 'POST' });
  },

  async cancelSubscription(id: string) {
    return fetchApi<{ success: boolean; message: string }>(`/subscriptions/${id}`, { method: 'DELETE' });
  },

  async updateSubscription(id: string, data: { name?: string; amount?: number | string; billingCycle?: string; nextRenewalDate?: string; isActive?: boolean }) {
    return fetchApi<{ subscription: any }>(`/subscriptions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async getGroupSummary(groupId: string) {
    return fetchApi(`/groups/${groupId}`);
  },

  // Trip Mode
  async listTrips() {
    return fetchApi<any>('/trips');
  },

  async createTrip(data: {
    name: string;
    destination: string;
    description?: string;
    startDate: string;
    endDate: string;
    budget?: number | string | null;
    currency?: string;
    coverImageUrl?: string;
    memberIds?: string[];
  }) {
    return fetchApi<{ trip: any }>('/trips', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getTrip(tripId: string) {
    return fetchApi<any>(`/trips/${tripId}`);
  },

  async updateTrip(tripId: string, data: Record<string, unknown>) {
    return fetchApi<{ trip: any }>(`/trips/${tripId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async inviteTripMember(tripId: string, email: string) {
    return fetchApi<{ member: any }>(`/trips/${tripId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async createItineraryItem(tripId: string, data: Record<string, unknown>) {
    return fetchApi<{ item: any }>(`/trips/${tripId}/itinerary`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateItineraryItem(tripId: string, itemId: string, data: Record<string, unknown>) {
    return fetchApi<{ item: any }>(`/trips/${tripId}/itinerary/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deleteItineraryItem(tripId: string, itemId: string) {
    return fetchApi<{ success: boolean }>(`/trips/${tripId}/itinerary/${itemId}`, {
      method: 'DELETE',
    });
  },

  // Admin
  async adminListUsers() {
    return (await fetchApiList<User>('/admin/users', 'users')).map(normalizeUser);
  },

  async adminGetUserDetail(userId: string) {
    return fetchApi<AdminUserDetail>(`/admin/users/${userId}`);
  },

  async adminListAllExpenses() {
    return fetchApiList<Expense>('/admin/expenses', 'expenses');
  },

  async adminListAllSettlements() {
    return fetchApiList<Settlement>('/admin/settlements', 'settlements');
  },

  async adminListAllSettlementsWithNetted() {
    const result = await fetchApi<{
      settlements?: ApiSettlementResponse[];
      nettedSettlements?: ApiSettlementResponse[];
    }>('/admin/settlements');
    return {
      settlements: (result.settlements ?? []).map(normalizeSettlement),
      nettedSettlements: (result.nettedSettlements ?? []).map(normalizeSettlement),
    };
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

  async adminDashboard(options?: { months?: number }) {
    const params = new URLSearchParams();
    if (options?.months) params.set('months', String(options.months));
    const query = params.toString();
    return fetchApi(`/admin/dashboard${query ? `?${query}` : ''}`);
  },

  async adminHealthCheck() {
    return fetchApi<{ status: string; database?: string; timestamp: string }>('/admin/health', {
      signal: AbortSignal.timeout(8000),
    });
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
    return fetchApi<{ success: true; expense: any; message: string; alreadyProcessed?: boolean }>(
      `/admin/subscriptions/${id}/renew`,
      { method: 'POST' }
    );
  },

  async adminDeleteSubscription(id: string) {
    return fetchApi<{ success: boolean; message: string }>(`/admin/subscriptions/${id}`, { method: 'DELETE' });
  },

  async getMaintenanceStatus() {
    return fetchApi<{ maintenanceMode: boolean; message: string }>('/auth/maintenance');
  },

  async setMaintenanceStatus(enabled: boolean, message?: string) {
    return fetchApi<{ maintenanceMode: boolean; message: string }>('/admin/maintenance', {
      method: 'PATCH',
      body: JSON.stringify({ enabled, message }),
    });
  },
};

export const apiClient = (USE_MOCK ? mockApiClient : realApiClient) as typeof realApiClient;

export const tokenStorage = {
  getAccess: () => localStorage.getItem('access_token'),
  setAccess: (token: string) => localStorage.setItem('access_token', token),
  clear: () => localStorage.removeItem('access_token'),
};

let refreshPromise: Promise<{ user: User; groups?: Group[] } | null> | null = null;

export async function refreshSessionViaCookie() {
  // Single-flight deduplication: only one /auth/refresh call in flight at a time.
  // Concurrent 401s or StrictMode double-effects share the same promise.
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const result = await fetchApi<{ user: User; groups?: Group[] }>('/auth/refresh', { method: 'POST' });
      return { ...result, user: normalizeUser(result.user) };
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export interface AdminUserDetail {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    avatarUrl?: string | null;
    emailVerified?: boolean;
    createdAt: string;
    updatedAt?: string;
    status: 'active' | 'inactive';
    groupMembers: Array<{ role: string; group: { id: string; name: string } }>;
    _count?: { groupMembers: number; createdExpenses: number };
  };
  activity: {
    expensesCreated: number;
    expensesPaid: number;
    settlementsTotal: number;
    settlementsCompleted: number;
    lastActivity: { timestamp: string; action: string; target: string } | null;
  };
}

export type ApiUser = User;
export type ApiGroup = Group;
export type ApiExpense = Expense;
export type ApiSettlement = Settlement;
export type ApiMember = GroupMember;
export type ApiActivity = ActivityEvent;
export type ApiNotification = MemberNotification;
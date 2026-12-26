import type {
  ActivityEvent,
  Expense,
  ExpenseCategory,
  Group,
  GroupMember,
  MemberNotification,
  Settlement,
  SplitMethod,
  User,
} from '../types/domain';

const API_BASE = import.meta.env.VITE_API_BASE
  || import.meta.env.VITE_API_BASE_URL
  || '';

import { mockApiClient } from './mockClient';

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

function createApiError(message: string, statusCode: number = 500, code?: string): Error & { statusCode: number; code?: string } {
  const error = new Error(message) as Error & { statusCode: number; code?: string };
  error.statusCode = statusCode;
  error.code = code;
  error.name = 'ApiError';
  return error;
}

async function fetchApi<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('access_token');
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed' }));
    throw createApiError(error.message || 'Request failed', response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

const realApiClient = {
  // Auth
  async login(credentials: { email: string; password: string }) {
    return fetchApi<{ user: User; groups: Group[]; access_token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  },

  async register(data: { email: string; password: string; display_name: string }) {
    return fetchApi<{ user: User; groups: Group[]; access_token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async logout() {
    return fetchApi('/auth/logout', { method: 'POST' });
  },

  async refreshSession() {
    return fetchApi<{ user: User; groups: Group[] }>('/auth/refresh', { method: 'POST' });
  },

  async getMe() {
    return fetchApi<{ user: User; groups: Group[] }>('/auth/me');
  },

  // Groups
  async listGroups() {
    const { groups } = await fetchApi<{ groups: Group[] }>('/groups');
    return groups;
  },

  async getGroup(groupId: string) {
    return fetchApi<{
      group: Group;
      members: GroupMember[];
      balances: Array<{ memberId: string; netBalance: number }>;
      currentMember: { id: string } | null;
      recentExpenses: Expense[];
    }>(`/groups/${groupId}`);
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
    const { members } = await fetchApi<{ members: GroupMember[] }>(`/groups/${groupId}/members`);
    return members;
  },

  async addGroupMember(groupId: string, data: { userId: string; name: string; email: string; upiHandle?: string }) {
    return fetchApi<GroupMember[]>(`/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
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
    const { expenses } = await fetchApi<{ expenses: Expense[] }>(`/expenses?groupId=${groupId}`);
    return expenses;
  },

  async getExpense(expenseId: string) {
    return fetchApi<Expense>(`/expenses/${expenseId}`);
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
      body: JSON.stringify(data),
    });
  },

  async updateExpense(expenseId: string, data: Partial<Expense>) {
    return fetchApi<Expense>(`/expenses/${expenseId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deleteExpense(expenseId: string) {
    return fetchApi(`/expenses/${expenseId}`, { method: 'DELETE' });
  },

  // Settlements
  async listGroupSettlements(groupId: string) {
    const { settlements } = await fetchApi<{ settlements: Settlement[] }>(`/settlements?groupId=${groupId}`);
    return settlements;
  },

  async listMemberSettlements(memberId: string) {
    return fetchApi<Settlement[]>(`/settlements?memberId=${memberId}`);
  },

  async getSettlement(settlementId: string) {
    return fetchApi<Settlement>(`/settlements/${settlementId}`);
  },

  async reportPayment(groupId: string, data: { settlementId: string; amount: number; reference?: string; notes?: string; screenshot?: File }) {
    const formData = new FormData();
    formData.append('settlementId', data.settlementId);
    formData.append('amount', data.amount.toString());
    if (data.reference) formData.append('reference', data.reference);
    if (data.notes) formData.append('notes', data.notes);
    if (data.screenshot) formData.append('screenshot', data.screenshot);

    return fetchApi(`/settlements/${groupId}/report-payment`, {
      method: 'POST',
      body: formData,
    });
  },

  async confirmPayment(paymentId: string) {
    return fetchApi(`/settlements/payments/${paymentId}/confirm`, { method: 'POST' });
  },

  async rejectPayment(paymentId: string, reason?: string) {
    return fetchApi(`/settlements/payments/${paymentId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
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

    return {
      totalOwed: 0,
      totalOwe: 0,
      groups: (groups ?? []).map((group: Group) => ({
        group,
        memberCount: 0,
        totalExpenses: 0,
        myBalance: 0,
        recentExpenses: [],
      })),
      recentExpenses: [],
      pendingSettlements: [],
    };
  },

  async getGroupSummary(groupId: string) {
    return fetchApi(`/groups/${groupId}`);
  },

  // Admin
  async adminListUsers() {
    const { users } = await fetchApi<{ users: User[] }>('/admin/users');
    return users;
  },

  async adminListAllExpenses() {
    const { expenses } = await fetchApi<{ expenses: Expense[] }>('/admin/expenses');
    return expenses;
  },

  async adminListAllSettlements() {
    const { settlements } = await fetchApi<{ settlements: Settlement[] }>('/admin/settlements');
    return settlements;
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
    const { groups } = await fetchApi<{ groups: Group[] }>('/admin/groups');
    return groups;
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
};

export const apiClient = USE_MOCK ? mockApiClient : realApiClient;

export const tokenStorage = {
  getAccess: () => localStorage.getItem('access_token'),
  setAccess: (token: string) => localStorage.setItem('access_token', token),
  clear: () => localStorage.removeItem('access_token'),
};

export async function refreshSessionViaCookie() {
  try {
    return await fetchApi<{ user: User; groups: Group[] }>('/auth/refresh', { method: 'POST' });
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
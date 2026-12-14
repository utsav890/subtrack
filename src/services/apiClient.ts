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

const API_BASE = import.meta.env.VITE_API_BASE ?? (import.meta.env.DEV ? 'http://localhost:3001' : '');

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

const apiClient = {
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
    return fetchApi<Group[]>('/groups');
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
    return fetchApi<GroupMember[]>(`/groups/${groupId}/members`);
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
    return fetchApi<Expense[]>(`/expenses?groupId=${groupId}`);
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
    return fetchApi<Settlement[]>(`/settlements?groupId=${groupId}`);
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
    const { groups } = await fetchApi<{ groups: Group[] }>('/auth/me');
    const groupsData = await Promise.all(
      groups.map(g => fetchApi<{
        group: Group;
        balances: Array<{ memberId: string; netBalance: number }>;
        currentMember: { id: string } | null;
        recentExpenses: Expense[];
      }>(`/groups/${g.id}`))
    );
    
    let totalOwed = 0;
    let totalOwe = 0;
    const allExpenses: any[] = [];

    for (const groupData of groupsData) {
      const myBalance = groupData.balances?.find((b: any) => b.memberId === groupData.currentMember?.id)?.netBalance || 0;
      
      if (myBalance > 0) totalOwed += myBalance;
      else totalOwe += Math.abs(myBalance);

      if (groupData.recentExpenses) {
        allExpenses.push(...groupData.recentExpenses);
      }
    }

    // Sort expenses by date
    allExpenses
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);

    groupsData.map((groupData) => {
      return {
        group: groupData.group,
        memberCount: groupData.balances?.length || 0,
        totalExpenses: groupData.recentExpenses?.reduce((sum, e) => sum + Number(e.amount), 0) || 0,
        myBalance: groupData.balances?.find((b: any) => b.memberId === groupData.currentMember?.id)?.netBalance || 0,
        recentExpenses: groupData.recentExpenses || [],
      };
    });

    return {
      totalOwed: 0,
      totalOwe: 0,
      groups: groupsData.map(gd => ({
        group: gd.group,
        memberCount: gd.balances?.length || 0,
        totalExpenses: gd.recentExpenses?.reduce((sum, e) => sum + Number(e.amount), 0) || 0,
        myBalance: gd.balances?.find((b: any) => b.memberId === gd.currentMember?.id)?.netBalance || 0,
        recentExpenses: gd.recentExpenses || [],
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
    return fetchApi<User[]>('/admin/users');
  },

  async adminListAllExpenses() {
    return fetchApi<Expense[]>('/admin/expenses');
  },

  async adminListAllSettlements() {
    return fetchApi<Settlement[]>('/admin/settlements');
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
    return fetchApi<Group[]>('/admin/groups');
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

export { apiClient };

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
import type {
  Expense,
  ExpenseCategory,
  Group,
  GroupMember,
  SplitMethod,
  User,
  MemberDashboardData,
} from '../types/domain';
import { initialMockDatabase, type MockDatabase } from '../data/mockData';
import { mockService } from './mockService';

const clone = <T>(data: T): T => JSON.parse(JSON.stringify(data));
const mockApiError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

let db: MockDatabase = clone(initialMockDatabase);
let currentUser: User | null = null;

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
    return {
      group: summary.group,
      members,
      balances,
      currentMember: { id: membership.id },
      recentExpenses: summary.recentExpenses,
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
    return mockService.getGroupExpenses(db, groupId);
  },

  async getExpense(expenseId: string) {
    const e = mockService.getExpense(db, expenseId);
    if (!e) throw new Error('Expense not found');
    const membership = memberOfGroup(e.groupId);
    if (!membership) throw new Error('Not a member of this group');
    return e;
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
    return mockService.getGroupSettlements(db, groupId);
  },

  async listMemberSettlements(memberId: string) {
    return mockService.getMemberSettlements(db, memberId);
  },

  async getSettlement(settlementId: string) {
    const s = db.settlements.find((x: { id: string }) => x.id === settlementId);
    if (!s) throw new Error('Settlement not found');
    return s;
  },

  async reportPayment(_groupId: string, _data: { settlementId: string; amount: number; reference?: string; notes?: string; screenshot?: File }) {
    await new Promise((r) => setTimeout(r, 300));
    return { success: true };
  },

  async confirmPayment(paymentId: string) {
    const u = requireUser();
    const membership = db.groupMembers.find(
      (m: GroupMember) => m.userId === u.id && m.status === 'active'
    );
    if (!membership) throw new Error('Not a member');
    const next = mockService.recordFullPayment(db, paymentId, membership.id);
    db = next;
    return { success: true };
  },

  async rejectPayment(_paymentId: string, _reason?: string) {
    return { success: true };
  },

  // Activity & Notifications
  async listGroupActivities(groupId: string, limit = 20) {
    return mockService.getGroupActivities(db, groupId, limit);
  },

  async listMyNotifications(groupId: string) {
    const membership = memberOfGroup(groupId);
    if (!membership) return { notifications: [], unread_count: 0 };
    const notifs = mockService.getMemberNotifications(db, membership.id);
    return { notifications: notifs, unread_count: notifs.filter((n) => !n.read).length };
  },

  async markNotificationRead(notificationId: string) {
    const next = mockService.markNotificationRead(db, notificationId);
    db = next;
    return { success: true };
  },

  async markAllNotificationsRead() {
    return { success: true };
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

  async adminListAllExpenses() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    return mockService.getAllExpenses(db);
  },

  async adminListAllSettlements() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    return mockService.getAllSettlements(db);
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

  async adminDashboard() {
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
        totalGroups: groups.length,
        totalExpenses: expenses.length,
        totalAmount: `$${totalAmount}`,
        pendingSettlements,
        completedSettlements,
      },
      recentUsers: users.slice(0, 5),
      recentExpenses: expenses.slice(0, 5).map((e: Expense) => ({ ...e, amount: `$${e.amount}` })),
    };
  },

  async adminListGroups() {
    const u = requireUser();
    if (u.role !== 'super_admin') throw new Error('Forbidden');
    return mockService.getAllGroups(db);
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
};

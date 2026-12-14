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
import { mockService, type MockDatabase } from './mockService';

export type ApiUser = User;
export type ApiGroup = Group;
export type ApiExpense = Expense;
export type ApiSettlement = Settlement;
export type ApiMember = GroupMember;
export type ApiActivity = ActivityEvent;
export type ApiNotification = MemberNotification;

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

let dbCache: MockDatabase | null = null;

async function getDb(): Promise<MockDatabase> {
  if (!dbCache) {
    dbCache = await mockService.loadInitialData();
  }
  return dbCache;
}

function setDb(db: MockDatabase) {
  dbCache = db;
}

const apiClient = {
  // Auth
  async login(credentials: { email: string; password: string }) {
    const db = await getDb();
    const user = db.users.find((u) => u.email === credentials.email);
    if (!user) throw new ApiError('Invalid credentials');
    // In real app, verify password hash
    const groups = mockService.getGroupsForUser(db, user.id);
    return { user, groups, access_token: `mock_token_${user.id}` };
  },

  async register(data: { email: string; password: string; display_name: string }) {
    const db = await getDb();
    if (db.users.some((u) => u.email === data.email)) {
      throw new ApiError('Email already registered');
    }
    const newUser: User = {
      id: `usr_${Date.now()}`,
      email: data.email,
      name: data.display_name,
      role: 'member',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const nextDb = mockService.addMember(db, {
      groupId: db.groups[0]?.id || '',
      userId: newUser.id,
      name: newUser.name,
      email: newUser.email,
    });
    nextDb.users.push(newUser);
    setDb(nextDb);
    const groups = mockService.getGroupsForUser(nextDb, newUser.id);
    return { user: newUser, groups, access_token: `mock_token_${newUser.id}` };
  },

  async logout() {
    // In real app, invalidate token
    return { success: true };
  },

  async refreshSession() {
    // In real app, refresh via cookie
    const db = await getDb();
    // For demo, return first user (super admin)
    const user = db.users[0];
    const groups = mockService.getGroupsForUser(db, user.id);
    return { user, groups };
  },

  // Groups
  async listGroups() {
    const db = await getDb();
    // This will be filtered by auth context based on user role
    return mockService.getAllGroups(db);
  },

  async getGroup(groupId: string) {
    const db = await getDb();
    return mockService.getGroup(db, groupId);
  },

  async createGroup(data: { name: string; description: string }) {
    const db = await getDb();
    // Get current user from token (mock)
    const user = db.users[0]; // Super admin for demo
    const nextDb = mockService.createGroup(db, { ...data, ownerId: user.id });
    setDb(nextDb);
    return mockService.getGroup(nextDb, nextDb.groups[0].id);
  },

  async updateGroup(groupId: string, data: Partial<Group>) {
    const db = await getDb();
    const nextDb = mockService.updateGroup(db, groupId, data);
    setDb(nextDb);
    return mockService.getGroup(nextDb, groupId);
  },

  async deleteGroup(groupId: string) {
    const db = await getDb();
    const nextDb = mockService.deleteGroup(db, groupId);
    setDb(nextDb);
    return { success: true };
  },

  // Group Members
  async listGroupMembers(groupId: string) {
    const db = await getDb();
    return mockService.getGroupMembers(db, groupId);
  },

  async addGroupMember(groupId: string, data: { userId: string; name: string; email: string; upiHandle?: string }) {
    const db = await getDb();
    const nextDb = mockService.addMember(db, { groupId, ...data });
    setDb(nextDb);
    return mockService.getGroupMembers(nextDb, groupId);
  },

  async removeGroupMember(memberId: string) {
    const db = await getDb();
    const nextDb = mockService.removeMember(db, memberId);
    setDb(nextDb);
    return { success: true };
  },

  async updateMemberRole(memberId: string, role: 'admin' | 'member') {
    const db = await getDb();
    const nextDb = mockService.updateMemberRole(db, memberId, role);
    setDb(nextDb);
    return mockService.getMember(nextDb, memberId);
  },

  // Expenses
  async listGroupExpenses(groupId: string) {
    const db = await getDb();
    return mockService.getGroupExpenses(db, groupId);
  },

  async getExpense(expenseId: string) {
    const db = await getDb();
    return mockService.getExpense(db, expenseId);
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
    const db = await getDb();
    // Get current user from token (mock)
    const user = db.users[0];
    const nextDb = mockService.createExpense(db, { ...data, createdBy: user.id });
    setDb(nextDb);
    return mockService.getExpense(nextDb, nextDb.expenses[0].id);
  },

  async updateExpense(expenseId: string, data: Partial<Expense>) {
    const db = await getDb();
    const nextDb = mockService.updateExpense(db, expenseId, data);
    setDb(nextDb);
    return mockService.getExpense(nextDb, expenseId);
  },

  async deleteExpense(expenseId: string) {
    const db = await getDb();
    const nextDb = mockService.deleteExpense(db, expenseId);
    setDb(nextDb);
    return { success: true };
  },

  // Settlements
  async listGroupSettlements(groupId: string) {
    const db = await getDb();
    return mockService.getGroupSettlements(db, groupId);
  },

  async listMemberSettlements(memberId: string) {
    const db = await getDb();
    return mockService.getMemberSettlements(db, memberId);
  },

  async recordPayment(settlementId: string, data: { amount: number; notes?: string }) {
    const db = await getDb();
    const user = db.users[0];
    const nextDb = mockService.recordPayment(db, { settlementId, ...data, paidBy: user.id });
    setDb(nextDb);
    return mockService.getGroupSettlements(nextDb, nextDb.settlements[0]?.groupId || '');
  },

  async recordFullPayment(settlementId: string) {
    const db = await getDb();
    const user = db.users[0];
    const nextDb = mockService.recordFullPayment(db, settlementId, user.id);
    setDb(nextDb);
    return mockService.getGroupSettlements(nextDb, nextDb.settlements[0]?.groupId || '');
  },

  // Activity & Notifications
  async listGroupActivities(groupId: string, limit = 20) {
    const db = await getDb();
    return mockService.getGroupActivities(db, groupId, limit);
  },

  async listMyNotifications(groupId: string) {
    const db = await getDb();
    // Get current user's member in this group
    const user = db.users[0];
    const member = mockService.getMemberByUserId(db, groupId, user.id);
    if (!member) return { notifications: [], unread_count: 0 };
    const notifications = mockService.getMemberNotifications(db, member.id);
    return { notifications, unread_count: notifications.filter((n) => !n.read).length };
  },

  async markNotificationRead(notificationId: string) {
    const db = await getDb();
    const nextDb = mockService.markNotificationRead(db, notificationId);
    setDb(nextDb);
    return { success: true };
  },

  // Dashboard
  async getDashboardData() {
    const db = await getDb();
    const user = db.users[0];
    return mockService.getDashboardData(db, user.id);
  },

  async getGroupSummary(groupId: string) {
    const db = await getDb();
    const user = db.users[0];
    return mockService.getGroupSummary(db, groupId, user.id);
  },

  // Admin
  async adminListUsers() {
    const db = await getDb();
    return mockService.getAllUsers(db);
  },

  async adminListAllExpenses() {
    const db = await getDb();
    return mockService.getAllExpenses(db);
  },

  async adminListAllSettlements() {
    const db = await getDb();
    return mockService.getAllSettlements(db);
  },

  async adminSuspendUser(userId: string) {
    const db = await getDb();
    const nextDb = mockService.suspendUser(db, userId);
    setDb(nextDb);
    return { success: true };
  },

  async adminActivateUser(userId: string) {
    const db = await getDb();
    const nextDb = mockService.activateUser(db, userId);
    setDb(nextDb);
    return { success: true };
  },
};

export { apiClient, getDb, setDb, type MockDatabase };

export const tokenStorage = {
  getAccess: () => localStorage.getItem('access_token'),
  setAccess: (token: string) => localStorage.setItem('access_token', token),
  clear: () => localStorage.removeItem('access_token'),
};

export async function refreshSessionViaCookie() {
  try {
    return await apiClient.refreshSession();
  } catch {
    return null;
  }
}
import type {
  Expense,
  ExpenseCategory,
  ExpenseShare,
  Group,
  GroupMember,
  MemberNotification,
  Settlement,
  SplitMethod,
  User,
  ActivityEvent,
} from '../types/domain';
import { initialMockDatabase, type MockDatabase } from '../data/mockData';

const clone = <T>(data: T): T => JSON.parse(JSON.stringify(data));

const generateId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const nowISO = () => new Date().toISOString();
const mockApiError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

const calculateEqualShares = (amount: number, participantCount: number): number[] => {
  const base = Math.floor((amount * 100) / participantCount) / 100;
  const remainder = Math.round((amount - base * participantCount) * 100) / 100;
  const shares = Array(participantCount).fill(base);
  for (let i = 0; i < Math.round(remainder * 100); i++) {
    shares[i] = Math.round((shares[i] + 0.01) * 100) / 100;
  }
  return shares;
};

export const mockService = {
  async loadInitialData(): Promise<MockDatabase> {
    await new Promise((r) => setTimeout(r, 180));
    return clone(initialMockDatabase);
  },

  // User operations
  getUser(db: MockDatabase, userId: string): User | undefined {
    return db.users.find((u) => u.id === userId);
  },

  getUserByEmail(db: MockDatabase, email: string): User | undefined {
    return db.users.find((u) => u.email === email);
  },

  // Group operations
  getGroupsForUser(db: MockDatabase, userId: string): Group[] {
    const memberGroups = db.groupMembers
      .filter((m) => m.userId === userId && m.status === 'active')
      .map((m) => m.groupId);
    return db.groups.filter((g) => memberGroups.includes(g.id));
  },

  getAllGroups(db: MockDatabase): Group[] {
    return [...db.groups].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  getGroup(db: MockDatabase, groupId: string): Group | undefined {
    return db.groups.find((g) => g.id === groupId);
  },

  createGroup(
    db: MockDatabase,
    input: { name: string; description: string; ownerId: string }
  ): MockDatabase {
    const next = clone(db);
    const group: Group = {
      id: generateId('grp'),
      name: input.name.trim(),
      description: input.description.trim(),
      currency: 'INR',
      ownerId: input.ownerId,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    next.groups.push(group);

    // Add owner as admin member
    const owner = next.users.find((u) => u.id === input.ownerId);
    if (owner) {
      const member: GroupMember = {
        id: generateId('mem'),
        groupId: group.id,
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        avatar: owner.avatar,
        role: 'admin',
        status: 'active',
        upiHandle: owner.id === 'usr_super_admin' ? 'utsav@okicici' : undefined,
        joinedAt: nowISO(),
      };
      next.groupMembers.push(member);
    }

    next.activities.unshift({
      id: generateId('act'),
      groupId: group.id,
      actorName: owner?.name || 'Unknown',
      actorId: input.ownerId,
      action: 'created group',
      target: group.name,
      timestamp: nowISO(),
      category: 'group',
    });

    return next;
  },

  updateGroup(db: MockDatabase, groupId: string, updates: Partial<Group>): MockDatabase {
    const next = clone(db);
    const idx = next.groups.findIndex((g) => g.id === groupId);
    if (idx >= 0) {
      next.groups[idx] = { ...next.groups[idx], ...updates, updatedAt: nowISO() };
      next.activities.unshift({
        id: generateId('act'),
        groupId,
        actorName: 'System',
        actorId: 'system',
        action: 'updated group',
        target: next.groups[idx].name,
        timestamp: nowISO(),
        category: 'group',
      });
    }
    return next;
  },

  deleteGroup(db: MockDatabase, groupId: string): MockDatabase {
    const next = clone(db);
    next.groups = next.groups.filter((g) => g.id !== groupId);
    next.groupMembers = next.groupMembers.filter((m) => m.groupId !== groupId);
    next.expenses = next.expenses.filter((e) => e.groupId !== groupId);
    next.settlements = next.settlements.filter((s) => s.groupId !== groupId);
    next.activities = next.activities.filter((a) => a.groupId !== groupId);
    next.notifications = next.notifications.filter((n) =>
      !next.groupMembers.some((m) => m.id === n.memberId && m.groupId === groupId)
    );
    return next;
  },

  // Group Member operations
  getGroupMembers(db: MockDatabase, groupId: string): GroupMember[] {
    return db.groupMembers.filter((m) => m.groupId === groupId && m.status === 'active');
  },

  getMember(db: MockDatabase, memberId: string): GroupMember | undefined {
    return db.groupMembers.find((m) => m.id === memberId);
  },

  getMemberByUserId(db: MockDatabase, groupId: string, userId: string): GroupMember | undefined {
    return db.groupMembers.find((m) => m.groupId === groupId && m.userId === userId);
  },

  addMember(
    db: MockDatabase,
    input: { groupId: string; email: string }
  ): MockDatabase {
    const email = input.email.trim().toLowerCase();
    const user = db.users.find((candidate) => candidate.email.trim().toLowerCase() === email);
    if (!user) throw mockApiError('No SubTrack account found with that email', 404);

    const next = clone(db);
    const group = next.groups.find((candidate) => candidate.id === input.groupId);
    if (!group) throw mockApiError('Group not found', 404);

    const existing = next.groupMembers.find(
      (member) => member.groupId === input.groupId && member.userId === user.id
    );
    if (existing?.status === 'active') {
      throw mockApiError('This account is already a member of the group', 409);
    }

    let member: GroupMember;
    if (existing) {
      if (existing.status !== 'inactive') {
        throw mockApiError('This account already has a membership in the group', 409);
      }
      existing.status = 'active';
      existing.joinedAt = nowISO();
      existing.name = user.name;
      existing.email = user.email;
      existing.avatar = user.avatar;
      member = existing;
    } else {
      member = {
        id: generateId('mem'),
        groupId: input.groupId,
        userId: user.id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        role: 'member',
        status: 'active',
        joinedAt: nowISO(),
      };
      next.groupMembers.push(member);
    }

    next.activities.unshift({
      id: generateId('act'),
      groupId: input.groupId,
      actorName: 'Admin',
      actorId: 'admin',
      action: 'added member',
      target: `${member.name} to ${group?.name || 'group'}`,
      timestamp: nowISO(),
      category: 'member',
    });
    next.notifications.unshift({
      id: generateId('notif'),
      memberId: member.id,
      title: `Added to group: ${group.name}`,
      body: `You've been added to "${group.name}"`,
      createdAt: nowISO(),
      read: false,
      type: 'info',
    });

    return next;
  },

  removeMember(db: MockDatabase, memberId: string): MockDatabase {
    const next = clone(db);
    const member = next.groupMembers.find((m) => m.id === memberId);
    if (!member) return next;

    next.groupMembers = next.groupMembers.filter((m) => m.id !== memberId);

    const group = next.groups.find((g) => g.id === member.groupId);
    next.activities.unshift({
      id: generateId('act'),
      groupId: member.groupId,
      actorName: 'Admin',
      actorId: 'admin',
      action: 'removed member',
      target: `${member.name} from ${group?.name || 'group'}`,
      timestamp: nowISO(),
      category: 'member',
    });

    return next;
  },

  updateMemberRole(db: MockDatabase, memberId: string, role: 'admin' | 'member'): MockDatabase {
    const next = clone(db);
    const idx = next.groupMembers.findIndex((m) => m.id === memberId);
    if (idx >= 0) {
      next.groupMembers[idx].role = role;
      const group = next.groups.find((g) => g.id === next.groupMembers[idx].groupId);
      next.activities.unshift({
        id: generateId('act'),
        groupId: next.groupMembers[idx].groupId,
        actorName: 'Admin',
        actorId: 'admin',
        action: 'changed role',
        target: `${next.groupMembers[idx].name} to ${role} in ${group?.name || 'group'}`,
        timestamp: nowISO(),
        category: 'member',
      });
    }
    return next;
  },

  // Expense operations
  getGroupExpenses(db: MockDatabase, groupId: string): Expense[] {
    return db.expenses
      .filter((e) => e.groupId === groupId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },

  getExpense(db: MockDatabase, expenseId: string): Expense | undefined {
    return db.expenses.find((e) => e.id === expenseId);
  },

  getRecentExpenses(db: MockDatabase, groupId: string, limit = 5): Expense[] {
    return this.getGroupExpenses(db, groupId).slice(0, limit);
  },

  createExpense(
    db: MockDatabase,
    input: {
      groupId: string;
      title: string;
      amount: number;
      category: ExpenseCategory;
      date: string;
      paidBy: string; // memberId
      participants: string[]; // memberIds
      splitMethod: SplitMethod;
      customShares?: Record<string, number>; // memberId -> amount
      description?: string;
      createdBy: string; // userId
    }
  ): MockDatabase {
    const next = clone(db);
    const group = next.groups.find((g) => g.id === input.groupId);
    const creator = next.users.find((u) => u.id === input.createdBy);

    let shares: ExpenseShare[];

    if (input.splitMethod === 'equal') {
      const amounts = calculateEqualShares(input.amount, input.participants.length);
      shares = input.participants.map((memberId, i) => ({
        memberId,
        amount: amounts[i],
        paid: memberId === input.paidBy,
        paidAt: memberId === input.paidBy ? nowISO() : undefined,
      }));
    } else {
      shares = input.participants.map((memberId) => ({
        memberId,
        amount: input.customShares?.[memberId] ?? 0,
        paid: memberId === input.paidBy,
        paidAt: memberId === input.paidBy ? nowISO() : undefined,
      }));
    }

    const expense: Expense = {
      id: generateId('exp'),
      groupId: input.groupId,
      title: input.title.trim(),
      amount: input.amount,
      category: input.category,
      date: input.date,
      paidBy: input.paidBy,
      participants: input.participants,
      splitMethod: input.splitMethod,
      shares,
      description: input.description?.trim(),
      createdBy: input.createdBy,
      createdAt: nowISO(),
      updatedAt: nowISO(),
    };
    next.expenses.unshift(expense);

    // Create settlements for unpaid shares
    shares
      .filter((s) => !s.paid)
      .forEach((share) => {
        const settlement: Settlement = {
          id: generateId('set'),
          groupId: input.groupId,
          fromMemberId: share.memberId,
          toMemberId: input.paidBy,
          amount: share.amount,
          expenseId: expense.id,
          status: 'pending',
          notes: `For "${expense.title}"`,
          createdAt: nowISO(),
        };
        next.settlements.unshift(settlement);

        // Add notification
        const fromMember = next.groupMembers.find((m) => m.id === share.memberId);
        const toMember = next.groupMembers.find((m) => m.id === input.paidBy);
        if (fromMember && toMember) {
          next.notifications.unshift({
            id: generateId('notif'),
            memberId: share.memberId,
            title: `You owe ₹${share.amount} to ${toMember.name}`,
            body: `For "${expense.title}" in ${group?.name || 'group'}`,
            createdAt: nowISO(),
            read: false,
            type: 'settlement',
          });
        }
      });

    next.activities.unshift({
      id: generateId('act'),
      groupId: input.groupId,
      actorName: creator?.name || 'Unknown',
      actorId: input.createdBy,
      action: 'added expense',
      target: `${expense.title} (₹${expense.amount})`,
      timestamp: nowISO(),
      category: 'expense',
    });

    return next;
  },

  updateExpense(
    db: MockDatabase,
    expenseId: string,
    updates: Partial<Expense>
  ): MockDatabase {
    const next = clone(db);
    const idx = next.expenses.findIndex((e) => e.id === expenseId);
    if (idx < 0) return next;

    const oldExpense = next.expenses[idx];
    next.expenses[idx] = { ...oldExpense, ...updates, updatedAt: nowISO() };

    next.activities.unshift({
      id: generateId('act'),
      groupId: oldExpense.groupId,
      actorName: 'Member',
      actorId: 'member',
      action: 'updated expense',
      target: oldExpense.title,
      timestamp: nowISO(),
      category: 'expense',
    });

    return next;
  },

  deleteExpense(db: MockDatabase, expenseId: string): MockDatabase {
    const next = clone(db);
    const expense = next.expenses.find((e) => e.id === expenseId);
    if (!expense) return next;

    next.expenses = next.expenses.filter((e) => e.id !== expenseId);
    next.settlements = next.settlements.filter((s) => s.expenseId !== expenseId);

    next.activities.unshift({
      id: generateId('act'),
      groupId: expense.groupId,
      actorName: 'Member',
      actorId: 'member',
      action: 'deleted expense',
      target: expense.title,
      timestamp: nowISO(),
      category: 'expense',
    });

    return next;
  },

  // Settlement operations
  getGroupSettlements(db: MockDatabase, groupId: string): Settlement[] {
    return db.settlements
      .filter((s) => s.groupId === groupId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  getMemberSettlements(db: MockDatabase, memberId: string): Settlement[] {
    return db.settlements
      .filter((s) => s.fromMemberId === memberId || s.toMemberId === memberId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  recordPayment(
    db: MockDatabase,
    input: {
      settlementId: string;
      amount: number;
      notes?: string;
      paidBy: string; // memberId making the payment
    }
  ): MockDatabase {
    const next = clone(db);
    const settlement = next.settlements.find((s) => s.id === input.settlementId);
    if (!settlement) return next;

    const fromMember = next.groupMembers.find((m) => m.id === settlement.fromMemberId);
    const toMember = next.groupMembers.find((m) => m.id === settlement.toMemberId);
    const expense = next.expenses.find((e) => e.id === settlement.expenseId);

    // Update settlement
    settlement.amount = Math.max(0, settlement.amount - input.amount);
    if (settlement.amount <= 0) {
      settlement.status = 'completed';
      settlement.completedAt = nowISO();
    } else {
      settlement.status = 'partial';
    }
    if (input.notes) settlement.notes = input.notes;

    // Update expense share
    if (expense) {
      const share = expense.shares.find((s) => s.memberId === settlement.fromMemberId);
      if (share) {
        share.paid = true;
        share.paidAt = nowISO();
      }
      // Check if all shares paid
      const allPaid = expense.shares.every((s) => s.paid);
      if (allPaid) {
        // All settled
      }
    }

    // Add notification to recipient
    if (toMember) {
      next.notifications.unshift({
        id: generateId('notif'),
        memberId: toMember.id,
        title: `${fromMember?.name || 'Someone'} paid ₹${input.amount}`,
        body: `For "${expense?.title || 'expense'}"`,
        createdAt: nowISO(),
        read: false,
        type: 'settlement',
      });
    }

    next.activities.unshift({
      id: generateId('act'),
      groupId: settlement.groupId,
      actorName: fromMember?.name || 'Member',
      actorId: fromMember?.userId || 'unknown',
      action: 'paid',
      target: `₹${input.amount} to ${toMember?.name || 'member'}`,
      timestamp: nowISO(),
      category: 'settlement',
    });

    return next;
  },

  recordFullPayment(db: MockDatabase, settlementId: string, paidBy: string): MockDatabase {
    const settlement = db.settlements.find((s) => s.id === settlementId);
    if (!settlement) return db;
    return this.recordPayment(db, { settlementId, amount: settlement.amount, paidBy });
  },

  // Activity & Notifications
  getGroupActivities(db: MockDatabase, groupId: string, limit = 20): ActivityEvent[] {
    return db.activities
      .filter((a) => a.groupId === groupId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit);
  },

  getMemberNotifications(db: MockDatabase, memberId: string): MemberNotification[] {
    return db.notifications
      .filter((n) => n.memberId === memberId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  markNotificationRead(db: MockDatabase, notificationId: string): MockDatabase {
    const next = clone(db);
    const notif = next.notifications.find((n) => n.id === notificationId);
    if (notif) notif.read = true;
    return next;
  },

  // Dashboard calculations
  getMemberBalance(db: MockDatabase, memberId: string, groupId: string): number {
    const settlements = db.settlements.filter(
      (s) => s.groupId === groupId && (s.fromMemberId === memberId || s.toMemberId === memberId)
    );
    let balance = 0;
    settlements.forEach((s) => {
      if (s.toMemberId === memberId) balance += s.amount; // owed to me
      if (s.fromMemberId === memberId) balance -= s.amount; // I owe
    });
    return balance;
  },

  getGroupSummary(db: MockDatabase, groupId: string, currentUserId: string): {
    group: Group;
    memberCount: number;
    totalExpenses: number;
    myBalance: number;
    recentExpenses: Expense[];
  } | null {
    const group = db.groups.find((g) => g.id === groupId);
    if (!group) return null;

    const members = this.getGroupMembers(db, groupId);
    const expenses = this.getGroupExpenses(db, groupId);
    const currentMember = members.find((m) => m.userId === currentUserId);
    if (!currentMember) return null;

    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const myBalance = this.getMemberBalance(db, currentMember.id, groupId);
    const recentExpenses = expenses.slice(0, 5);

    return { group, memberCount: members.length, totalExpenses, myBalance, recentExpenses };
  },

  getDashboardData(db: MockDatabase, userId: string): {
    totalOwed: number;
    totalOwe: number;
    groups: { group: Group; memberCount: number; totalExpenses: number; myBalance: number; recentExpenses: Expense[]; membersPreview: Array<{ id: string; name: string; avatarUrl: string | null }> }[];
    recentExpenses: Expense[];
    pendingSettlements: Settlement[];
  } {
    const userGroups = this.getGroupsForUser(db, userId);
    let totalOwed = 0;
    let totalOwe = 0;
    const groupSummaries: { group: Group; memberCount: number; totalExpenses: number; myBalance: number; recentExpenses: Expense[]; membersPreview: Array<{ id: string; name: string; avatarUrl: string | null }> }[] = [];
    const allPendingSettlements: Settlement[] = [];

    userGroups.forEach((group) => {
      const members = this.getGroupMembers(db, group.id);
      const currentMember = members.find((m) => m.userId === userId);
      if (!currentMember) return;

      const expenses = this.getGroupExpenses(db, group.id);
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
      const myBalance = this.getMemberBalance(db, currentMember.id, group.id);
      const enrichExpense = (expense: Expense): Expense & { groupName?: string; paidByName?: string } => ({
        ...expense,
        groupName: group.name,
        paidByName: members.find((m) => m.id === expense.paidBy)?.name || 'Unknown',
      });
      const recentExpenses = expenses.slice(0, 3).map(enrichExpense);

      if (myBalance > 0) totalOwed += myBalance;
      else totalOwe += Math.abs(myBalance);

      const pending = this.getGroupSettlements(db, group.id)
        .filter((s) => s.fromMemberId === currentMember.id && s.status !== 'completed')
        .map((settlement) => ({
          ...settlement,
          groupName: group.name,
          fromMemberName: members.find((m) => m.id === settlement.fromMemberId)?.name,
          toMemberName: members.find((m) => m.id === settlement.toMemberId)?.name,
          expenseTitle: db.expenses.find((e) => e.id === settlement.expenseId)?.title,
        }));
      allPendingSettlements.push(...pending);

      const membersPreview = members.slice(0, 5).map((member) => ({
        id: member.id,
        name: member.name,
        avatarUrl: (member as any).avatar ?? (member as any).avatarUrl ?? null,
      }));
      groupSummaries.push({ group, memberCount: members.length, totalExpenses, myBalance, recentExpenses, membersPreview });
    });

    // Get recent expenses across all groups
    const allExpenses = userGroups.flatMap((group) => {
      const members = this.getGroupMembers(db, group.id);
      return this.getGroupExpenses(db, group.id).map((expense) => ({
        ...expense,
        groupName: group.name,
        paidByName: members.find((m) => m.id === expense.paidBy)?.name || 'Unknown',
      }));
    });
    const recentExpenses = allExpenses
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);

    return { totalOwed, totalOwe, groups: groupSummaries, recentExpenses, pendingSettlements: allPendingSettlements.slice(0, 5) };
  },

  // Admin operations
  getAllUsers(db: MockDatabase): User[] {
    return [...db.users].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  getAllExpenses(db: MockDatabase): Expense[] {
    return [...db.expenses].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  getAllSettlements(db: MockDatabase): Settlement[] {
    return [...db.settlements].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  suspendUser(db: MockDatabase, userId: string): MockDatabase {
    const next = clone(db);
    const user = next.users.find((u) => u.id === userId);
    if (user && user.role !== 'super_admin') {
      // Deactivate all memberships
      next.groupMembers
        .filter((m) => m.userId === userId)
        .forEach((m) => { m.status = 'inactive'; });
      next.activities.unshift({
        id: generateId('act'),
        groupId: 'system',
        actorName: 'Super Admin',
        actorId: 'super_admin',
        action: 'suspended user',
        target: user.name,
        timestamp: nowISO(),
        category: 'member',
      });
    }
    return next;
  },

  activateUser(db: MockDatabase, userId: string): MockDatabase {
    const next = clone(db);
    next.groupMembers
      .filter((m) => m.userId === userId)
      .forEach((m) => { m.status = 'active'; });
    return next;
  },
};

export type { MockDatabase };
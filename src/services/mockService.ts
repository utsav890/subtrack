import type {
  BillingItem,
  BillingStatus,
  GroupSettings,
  Member,
  Payment,
  PaymentMethod,
  ReminderChannel,
  Subscription,
} from '../types/domain';
import { initialMockDatabase, type MockDatabase } from '../data/mockData';

const clone = <T,>(data: T): T => JSON.parse(JSON.stringify(data));

export const mockService = {
  async loadInitialData(): Promise<MockDatabase> {
    await new Promise((r) => setTimeout(r, 180));
    return clone(initialMockDatabase);
  },

  createMember(
    db: MockDatabase,
    input: {
      groupId: string;
      name: string;
      email: string;
      phone: string;
      upiHandle?: string;
    }
  ): MockDatabase {
    const next = clone(db);
    const id = `mem_${Date.now()}`;
    const newMember: Member = {
      id,
      groupId: input.groupId,
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      role: 'member',
      upiHandle: input.upiHandle?.trim() || undefined,
      status: 'active',
      joinedAt: new Date().toISOString(),
    };
    next.members.push(newMember);
    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: input.groupId,
      actorName: 'Sacha',
      action: 'added member',
      target: newMember.name,
      timestamp: new Date().toISOString(),
      category: 'member',
    });
    return next;
  },

  createSubscription(
    db: MockDatabase,
    input: {
      groupId: string;
      name: string;
      provider: string;
      planName: string;
      monthlyCost: number;
      billingDay: number;
      splitMode?: 'equal' | 'custom';
      allocations: { memberId: string; amount: number }[];
    }
  ): MockDatabase {
    const next = clone(db);
    const id = `sub_${Date.now()}`;
    const nextDue = new Date();
    nextDue.setDate(input.billingDay);
    if (nextDue.getTime() < Date.now()) {
      nextDue.setMonth(nextDue.getMonth() + 1);
    }

    const sub: Subscription = {
      id,
      groupId: input.groupId,
      name: input.name.trim(),
      provider: input.provider.trim() || input.name.trim(),
      planName: input.planName.trim() || 'Shared Plan',
      monthlyCost: input.monthlyCost,
      billingDay: input.billingDay,
      nextBillingDate: nextDue.toISOString().slice(0, 10),
      status: 'active',
      splitMode: input.splitMode || 'custom',
      allocations: input.allocations,
    };
    next.subscriptions.push(sub);
    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: input.groupId,
      actorName: 'Sacha',
      action: 'created subscription',
      target: `${sub.name} (₹${sub.monthlyCost}/mo)`,
      timestamp: new Date().toISOString(),
      category: 'subscription',
    });
    return next;
  },

  generateBillingCycle(
    db: MockDatabase,
    input: {
      groupId: string;
      subscriptionId: string;
      label: string;
      dueDate: string;
    }
  ): MockDatabase {
    const next = clone(db);
    const sub = next.subscriptions.find((s) => s.id === input.subscriptionId);
    if (!sub) return next;

    const cycleId = `cyc_${Date.now()}`;
    next.billingCycles.unshift({
      id: cycleId,
      groupId: input.groupId,
      subscriptionId: sub.id,
      label: input.label.trim(),
      periodStart: input.dueDate.slice(0, 7) + '-01',
      periodEnd: input.dueDate,
      dueDate: input.dueDate,
      totalExpected: sub.monthlyCost,
      status: 'open',
    });

    sub.allocations.forEach((alloc) => {
      const item: BillingItem = {
        id: `bi_${Date.now()}_${alloc.memberId}`,
        cycleId,
        groupId: input.groupId,
        subscriptionId: sub.id,
        memberId: alloc.memberId,
        amount: alloc.amount,
        dueDate: input.dueDate,
        status: alloc.memberId === 'mem_sacha' ? 'paid' : 'pending',
        paidAt: alloc.memberId === 'mem_sacha' ? new Date().toISOString() : undefined,
      };
      next.billingItems.unshift(item);
    });

    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: input.groupId,
      actorName: 'Sacha',
      action: 'generated billing cycle',
      target: `${input.label} (₹${sub.monthlyCost})`,
      timestamp: new Date().toISOString(),
      category: 'billing',
    });
    return next;
  },

  sendReminder(
    db: MockDatabase,
    input: {
      groupId: string;
      billingItemId: string;
      channel: ReminderChannel;
      message: string;
    }
  ): MockDatabase {
    const next = clone(db);
    const item = next.billingItems.find((b) => b.id === input.billingItemId);
    const member = item ? next.members.find((m) => m.id === item.memberId) : undefined;
    if (!item || !member) return next;

    next.reminderLogs.unshift({
      id: `remlog_${Date.now()}`,
      groupId: input.groupId,
      memberId: member.id,
      billingItemId: item.id,
      channel: input.channel,
      sentAt: new Date().toISOString(),
      status: 'sent',
      messagePreview: input.message,
    });

    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: input.groupId,
      actorName: 'Sacha',
      action: `sent ${input.channel} reminder to`,
      target: `${member.name} (₹${item.amount})`,
      timestamp: new Date().toISOString(),
      category: 'reminder',
    });

    return next;
  },

  updateBillingItemStatus(
    db: MockDatabase,
    billingItemId: string,
    status: BillingStatus
  ): MockDatabase {
    const next = clone(db);
    const item = next.billingItems.find((b) => b.id === billingItemId);
    if (!item) return next;
    item.status = status;
    if (status === 'paid' && !item.paidAt) {
      item.paidAt = new Date().toISOString();
    }
    const member = next.members.find((m) => m.id === item.memberId);
    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: item.groupId,
      actorName: 'Sacha',
      action: `marked ${member?.name || 'member'} billing as ${status}`,
      target: `₹${item.amount}`,
      timestamp: new Date().toISOString(),
      category: 'billing',
    });
    return next;
  },

  simulateMemberPayment(
    db: MockDatabase,
    input: {
      billingItemId: string;
      method: PaymentMethod;
    }
  ): MockDatabase {
    const next = clone(db);
    const item = next.billingItems.find((b) => b.id === input.billingItemId);
    if (!item) return next;
    const member = next.members.find((m) => m.id === item.memberId);
    const sub = next.subscriptions.find((s) => s.id === item.subscriptionId);

    const now = new Date().toISOString();
    item.status = 'paid';
    item.paidAt = now;

    const payment: Payment = {
      id: `pay_${Date.now()}`,
      groupId: item.groupId,
      billingItemId: item.id,
      subscriptionId: item.subscriptionId,
      memberId: item.memberId,
      amount: item.amount,
      method: input.method,
      reference: `SIM-${Math.floor(100000 + Math.random() * 900000)}`,
      paidAt: now,
      status: 'completed',
      isSimulated: true,
    };
    next.payments.unshift(payment);

    next.notifications.unshift({
      id: `notif_${Date.now()}`,
      memberId: item.memberId,
      title: 'Simulated payment recorded',
      body: `Demo checkout recorded ₹${item.amount} for ${sub?.name || 'subscription'} via ${input.method}.`,
      createdAt: now,
      read: false,
      type: 'payment',
    });

    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: item.groupId,
      actorName: member?.name || 'Member',
      action: 'completed simulated payment of',
      target: `₹${item.amount} for ${sub?.name || 'subscription'}`,
      timestamp: now,
      category: 'payment',
    });

    return next;
  },

  updateGroupSettings(db: MockDatabase, settings: GroupSettings): MockDatabase {
    const next = clone(db);
    const idx = next.settings.findIndex((s) => s.groupId === settings.groupId);
    if (idx >= 0) {
      next.settings[idx] = settings;
    } else {
      next.settings.push(settings);
    }
    next.activities.unshift({
      id: `act_${Date.now()}`,
      groupId: settings.groupId,
      actorName: 'Sacha',
      action: 'updated group settings',
      target: `Grace period ${settings.gracePeriodDays}d`,
      timestamp: new Date().toISOString(),
      category: 'settings',
    });
    return next;
  },
};

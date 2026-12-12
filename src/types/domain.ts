export type UserRole = 'admin' | 'member';

export type BillingStatus = 'pending' | 'paid' | 'overdue' | 'waived' | 'cancelled';

export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export type PaymentMethod = 'UPI' | 'Bank Transfer' | 'Card' | 'Manual';

export type ReminderChannel = 'WhatsApp' | 'Email' | 'In-app';

export type ReminderStatus = 'scheduled' | 'sent' | 'acknowledged' | 'failed';

export interface Group {
  id: string;
  name: string;
  description: string;
  currency: 'INR';
  adminMemberId: string;
  createdAt: string;
}

export interface Member {
  id: string;
  groupId: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  upiHandle?: string;
  status: 'active' | 'invited' | 'inactive';
  joinedAt: string;
}

export interface MemberAllocation {
  memberId: string;
  amount: number;
}

export interface Subscription {
  id: string;
  groupId: string;
  name: string;
  provider: string;
  planName: string;
  monthlyCost: number;
  billingDay: number; // day of month
  nextBillingDate: string;
  status: SubscriptionStatus;
  splitMode: 'equal' | 'custom';
  allocations: MemberAllocation[];
  notes?: string;
}

export interface BillingCycle {
  id: string;
  groupId: string;
  subscriptionId: string;
  label: string; // e.g., "December 2026"
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  totalExpected: number;
  status: 'open' | 'closed' | 'draft';
}

export interface BillingItem {
  id: string;
  cycleId: string;
  groupId: string;
  subscriptionId: string;
  memberId: string;
  amount: number;
  dueDate: string;
  status: BillingStatus;
  paidAt?: string;
  notes?: string;
}

export interface Payment {
  id: string;
  groupId: string;
  billingItemId: string;
  subscriptionId: string;
  memberId: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  paidAt: string;
  status: 'completed' | 'refunded' | 'failed';
  isSimulated?: boolean;
}

export interface ReminderRule {
  id: string;
  groupId: string;
  name: string;
  triggerOffsetDays: number; // e.g. -3 before due, 0 on due, +2 after due
  channel: ReminderChannel;
  enabled: boolean;
  tone: 'friendly' | 'neutral' | 'firm';
}

export interface ReminderLog {
  id: string;
  groupId: string;
  memberId: string;
  billingItemId: string;
  channel: ReminderChannel;
  sentAt: string;
  status: ReminderStatus;
  messagePreview: string;
}

export interface ActivityEvent {
  id: string;
  groupId: string;
  actorName: string;
  action: string;
  target: string;
  timestamp: string;
  category: 'billing' | 'payment' | 'member' | 'reminder' | 'subscription' | 'settings';
}

export interface MemberNotification {
  id: string;
  memberId: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  type: 'due' | 'payment' | 'info' | 'waived';
}

export interface GroupSettings {
  groupId: string;
  defaultDueDayOffset: number;
  gracePeriodDays: number;
  autoGenerateCycles: boolean;
  allowPartialWaivers: boolean;
  defaultPaymentMethod: PaymentMethod;
  upiCollectId: string;
}

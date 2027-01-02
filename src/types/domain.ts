export type UserRole = 'super_admin' | 'admin' | 'member';
export type ThemePreference = 'light' | 'dark' | 'system';
export type GroupRole = 'admin' | 'member';
export type MemberStatus = 'active' | 'invited' | 'inactive';
export type SplitMethod = 'equal' | 'custom' | 'exact' | 'percentage' | 'shares' | 'item';
export type SettlementStatus = 'pending' | 'partial' | 'completed';
export type PaymentMethod = 'upi' | 'cash' | 'bank_transfer';
export type ExpenseCategory =
  | 'food'
  | 'transport'
  | 'entertainment'
  | 'shopping'
  | 'bills'
  | 'travel'
  | 'health'
  | 'other';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: UserRole;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  currency: 'INR';
  ownerId: string; // Super Admin user ID
  createdAt: string;
  updatedAt: string;
}

export interface GroupMember {
  id: string;
  groupId: string;
  userId: string;
  name: string;
  email: string;
  avatar?: string;
  role: GroupRole;
  status: MemberStatus;
  upiHandle?: string;
  joinedAt: string;
}

export interface ExpenseShare {
  memberId: string;
  amount: number;
  paid: boolean;
  paidAt?: string;
}

export interface ExpensePayer {
  memberId: string;
  amount: number | string;
  amountPaise?: number;
  member?: { id: string; name: string };
}

export interface ExpenseItemAssignment {
  id?: string;
  memberId: string;
  sharePaise?: number;
  share?: number;
  member?: { id: string; name: string; email?: string };
}

export interface ExpenseItem {
  id?: string;
  name: string;
  quantity: number;
  unitPricePaise?: number;
  totalPaise?: number;
  unitPrice?: number;
  total?: number;
  sortOrder?: number;
  assignments: ExpenseItemAssignment[];
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string; // ISO date string
  paidBy: string; // memberId
  participants: string[]; // memberIds
  splitMethod: SplitMethod;
  shares: ExpenseShare[];
  payers?: ExpensePayer[];
  description?: string;
  createdBy: string; // userId
  createdAt: string;
  updatedAt: string;
  subtotalPaise?: number | null;
  taxPaise?: number | null;
  discountPaise?: number | null;
  tipPaise?: number | null;
  additionalChargePaise?: number | null;
  items?: ExpenseItem[];
}

export type NettedPaymentStatus = 'UNPAID' | 'PARTIAL' | 'AWAITING_CONFIRMATION' | 'PAID';

export interface NettedBreakdownItem {
  settlementId: string;
  expenseId: string | null;
  expenseTitle: string;
  direction: 'FORWARD' | 'OFFSET';
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  expenseAmount?: number;
  originalAmount: number;
  confirmedAmount?: number;
  remainingAmount: number;
  pendingAmount: number;
  paymentStatus?: NettedPaymentStatus | string;
  date: string;
}

export interface Settlement {
  id: string;
  isNetted?: boolean;
  groupId: string;
  groupName?: string;
  fromMemberId: string;
  toMemberId: string;
  fromMemberName?: string;
  toMemberName?: string;
  amount: number;
  expenseId?: string;
  expenseTitle?: string;
  status: SettlementStatus;
  notes?: string;
  createdAt: string;
  completedAt?: string;
  remainingAmount?: number;
  payableRemainingAmount?: number;
  pendingAmountPaise?: number;
  grossForwardAmount?: number;
  grossOffsetAmount?: number;
  primarySettlementId?: string;
  settlementIds?: string[];
  canDelete?: boolean;
  totalPaid?: number;
  pendingAmount?: number;
  group?: { id: string; name: string };
  expense?: { id: string; title: string; amount?: number } | null;
  fromMember?: SettlementMember;
  toMember?: SettlementMember;
  payments?: SettlementPayment[];
  awaitingPayments?: SettlementPayment[];
  breakdown?: NettedBreakdownItem[];
}

export interface SettlementMember {
  id: string;
  userId: string;
  name: string;
  email?: string;
  upiHandle?: string | null;
}

export interface SettlementPayment {
  id: string;
  settlementId?: string;
  amount: number;
  method: PaymentMethod | string;
  status: 'reported' | 'awaiting_confirmation' | 'confirmed' | 'rejected' | string;
  reference?: string | null;
  notes?: string | null;
  screenshotUrl?: string | null;
  paidAt: string;
  member?: { id: string; name: string };
}

export interface ActivityEvent {
  id: string;
  groupId: string;
  actorName: string;
  actorId: string;
  action: string;
  target: string;
  timestamp: string;
  category: 'expense' | 'settlement' | 'member' | 'group' | 'settings';
}

export type NotificationType = 'expense' | 'settlement' | 'info' | 'reminder';

export interface MemberNotification {
  id: string;
  memberId?: string;
  userId?: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  type: NotificationType;
  eventType?: string | null;
  actionUrl?: string | null;
  groupId?: string | null;
  relatedId?: string | null;
}

export interface GroupSummary {
  group: Group;
  memberCount: number;
  totalExpenses: number;
  myBalance: number; // positive = owed to me, negative = I owe
  recentExpenses: Expense[];
  membersPreview?: Array<{ id?: string; name: string; avatarUrl?: string | null }>;
}

export interface MemberDashboardData {
  totalOwed: number; // total others owe me
  totalOwe: number; // total I owe others
  groups: GroupSummary[];
  recentExpenses: Expense[];
  pendingSettlements: Settlement[];
}
export type TripStatus = 'upcoming' | 'active' | 'completed' | 'archived';

export interface TripSummary {
  id: string;
  groupId: string;
  name: string;
  destination: string;
  description?: string | null;
  startDate: string;
  endDate: string;
  coverImageUrl?: string | null;
  budgetPaise: number | null;
  budget?: number | null;
  currency: string;
  status: TripStatus;
  storedStatus?: string;
  creatorId: string;
  creator?: { id: string; name: string; email?: string };
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  totalSpentPaise: number;
  myContributionPaise: number;
  myNetBalancePaise: number;
  myRole?: string;
}

export interface TripItineraryItem {
  id: string;
  tripId: string;
  title: string;
  date: string;
  time?: string | null;
  location?: string | null;
  description?: string | null;
  estimatedCostPaise?: number | null;
  notes?: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export type BackendGroupRole = 'super_admin' | 'group_admin' | 'member' | 'viewer';
export type BackendMembershipStatus = 'active' | 'suspended';

export interface ApiUser {
  id: string;
  email: string;
  display_name: string;
  phone?: string | null;
  upi_id?: string | null;
  upi_qr_code_data_url?: string | null;
  in_app_reminders_enabled?: boolean;
  payment_updates_enabled?: boolean;
  verified_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface UpdateProfileBody {
  display_name?: string;
  phone?: string | null;
  upi_id?: string | null;
  upi_qr_code_data_url?: string | null;
  in_app_reminders_enabled?: boolean;
  payment_updates_enabled?: boolean;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: ApiUser;
}

export interface ApiGroup {
  id: string;
  name: string;
  currency: string;
  description: string | null;
  allow_member_expenses: boolean;
  created_by: string;
  my_role: BackendGroupRole;
  created_at: string;
  updated_at: string;
}

export interface ApiGroupMember {
  membership_id: string;
  user_id: string;
  email: string;
  display_name: string;
  role: BackendGroupRole;
  status: BackendMembershipStatus;
  joined_at: string;
}

export interface ApiInvitation {
  id: string;
  group_id: string;
  email: string;
  intended_role: BackendGroupRole;
  expires_at: string;
  accepted_at: string | null;
  invite_token: string;
}

export interface ApiInvitationSummary {
  id: string;
  group_id: string;
  email: string;
  intended_role: BackendGroupRole;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface AcceptInvitationResponse {
  group_id: string;
  group_name: string;
  role: BackendGroupRole;
  message: string;
}

export type BackendExpenseType = 'recurring' | 'one_time';
export type BackendExpenseCategory =
  | 'streaming'
  | 'utilities'
  | 'rent'
  | 'food_groceries'
  | 'travel'
  | 'other';
export type BackendBillingFrequency = 'monthly' | 'annual' | 'custom' | 'one_time';
export type BackendSubscriptionStatus = 'active' | 'paused' | 'archived';

export interface ApiSubscriptionAssignment {
  id: string;
  subscription_id: string;
  member_user_id: string;
  member_display_name: string;
  member_email: string;
  contribution_amount: string;
  assigned_at: string;
  updated_at: string;
}

export interface ApiSubscription {
  id: string;
  group_id: string;
  name: string;
  provider: string;
  description: string | null;
  price_amount: string;
  currency: string;
  expense_type: BackendExpenseType;
  category: BackendExpenseCategory;
  paid_by_user_id: string | null;
  paid_by_name?: string | null;
  billing_frequency: BackendBillingFrequency;
  custom_interval_days: number | null;
  billing_day: number | null;
  next_renewal_date: string;
  status: BackendSubscriptionStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
  assignments: ApiSubscriptionAssignment[];
}

export interface SubscriptionCreateBody {
  name: string;
  provider: string;
  description?: string | null;
  price_amount: string;
  currency?: string;
  expense_type?: BackendExpenseType;
  category?: BackendExpenseCategory;
  paid_by_user_id?: string | null;
  billing_frequency: BackendBillingFrequency;
  custom_interval_days?: number | null;
  billing_day?: number | null;
  next_renewal_date: string;
  assignments?: Array<{ member_user_id: string; contribution_amount: string }>;
}

export interface SubscriptionUpdateBody {
  name?: string;
  provider?: string;
  description?: string | null;
  price_amount?: string;
  currency?: string;
  expense_type?: BackendExpenseType;
  category?: BackendExpenseCategory;
  paid_by_user_id?: string | null;
  billing_frequency?: BackendBillingFrequency;
  custom_interval_days?: number | null;
  billing_day?: number | null;
  next_renewal_date?: string;
  status?: 'active' | 'paused';
}

export type BackendObligationStatus = 'pending' | 'paid' | 'overdue' | 'waived' | 'cancelled';

export interface ApiBillingObligation {
  id: string;
  group_id: string;
  subscription_id: string;
  billing_cycle_id: string;
  member_user_id: string;
  member_display_name: string;
  member_email: string;
  subscription_name_snapshot: string;
  provider_snapshot: string;
  billing_period_start: string;
  billing_period_end: string;
  amount: string;
  currency: string;
  due_date: string;
  status: BackendObligationStatus;
  status_reason: string | null;
  created_at: string;
  updated_at: string;
  settled_at: string | null;
}

export interface ApiBillingCycleGenerateResponse {
  cycle_id: string;
  group_id: string;
  subscription_id: string;
  period_start: string;
  period_end: string;
  generated_at: string;
  idempotent_replay: boolean;
  obligations_count: number;
  obligations: ApiBillingObligation[];
}

export interface ApiBillingSummary {
  group_id: string;
  currency: string;
  expected: string;
  collected: string;
  pending: string;
  overdue: string;
  waived: string;
  cancelled: string;
  completion_rate: number;
}

export type BackendPaymentSubmissionStatus =
  | 'pending_verification'
  | 'approved'
  | 'rejected';

export interface ApiUpiSettings {
  group_id: string;
  payee_name: string;
  upi_id: string;
  qr_code_data_url?: string | null;
  updated_at: string;
}

export interface ApiUpiInstructions {
  obligation_id: string;
  group_id: string;
  subscription_name: string;
  payee_name: string;
  upi_id: string;
  qr_code_data_url?: string | null;
  amount: string;
  currency: string;
  obligation_reference: string;
  upi_deep_link: string;
}

export interface ApiPaymentSubmission {
  id: string;
  group_id: string;
  obligation_id: string;
  subscription_name_snapshot: string;
  member_user_id: string;
  member_display_name: string;
  member_email: string;
  amount: string;
  currency: string;
  upi_reference: string | null;
  payment_note: string | null;
  payee_name_snapshot: string;
  upi_id_snapshot: string;
  status: BackendPaymentSubmissionStatus;
  rejection_reason: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  receipt_number: string | null;
  submitted_at: string;
  updated_at: string;
}

export interface ApiReminderSettings {
  group_id: string;
  enabled: boolean;
  before_due_days: number[];
  on_due_date: boolean;
  overdue_interval_days: number;
  updated_at: string | null;
}

export interface ApiEligibleObligation {
  obligation_id: string;
  member_user_id: string;
  member_display_name: string;
  member_email: string;
  subscription_name_snapshot: string;
  amount: string;
  currency: string;
  due_date: string;
  status: BackendObligationStatus;
  eligible: boolean;
  suppression_reason: string | null;
}

export interface ApiReminderDelivery {
  id: string;
  group_id: string;
  obligation_id: string;
  subscription_name_snapshot: string;
  recipient_user_id: string;
  recipient_display_name: string;
  channel: string;
  trigger_type: 'scheduled' | 'manual';
  schedule_date_ist: string;
  status: 'sent' | 'suppressed' | 'failed';
  initiated_by_name: string | null;
  sent_at: string;
}

export interface ApiNotification {
  id: string;
  group_id: string;
  obligation_id: string | null;
  category: string;
  title: string;
  body: string;
  channel: string;
  read_at: string | null;
  created_at: string;
}

export interface ApiMyNotificationsResponse {
  unread_count: number;
  notifications: ApiNotification[];
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const rawApiBase = import.meta.env.VITE_API_BASE_URL as string | undefined;
const API_BASE_URL =
  rawApiBase !== undefined
    ? rawApiBase.replace(/\/+$/, '')
    : import.meta.env.DEV
      ? 'http://localhost:8000'
      : '';

// Keep short-lived access token in memory only (never localStorage/sessionStorage).
// Refresh token is managed via an HttpOnly SameSite=Lax cookie set by the backend.
let inMemoryAccessToken: string | null = null;

export const tokenStorage = {
  getAccess: () => inMemoryAccessToken,
  setAccess: (access: string | null) => {
    inMemoryAccessToken = access;
  },
  clear: () => {
    inMemoryAccessToken = null;
  },
};

let refreshPromise: Promise<AuthTokenResponse | null> | null = null;

export async function refreshSessionViaCookie(): Promise<AuthTokenResponse | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (!res.ok) {
        tokenStorage.clear();
        return null;
      }
      const data = (await res.json()) as AuthTokenResponse;
      tokenStorage.setAccess(data.access_token);
      return data;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; retry?: boolean } = {}
): Promise<T> {
  const { auth = true, retry = true, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  reqHeaders.set('X-Requested-With', 'XMLHttpRequest');
  if (!reqHeaders.has('Content-Type') && rest.body) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (auth) {
    const token = tokenStorage.getAccess();
    if (token) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: reqHeaders,
  });

  if (res.status === 401 && auth && retry) {
    const refreshed = await refreshSessionViaCookie();
    if (refreshed) {
      return request<T>(path, { ...options, retry: false });
    }
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string | Array<{ msg?: string }> };
      if (typeof errBody.detail === 'string') {
        detail = errBody.detail;
      } else if (Array.isArray(errBody.detail) && errBody.detail[0]?.msg) {
        detail = errBody.detail[0].msg;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(detail, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export const apiClient = {
  register: (body: { email: string; password: string; display_name: string }) =>
    request<AuthTokenResponse>('/auth/register', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    request<AuthTokenResponse>('/auth/login', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(body),
    }),

  logout: () =>
    request<{ message: string }>('/auth/logout', {
      method: 'POST',
      auth: false,
    }),

  me: () => request<ApiUser>('/auth/me'),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ email }),
    }),

  resetPassword: (body: { token: string; new_password: string }) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      auth: false,
      body: JSON.stringify(body),
    }),

  verifyEmail: (token: string) =>
    request<{ message: string }>('/auth/verify-email', {
      method: 'POST',
      auth: false,
      body: JSON.stringify({ token }),
    }),

  listGroups: () => request<ApiGroup[]>('/groups'),

  createGroup: (
    input: string | { name: string; currency?: string; description?: string | null }
  ) =>
    request<ApiGroup>('/groups', {
      method: 'POST',
      body: JSON.stringify(typeof input === 'string' ? { name: input } : input),
    }),

  updateGroup: (
    groupId: string,
    body: {
      name?: string;
      currency?: string;
      description?: string | null;
      allow_member_expenses?: boolean;
    }
  ) =>
    request<ApiGroup>(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  leaveGroup: (groupId: string) =>
    request<void>(`/groups/${groupId}/leave`, { method: 'POST' }),

  deleteGroup: (groupId: string) =>
    request<void>(`/groups/${groupId}`, { method: 'DELETE' }),

  changePassword: (body: { current_password: string; new_password: string }) =>
    request<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getGroup: (groupId: string) => request<ApiGroup>(`/groups/${groupId}`),

  listGroupMembers: (groupId: string) =>
    request<ApiGroupMember[]>(`/groups/${groupId}/members`),

  addGroupMember: (
    groupId: string,
    body: { email: string; role: BackendGroupRole }
  ) =>
    request<ApiGroupMember>(`/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateProfile: (body: UpdateProfileBody) =>
    request<ApiUser>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  updateGroupMember: (
    groupId: string,
    membershipId: string,
    body: { role?: BackendGroupRole; status?: BackendMembershipStatus }
  ) =>
    request<ApiGroupMember>(`/groups/${groupId}/members/${membershipId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  removeGroupMember: (groupId: string, membershipId: string) =>
    request<void>(`/groups/${groupId}/members/${membershipId}`, {
      method: 'DELETE',
    }),

  listPendingInvitations: (groupId: string) =>
    request<ApiInvitationSummary[]>(`/groups/${groupId}/invitations`),

  revokeInvitation: (groupId: string, invitationId: string) =>
    request<void>(`/groups/${groupId}/invitations/${invitationId}`, {
      method: 'DELETE',
    }),

  resendInvitation: (groupId: string, invitationId: string) =>
    request<ApiInvitation>(`/groups/${groupId}/invitations/${invitationId}/resend`, {
      method: 'POST',
    }),

  createInvitation: (
    groupId: string,
    body: { email: string; intended_role: BackendGroupRole }
  ) =>
    request<ApiInvitation>(`/groups/${groupId}/invitations`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  acceptInvitation: (token: string) =>
    request<AcceptInvitationResponse>('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  listSubscriptions: (groupId: string, includeArchived = false) =>
    request<ApiSubscription[]>(
      `/groups/${groupId}/subscriptions?include_archived=${includeArchived}`
    ),

  listMySubscriptions: (groupId: string) =>
    request<ApiSubscription[]>(`/groups/${groupId}/my-subscriptions`),

  createSubscription: (groupId: string, body: SubscriptionCreateBody) =>
    request<ApiSubscription>(`/groups/${groupId}/subscriptions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateSubscription: (
    groupId: string,
    subscriptionId: string,
    body: SubscriptionUpdateBody
  ) =>
    request<ApiSubscription>(`/groups/${groupId}/subscriptions/${subscriptionId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  archiveSubscription: (groupId: string, subscriptionId: string) =>
    request<ApiSubscription>(`/groups/${groupId}/subscriptions/${subscriptionId}/archive`, {
      method: 'POST',
    }),

  restoreSubscription: (groupId: string, subscriptionId: string) =>
    request<ApiSubscription>(`/groups/${groupId}/subscriptions/${subscriptionId}/restore`, {
      method: 'POST',
    }),

  deleteSubscription: (groupId: string, subscriptionId: string) =>
    request<void>(`/groups/${groupId}/subscriptions/${subscriptionId}`, {
      method: 'DELETE',
    }),

  addAssignment: (
    groupId: string,
    subscriptionId: string,
    body: { member_user_id: string; contribution_amount: string }
  ) =>
    request<ApiSubscriptionAssignment>(
      `/groups/${groupId}/subscriptions/${subscriptionId}/assignments`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  updateAssignment: (
    groupId: string,
    subscriptionId: string,
    assignmentId: string,
    body: { contribution_amount: string }
  ) =>
    request<ApiSubscriptionAssignment>(
      `/groups/${groupId}/subscriptions/${subscriptionId}/assignments/${assignmentId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  deleteAssignment: (groupId: string, subscriptionId: string, assignmentId: string) =>
    request<void>(`/groups/${groupId}/subscriptions/${subscriptionId}/assignments/${assignmentId}`, {
      method: 'DELETE',
    }),

  generateBillingCycle: (groupId: string, subscriptionId: string) =>
    request<ApiBillingCycleGenerateResponse>(
      `/groups/${groupId}/subscriptions/${subscriptionId}/billing-cycles/generate`,
      { method: 'POST' }
    ),

  listBillingObligations: (
    groupId: string,
    filters: { status?: BackendObligationStatus; subscription_id?: string } = {}
  ) => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.subscription_id) params.set('subscription_id', filters.subscription_id);
    const qs = params.toString();
    return request<ApiBillingObligation[]>(
      `/groups/${groupId}/billing-obligations${qs ? `?${qs}` : ''}`
    );
  },

  listMyBillingObligations: (groupId: string) =>
    request<ApiBillingObligation[]>(`/groups/${groupId}/my-billing-obligations`),

  getBillingSummary: (groupId: string) =>
    request<ApiBillingSummary>(`/groups/${groupId}/billing-summary`),

  waiveBillingObligation: (groupId: string, obligationId: string, reason: string) =>
    request<ApiBillingObligation>(
      `/groups/${groupId}/billing-obligations/${obligationId}/waive`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  cancelBillingObligation: (groupId: string, obligationId: string, reason: string) =>
    request<ApiBillingObligation>(
      `/groups/${groupId}/billing-obligations/${obligationId}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  getUpiSettings: (groupId: string) =>
    request<ApiUpiSettings | null>(`/groups/${groupId}/upi-settings`),

  updateUpiSettings: (
    groupId: string,
    body: { payee_name: string; upi_id: string; qr_code_data_url?: string | null }
  ) =>
    request<ApiUpiSettings>(`/groups/${groupId}/upi-settings`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  getUpiInstructions: (groupId: string, obligationId: string) =>
    request<ApiUpiInstructions>(
      `/groups/${groupId}/billing-obligations/${obligationId}/upi-instructions`
    ),

  submitManualUpiPayment: (
    groupId: string,
    obligationId: string,
    body: { upi_reference?: string | null; payment_note?: string | null }
  ) =>
    request<ApiPaymentSubmission>(
      `/groups/${groupId}/billing-obligations/${obligationId}/submissions`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  listPaymentSubmissions: (
    groupId: string,
    status?: BackendPaymentSubmissionStatus
  ) => {
    const qs = status ? `?status=${status}` : '';
    return request<ApiPaymentSubmission[]>(`/groups/${groupId}/payment-submissions${qs}`);
  },

  listMyPaymentSubmissions: (groupId: string) =>
    request<ApiPaymentSubmission[]>(`/groups/${groupId}/my-payment-submissions`),

  approvePaymentSubmission: (groupId: string, submissionId: string) =>
    request<ApiPaymentSubmission>(
      `/groups/${groupId}/payment-submissions/${submissionId}/approve`,
      { method: 'POST' }
    ),

  rejectPaymentSubmission: (groupId: string, submissionId: string, reason: string) =>
    request<ApiPaymentSubmission>(
      `/groups/${groupId}/payment-submissions/${submissionId}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  getReminderSettings: (groupId: string) =>
    request<ApiReminderSettings>(`/groups/${groupId}/reminder-settings`),

  updateReminderSettings: (
    groupId: string,
    body: {
      enabled: boolean;
      before_due_days: number[];
      on_due_date: boolean;
      overdue_interval_days: number;
    }
  ) =>
    request<ApiReminderSettings>(`/groups/${groupId}/reminder-settings`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  listReminderEligibleObligations: (groupId: string) =>
    request<ApiEligibleObligation[]>(`/groups/${groupId}/reminder-eligible-obligations`),

  listReminderHistory: (groupId: string) =>
    request<ApiReminderDelivery[]>(`/groups/${groupId}/reminder-history`),

  sendManualReminders: (groupId: string, obligationIds: string[], idempotencyKey: string) =>
    request<{
      sent_count: number;
      skipped_count: number;
      idempotent_replay: boolean;
      deliveries: ApiReminderDelivery[];
    }>(`/groups/${groupId}/reminders/send`, {
      method: 'POST',
      body: JSON.stringify({
        obligation_ids: obligationIds,
        idempotency_key: idempotencyKey,
      }),
    }),

  listMyNotifications: (groupId: string) =>
    request<ApiMyNotificationsResponse>(`/groups/${groupId}/my-notifications`),

  markNotificationRead: (groupId: string, notificationId: string) =>
    request<ApiNotification>(
      `/groups/${groupId}/my-notifications/${notificationId}/read`,
      { method: 'POST' }
    ),

  markAllNotificationsRead: (groupId: string) =>
    request<{ marked_read: number }>(`/groups/${groupId}/my-notifications/read-all`, {
      method: 'POST',
    }),

  // Phase 8: Overview analytics, audit history, and reports/exports
  getAdminOverview: (groupId: string) =>
    request<ApiAdminOverview>(`/groups/${groupId}/overview`),

  listAuditLogs: (
    groupId: string,
    params?: {
      actor_id?: string;
      category?: ApiAuditCategory;
      target_type?: string;
      date_from?: string;
      date_to?: string;
      page?: number;
      page_size?: number;
    }
  ) => {
    const sp = new URLSearchParams();
    if (params?.actor_id) sp.set('actor_id', params.actor_id);
    if (params?.category) sp.set('category', params.category);
    if (params?.target_type) sp.set('target_type', params.target_type);
    if (params?.date_from) sp.set('date_from', params.date_from);
    if (params?.date_to) sp.set('date_to', params.date_to);
    if (params?.page) sp.set('page', String(params.page));
    if (params?.page_size) sp.set('page_size', String(params.page_size));
    const q = sp.toString();
    return request<ApiPaginatedAuditLogs>(`/groups/${groupId}/audit-logs${q ? `?${q}` : ''}`);
  },

  getReport: (
    groupId: string,
    reportType: ApiReportType,
    params?: { status?: string; date_from?: string; date_to?: string }
  ) => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.date_from) sp.set('date_from', params.date_from);
    if (params?.date_to) sp.set('date_to', params.date_to);
    const q = sp.toString();
    return request<ApiReportResponse>(`/groups/${groupId}/reports/${reportType}${q ? `?${q}` : ''}`);
  },

  exportReportCsv: async (
    groupId: string,
    reportType: ApiReportType,
    params?: { status?: string; date_from?: string; date_to?: string }
  ): Promise<{ blob: Blob; filename: string }> => {
    const sp = new URLSearchParams();
    if (params?.status) sp.set('status', params.status);
    if (params?.date_from) sp.set('date_from', params.date_from);
    if (params?.date_to) sp.set('date_to', params.date_to);
    const q = sp.toString();
    const url = `${API_BASE_URL}/groups/${groupId}/reports/${reportType}/export.csv${q ? `?${q}` : ''}`;

    const doFetch = async () => {
      const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
      const token = tokenStorage.getAccess();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return fetch(url, { method: 'GET', headers, credentials: 'include' });
    };

    let res = await doFetch();
    if (res.status === 401) {
      const refreshed = await refreshSessionViaCookie();
      if (refreshed) {
        res = await doFetch();
      }
    }
    if (!res.ok) {
      let message = `Export failed (${res.status})`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body.detail) message = body.detail;
      } catch {
        // ignore JSON parse failure
      }
      throw new ApiError(message, res.status);
    }

    const disposition = res.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match?.[1] ?? `subtrack-${reportType}.csv`;
    const blob = await res.blob();
    return { blob, filename };
  },
  getNetBalances: (groupId: string) =>
    request<ApiNetBalancesResponse>(`/groups/${groupId}/net-balances`),

  recordDirectPayment: (
    groupId: string,
    body: { obligation_id: string; payment_method: string; reference_note?: string | null }
  ) =>
    request<ApiPaymentSubmission>(`/groups/${groupId}/payments/record-direct`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export interface ApiNetBalanceTransfer {
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  to_name: string;
  amount: string;
}

export interface ApiNetBalancesResponse {
  group_id: string;
  currency: string;
  transfers: ApiNetBalanceTransfer[];
}

export type ApiAuditCategory =
  | 'auth'
  | 'group'
  | 'invitation'
  | 'subscription'
  | 'billing'
  | 'payment'
  | 'reminder'
  | 'export';

export type ApiReportType = 'obligations' | 'payments' | 'subscriptions' | 'member-balances';

export interface ApiUpcomingDueDateItem {
  due_date: string;
  obligation_count: number;
  total_amount: string;
}

export interface ApiMonthlyCollectionPoint {
  month_label: string;
  expected: string;
  collected: string;
  pending: string;
}

export interface ApiAuditLogEntry {
  id: string;
  group_id: string | null;
  actor_id: string | null;
  actor_name: string;
  action: string;
  category: string;
  target_type: string;
  target_id: string | null;
  safe_metadata: Record<string, unknown>;
  created_at: string;
}

export interface ApiPaginatedAuditLogs {
  items: ApiAuditLogEntry[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ApiAdminOverview {
  group_id: string;
  group_name: string;
  summary: ApiBillingSummary;
  pending_obligations: ApiBillingObligation[];
  upcoming_due_dates: ApiUpcomingDueDateItem[];
  recent_approved_payments: ApiPaymentSubmission[];
  recent_activity: ApiAuditLogEntry[];
  monthly_breakdown: ApiMonthlyCollectionPoint[];
}

export interface ApiReportResponse {
  report_type: ApiReportType;
  total: number;
  rows: Array<Record<string, string | number | null>>;
}

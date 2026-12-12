const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.register': 'Account registered',
  'auth.password.change': 'Password updated',
  'auth.profile.update': 'Profile updated',
  'group.create': 'Group created',
  'group.update': 'Group updated',
  'group.member.update': 'Member role updated',
  'group.member.remove': 'Member removed',
  'group.member.leave': 'Member left group',
  'invitation.create': 'Invitation created',
  'invitation.resend': 'Invitation resent',
  'invitation.accept': 'Invitation accepted',
  'invitation.revoke': 'Invitation revoked',
  'subscription.create': 'Plan / expense created',
  'subscription.update': 'Plan / expense updated',
  'subscription.archive': 'Plan archived',
  'subscription.restore': 'Plan restored',
  'subscription.delete': 'Plan deleted',
  'subscription.assignment.create': 'Member assigned',
  'subscription.assignment.update': 'Share updated',
  'subscription.assignment.delete': 'Member unassigned',
  'billing.cycle.generate': 'Billing cycle generated',
  'billing.obligation.waive': 'Obligation waived',
  'billing.obligation.cancel': 'Obligation cancelled',
  'billing.obligation.overdue': 'Marked overdue',
  'payment.submission.create': 'UPI payment submitted',
  'payment.submission.approve': 'Payment approved',
  'payment.submission.reject': 'Payment rejected',
  'payment.direct.record': 'Direct payment recorded',
  'group.upi_settings.update': 'UPI settings updated',
  'group.reminder_settings.update': 'Reminder schedule updated',
  'reminder.manual.send': 'Manual reminder sent',
  'export.csv.download': 'CSV report exported',
  'seed.dev': 'System',
};

const TARGET_LABELS: Record<string, string> = {
  group: 'Group',
  group_membership: 'Group membership',
  group_upi_settings: 'UPI settings',
  group_reminder_settings: 'Reminder settings',
  invitation: 'Invitation',
  subscription: 'Plan / expense',
  subscription_assignment: 'Assignment',
  billing_cycle: 'Billing cycle',
  billing_obligation: 'Billing obligation',
  payment_submission: 'Payment',
  reminder_delivery: 'Reminder',
  manual_reminder_request: 'Reminder batch',
  report_export: 'Report export',
};

const METADATA_KEY_LABELS: Record<string, string> = {
  group_name: 'Group',
  subscription: 'Plan',
  report_type: 'Report',
  intended_role: 'Role',
  role: 'Role',
  status: 'Status',
  removed_user_name: 'Member',
  removed_user_id: 'Member',
  member_name: 'Member',
  expense_type: 'Type',
  payment_method: 'Method',
};

export function formatActionLabel(action: string): string {
  return ACTION_LABELS[action] || action.replace(/\./g, ' ');
}

export function formatActorLabel(action: string, actorName: string): string {
  if (action === 'seed.dev') return 'System';
  return actorName || 'System';
}

export function formatTargetLabel(targetType: string): string {
  return TARGET_LABELS[targetType] || targetType.replace(/_/g, ' ');
}

export function formatHumanMetadataValue(key: string, value: unknown): string {
  const raw = String(value);
  if (raw === 'group_admin') return 'Admin';
  if (raw === 'super_admin') return 'Super Admin';
  if (raw === 'member') return 'Member';
  if (raw === 'viewer') return 'Viewer';
  if (raw === 'one_time') return 'One-time';
  if (raw === 'recurring') return 'Recurring';
  if (key === 'removed_user_id' && /^[0-9a-f-]{36}$/i.test(raw)) {
    return 'Removed member';
  }
  return raw;
}

export function formatSafeMetadataSummary(meta: Record<string, unknown>): string {
  const entries = Object.entries(meta).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .map(
      ([k, v]) =>
        `${METADATA_KEY_LABELS[k] || k.replace(/_/g, ' ')}: ${formatHumanMetadataValue(k, v)}`
    )
    .join(' · ');
}

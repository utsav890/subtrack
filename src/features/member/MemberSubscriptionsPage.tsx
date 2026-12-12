import React, { useCallback, useEffect, useState } from 'react';
import { PlusCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiSubscription,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { SubscriptionIdentity } from '../../components/ui/SubscriptionIdentity';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Button } from '../../components/ui/Button';
import { SubscriptionFormModal } from '../admin/modals/SubscriptionFormModal';
import { formatINR, formatShortDate } from '../../utils/format';

const CATEGORY_LABELS: Record<string, string> = {
  streaming: 'Streaming',
  utilities: 'Utilities',
  rent: 'Rent',
  food_groceries: 'Food & Groceries',
  travel: 'Travel',
  other: 'Other',
};

export const MemberSubscriptionsPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const [subs, setSubs] = useState<ApiSubscription[]>([]);
  const [groupMembers, setGroupMembers] = useState<ApiGroupMember[]>([]);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canAddExpense =
    Boolean(selectedGroup) &&
    selectedGroup?.my_role !== 'viewer' &&
    Boolean(selectedGroup?.allow_member_expenses);

  const loadMySubscriptions = useCallback(async () => {
    if (!selectedGroup) {
      setSubs([]);
      setGroupMembers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, members] = await Promise.all([
        apiClient.listMySubscriptions(selectedGroup.id),
        apiClient.listGroupMembers(selectedGroup.id).catch(() => [] as ApiGroupMember[]),
      ]);
      setSubs(data);
      setGroupMembers(members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load your subscriptions.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup]);

  useEffect(() => {
    loadMySubscriptions();
  }, [loadMySubscriptions]);

  if (loading && subs.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="My Subscriptions" />
        <LoadingSkeleton variant="list" rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="My Subscriptions"
        description={
          selectedGroup
            ? `Your assigned plans and shared expenses in ${selectedGroup.name}.`
            : 'Shared plans and expenses you are assigned to.'
        }
        actions={
          canAddExpense && (
            <Button
              size="sm"
              leftIcon={<PlusCircle className="h-4 w-4" />}
              onClick={() => setAddExpenseOpen(true)}
            >
              + Add Expense
            </Button>
          )
        }
      />

      {error && (
        <StateBanner
          variant="error"
          title="Could not load subscriptions"
          description={error}
          actionLabel="Retry"
          onAction={loadMySubscriptions}
        />
      )}

      {groups.length === 0 ? (
        <EmptyState
          title="No groups yet"
          description="Accept a group invitation to view your shared subscriptions."
        />
      ) : subs.length === 0 ? (
        <EmptyState
          title="No shared subscriptions assigned"
          description="You are not assigned to any active subscriptions in this group yet."
        />
      ) : (
        <div className="space-y-4">
          {subs.map((sub) => {
            const myShare = Number(sub.assignments[0]?.contribution_amount ?? 0);
            const cadence =
              sub.billing_frequency === 'custom'
                ? `every ${sub.custom_interval_days} days`
                : sub.billing_frequency;

            return (
              <ContentSection key={sub.id}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <SubscriptionIdentity
                    name={sub.name}
                    provider={sub.provider}
                    subtitle={sub.description || `${sub.provider} · ${cadence}`}
                  />
                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <StatusBadge status={sub.status} />
                    <div className="text-right">
                      <p className="text-xs text-[#59615B]">Your share</p>
                      <p className="text-base font-semibold text-[#202522] money font-display">
                        {formatINR(myShare)}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-[#E8EBE7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#59615B]">
                  <span>
                    {sub.expense_type === 'one_time' ? 'One-time expense' : 'Recurring plan'}
                    {sub.category ? ` · ${CATEGORY_LABELS[sub.category] || sub.category}` : ''}
                    {sub.paid_by_name ? ` · Paid by ${sub.paid_by_name}` : ''}
                  </span>
                  <span>
                    Total cost: {formatINR(Number(sub.price_amount))} ·{' '}
                    {sub.expense_type === 'one_time' ? 'Expense date' : 'Next renewal'}:{' '}
                    {formatShortDate(sub.next_renewal_date)}
                  </span>
                </div>
              </ContentSection>
            );
          })}
        </div>
      )}

      {selectedGroup && (
        <SubscriptionFormModal
          open={addExpenseOpen}
          onClose={() => setAddExpenseOpen(false)}
          groupId={selectedGroup.id}
          members={groupMembers}
          defaultExpenseType="one_time"
          allowRecurring={false}
          onSaved={loadMySubscriptions}
        />
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { PlusCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiSubscription,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Button } from '../../components/ui/Button';
import { SubscriptionFormModal } from '../admin/modals/SubscriptionFormModal';
import { formatINR, formatShortDate } from '../../utils/format';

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
    <div className="space-y-section">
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
              <span className="text-label-lg font-label">+ Add Expense</span>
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
        <ContentSection noPadding>
          <div className="divide-y divide-outline-variant">
            {subs.map((sub) => {
              const myShare = Number(sub.assignments[0]?.contribution_amount ?? 0);
              const cadence =
                sub.billing_frequency === 'custom'
                  ? `Every ${sub.custom_interval_days} days`
                  : sub.billing_frequency;

              return (
                <Link
                  key={sub.id}
                  to="/member/subscriptions"
                  className="grid grid-cols-12 gap-gutter-md items-center px-gutter-lg py-gutter-md hover:bg-surface-container-low transition-colors duration-state-change"
                >
                  <div className="col-span-4 flex items-center gap-gutter-md min-w-0">
                    <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px] text-on-surface" aria-hidden="true">
                        {sub.category === 'streaming' ? 'play_circle' :
                         sub.category === 'utilities' ? 'bolt' :
                         sub.category === 'rent' ? 'home' :
                         sub.category === 'food_groceries' ? 'restaurant' :
                         sub.category === 'travel' ? 'flight' : 'subscriptions'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-title-md font-title text-on-surface">{sub.name}</p>
                      <p className="text-body-sm font-body text-on-surface-variant">
                        {sub.provider} · {cadence}
                      </p>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <p className="text-body-md font-body text-on-surface tabular-nums money">
                      {formatINR(Number(sub.price_amount))}
                    </p>
                    <p className="text-body-sm font-body text-on-surface-variant">{cadence}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-body-md font-body text-on-surface tabular-nums">
                      {formatShortDate(sub.next_renewal_date)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-title-md font-title text-on-surface tabular-nums money">
                      {formatINR(myShare)}
                    </p>
                  </div>
                  <div className="col-span-2 text-right">
                    <StatusBadge status={sub.status} showIcon={false} />
                  </div>
                </Link>
              );
            })}
          </div>
        </ContentSection>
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
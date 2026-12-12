import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiClient, ApiError, type ApiSubscription } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { SubscriptionIdentity } from '../../components/ui/SubscriptionIdentity';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatINR, formatShortDate } from '../../utils/format';

export const MemberSubscriptionsPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const [subs, setSubs] = useState<ApiSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMySubscriptions = useCallback(async () => {
    if (!selectedGroup) {
      setSubs([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listMySubscriptions(selectedGroup.id);
      setSubs(data);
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
            ? `Your assigned plans and contribution shares in ${selectedGroup.name}.`
            : 'Shared plans you are assigned to.'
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
                  <span>Total plan cost: {formatINR(Number(sub.price_amount))}</span>
                  <span>Next renewal: {formatShortDate(sub.next_renewal_date)}</span>
                </div>
              </ContentSection>
            );
          })}
        </div>
      )}
    </div>
  );
};

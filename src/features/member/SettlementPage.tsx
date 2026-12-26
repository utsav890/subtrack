import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import { CreditCard, CheckCircle, AlertCircle, ArrowRight, Copy, ExternalLink } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

interface Settlement {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  expenseId?: string;
  status: 'pending' | 'partial' | 'completed';
  notes?: string;
  createdAt: string;
  completedAt?: string;
  fromMemberName?: string;
  toMemberName?: string;
  expenseTitle?: string;
  groupName?: string;
}

export const SettlementPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const dashboard = await apiClient.getDashboardData();
        setSettlements(dashboard.pendingSettlements);
        setGroups(dashboard.groups.map((g) => g.group));
        if (dashboard.groups.length > 0 && !selectedGroupId) {
          setSelectedGroupId(dashboard.groups[0].group.id);
        }
      } catch (err) {
        // Error handled by empty state
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const filteredSettlements = selectedGroupId
    ? settlements.filter((s) => s.groupId === selectedGroupId)
    : settlements;

  const pendingSettlements = filteredSettlements.filter((s) => s.status !== 'completed');
  const completedSettlements = filteredSettlements.filter((s) => s.status === 'completed');

  const handleRecordPayment = async (settlement: Settlement) => {
    try {
      await apiClient.confirmPayment(settlement.id);
      showToast({ variant: 'success', title: 'Payment recorded' });
      const dashboard = await apiClient.getDashboardData();
      setSettlements(dashboard.pendingSettlements);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to record payment' });
    }
  };

  const copyUPILink = (upiHandle: string, amount: number, note: string) => {
    const url = `upi://pay?pa=${upiHandle}&am=${amount}&tn=${encodeURIComponent(note)}`;
    navigator.clipboard.writeText(url);
    showToast({ variant: 'success', title: 'UPI link copied' });
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Settlements"
        subtitle="Track and settle up with friends"
      />

      {/* Group Filter */}
      {groups.length > 1 && (
        <Card>
          <CardContent className="p-gutter-md">
            <div className="flex flex-col items-stretch gap-gutter-sm sm:flex-row sm:items-center sm:gap-gutter-md">
              <span className="text-label-md font-label text-on-surface-variant">Filter by group:</span>
              <select
                value={selectedGroupId || 'all'}
                onChange={(e) => setSelectedGroupId(e.target.value === 'all' ? null : e.target.value)}
                className="min-h-11 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Groups</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <Card>
          <CardContent className="p-gutter-lg text-center">
            <p className="text-label-md font-label text-on-surface-variant">You Owe</p>
            <p className="text-2xl font-display text-danger money tabular-nums mt-1">
              {formatCurrency(
                pendingSettlements
                  .filter((s) => s.fromMemberName === user?.name || s.fromMemberId === user?.id)
                  .reduce((sum, s) => sum + s.amount, 0)
              )}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-gutter-lg text-center">
            <p className="text-label-md font-label text-on-surface-variant">You're Owed</p>
            <p className="text-2xl font-display text-success money tabular-nums mt-1">
              {formatCurrency(
                pendingSettlements
                  .filter((s) => s.toMemberName === user?.name || s.toMemberId === user?.id)
                  .reduce((sum, s) => sum + s.amount, 0)
              )}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-gutter-lg text-center">
            <p className="text-label-md font-label text-on-surface-variant">Pending Count</p>
            <p className="text-2xl font-display text-on-surface money tabular-nums mt-1">
              {pendingSettlements.length}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Pending Settlements */}
      {pendingSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <span className="text-title-md font-title text-on-surface">Pending Settlements</span>
              <span className="text-body-sm text-warning font-medium">{pendingSettlements.length} pending</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-gutter-sm">
              {pendingSettlements.map((settlement) => {
                const isOwedToMe = settlement.toMemberName === user?.name;
                const isIOwe = settlement.fromMemberName === user?.name;
                const otherParty = isOwedToMe ? settlement.fromMemberName : settlement.toMemberName;

                return (
                  <div
                    key={settlement.id}
                    className={`p-gutter-md rounded-lg border transition-colors ${
                      isIOwe ? 'bg-warning-container/10 border-warning/30' : 'bg-surface-container-lowest border-outline-variant'
                    }`}
                  >
                    <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between sm:gap-gutter-md">
                      <div className="flex items-center gap-gutter-md min-w-0 flex-1">
                        <div
                          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                            isIOwe ? 'bg-warning-container text-on-warning-container' : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {isIOwe ? (
                            <ArrowRight className="h-5 w-5" />
                          ) : (
                            <CheckCircle className="h-5 w-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-gutter-sm flex-wrap">
                            <p className="text-body-md font-medium text-on-surface truncate">
                              {isIOwe ? 'You owe' : 'You\'re owed by'} {otherParty || 'someone'}
                            </p>
                            <span
                              className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full text-label-sm font-label ${
                                isIOwe ? 'bg-warning-container text-on-warning-container' : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              {formatCurrency(settlement.amount)}
                            </span>
                          </div>
                          <p className="text-body-sm text-on-surface-variant truncate mt-0.5">
                            {settlement.expenseTitle || 'Expense'} • {settlement.groupName || 'Group'}
                            {settlement.notes && ` • ${settlement.notes}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-gutter-sm sm:shrink-0">
                        {isIOwe && (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<CreditCard className="h-4 w-4" />}
                              onClick={() => handleRecordPayment(settlement)}
                            >
                              Mark Paid
                            </Button>
                            {settlement.groupName && (
                              <Button
                                variant="ghost"
                                size="sm"
                                leftIcon={<Copy className="h-4 w-4" />}
                                onClick={() => {
                                  copyUPILink('upi@handle', settlement.amount, settlement.notes || '');
                                }}
                              >
                                Copy UPI
                              </Button>
                            )}
                          </>
                        )}
                        {!isIOwe && (
                          <span className="text-body-sm text-on-surface-variant">
                            Waiting for payment
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Completed Settlements */}
      {completedSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-title-md font-title text-on-surface">Completed Settlements</span>
              <span className="text-body-sm text-success font-medium">{completedSettlements.length} completed</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-gutter-sm">
              {completedSettlements.slice(0, 10).map((settlement) => {
                const isOwedToMe = settlement.toMemberName === user?.name;
                const isIOwe = settlement.fromMemberName === user?.name;
                const otherParty = isOwedToMe ? settlement.fromMemberName : settlement.toMemberName;

                return (
                  <div
                    key={settlement.id}
                    className="flex flex-col items-start gap-gutter-xs p-gutter-sm rounded-lg hover:bg-surface-container-lowest transition-colors sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-gutter-md min-w-0">
                      <div className="w-2 h-2 rounded-full bg-success shrink-0" />
                      <div className="min-w-0">
                        <p className="text-body-md text-on-surface">
                          {isIOwe ? 'You paid' : 'You received from'} {otherParty || 'someone'}
                        </p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {settlement.expenseTitle || 'Expense'} • {formatRelativeDate(settlement.completedAt || settlement.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="text-left sm:ml-gutter-md sm:text-right">
                      <p className="text-body-md font-medium text-on-surface money tabular-nums text-success">
                        {formatCurrency(settlement.amount)}
                      </p>
                      <p className="text-body-sm text-on-surface-variant">Completed</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {pendingSettlements.length === 0 && completedSettlements.length === 0 && (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
              title="All settled up!"
              description="No pending settlements. You're all square with your friends."
            />
          </CardContent>
        </Card>
      )}

      {/* Payment Instructions */}
      {pendingSettlements.length > 0 && (
        <Card variant="outlined">
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">How to Pay</span>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="flex items-center gap-gutter-md p-gutter-md bg-surface-container-lowest rounded-lg">
              <div className="w-10 h-10 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                <ExternalLink className="h-5 w-5 text-on-accent-tint" />
              </div>
              <div>
                <p className="text-label-md font-label text-on-surface">Use UPI Apps</p>
                <p className="text-body-sm text-on-surface-variant">
                  Copy the UPI link and open in GPay, PhonePe, Paytm, or any UPI app to pay instantly.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-md p-gutter-md bg-surface-container-lowest rounded-lg">
              <div className="w-10 h-10 rounded-lg bg-success-container/20 flex items-center justify-center shrink-0">
                <CheckCircle className="h-5 w-5 text-success" />
              </div>
              <div>
                <p className="text-label-md font-label text-on-surface">Mark as Paid</p>
                <p className="text-body-sm text-on-surface-variant">
                  After paying, click "Mark Paid" so the other person knows. They'll get a notification.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-gutter-md p-gutter-md bg-surface-container-lowest rounded-lg">
              <div className="w-10 h-10 rounded-lg bg-warning-container/20 flex items-center justify-center shrink-0">
                <AlertCircle className="h-5 w-5 text-warning" />
              </div>
              <div>
                <p className="text-label-md font-label text-on-surface">Manual Settlement</p>
                <p className="text-body-sm text-on-surface-variant">
                  Cash, bank transfer, or any other method works too. Just mark it paid when done.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QrCode } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiPaymentSubmission,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatINR, formatShortDate } from '../../utils/format';
import { ManualUpiPaymentModal } from './modals/ManualUpiPaymentModal';

export const MemberPaymentsPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const [submissions, setSubmissions] = useState<ApiPaymentSubmission[]>([]);
  const [openObligations, setOpenObligations] = useState<ApiBillingObligation[]>([]);
  const [payingOb, setPayingOb] = useState<ApiBillingObligation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isViewer = selectedGroup?.my_role === 'viewer';

  const loadPayments = useCallback(async () => {
    if (!selectedGroup || isViewer) {
      setSubmissions([]);
      setOpenObligations([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, obs] = await Promise.all([
        apiClient.listMyPaymentSubmissions(selectedGroup.id),
        apiClient.listMyBillingObligations(selectedGroup.id),
      ]);
      setSubmissions(data);
      setOpenObligations(obs.filter((o) => o.status === 'pending' || o.status === 'overdue'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load payment history.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, isViewer]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const totalApproved = useMemo(
    () =>
      submissions
        .filter((s) => s.status === 'approved')
        .reduce((sum, s) => sum + Number(s.amount), 0),
    [submissions]
  );

  if (loading && submissions.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="Payment history" />
        <LoadingSkeleton variant="list" rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Payment history"
        description="Your manual UPI submissions, verification status, and confirmed receipts."
        actions={
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-xs text-[#59615B]">Confirmed paid</p>
              <p className="text-base font-semibold text-[#202522] money font-display">
                {formatINR(totalApproved)}
              </p>
            </div>
            {!isViewer && (
              <Button
                size="sm"
                leftIcon={<QrCode className="h-4 w-4" />}
                disabled={openObligations.length === 0}
                onClick={() => setPayingOb(openObligations[0] || null)}
              >
                Submit UPI payment
              </Button>
            )}
          </div>
        }
      />

      {isViewer && (
        <StateBanner
          variant="info"
          title="Viewer access"
          description="Viewers do not have personal payment submissions or receipts."
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load payments"
          description={error}
          actionLabel="Retry"
          onAction={loadPayments}
        />
      )}

      {!isViewer &&
        (groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            description="Accept a group invitation to view your payments."
          />
        ) : submissions.length === 0 ? (
          <EmptyState
            title="No payments recorded"
            description="Your manual UPI submissions and receipts will appear here."
          />
        ) : (
          <ContentSection noPadding>
            <div className="divide-y divide-[#E8EBE7]">
              {submissions.map((s) => (
                <div
                  key={s.id}
                  className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#202522]">
                      {s.subscription_name_snapshot}
                    </p>
                    <p className="text-xs text-[#59615B] mt-0.5">
                      Submitted {formatShortDate(s.submitted_at)} · To {s.payee_name_snapshot} (
                      {s.upi_id_snapshot})
                      {s.upi_reference ? ` · UTR ${s.upi_reference}` : ''}
                    </p>
                    {s.receipt_number && (
                      <p className="text-xs font-medium text-[#26845B] mt-1">
                        Receipt: {s.receipt_number}
                      </p>
                    )}
                    {s.rejection_reason && (
                      <p className="text-xs text-[#D75C54] mt-1">
                        Rejection reason: {s.rejection_reason}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <StatusBadge status={s.status} />
                    <span className="text-sm font-semibold text-[#202522] money">
                      {formatINR(Number(s.amount))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </ContentSection>
        ))}
      {selectedGroup && (
        <ManualUpiPaymentModal
          open={Boolean(payingOb)}
          onClose={() => setPayingOb(null)}
          groupId={selectedGroup.id}
          obligation={payingOb}
          onSubmitted={loadPayments}
        />
      )}
    </div>
  );
};

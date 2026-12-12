import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, PlusCircle, QrCode, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiPaymentSubmission,
  type ApiUpiSettings,
  type BackendPaymentSubmissionStatus,
} from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { Avatar } from '../../components/ui/Avatar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { formatINR, formatShortDate } from '../../utils/format';

const statusTabs: Array<{ value: 'all' | BackendPaymentSubmissionStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending_verification', label: 'Pending verification' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

export const AdminPaymentsPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedGroup, groups } = useAuth();
  const { showToast } = useToast();

  const [submissions, setSubmissions] = useState<ApiPaymentSubmission[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | BackendPaymentSubmissionStatus>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<ApiPaymentSubmission | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [openObligations, setOpenObligations] = useState<ApiBillingObligation[]>([]);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordObId, setRecordObId] = useState('');
  const [recordMethod, setRecordMethod] = useState('cash');
  const [recordNote, setRecordNote] = useState('');
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const [upiSettings, setUpiSettings] = useState<ApiUpiSettings | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [generatedQrUrl, setGeneratedQrUrl] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadSubmissions = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setSubmissions([]);
      setOpenObligations([]);
      setUpiSettings(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [data, obs, upi] = await Promise.all([
        apiClient.listPaymentSubmissions(
          selectedGroup.id,
          statusFilter === 'all' ? undefined : statusFilter
        ),
        apiClient.listBillingObligations(selectedGroup.id),
        apiClient.getUpiSettings(selectedGroup.id),
      ]);
      setSubmissions(data);
      setOpenObligations(
        obs.filter((o) => o.status === 'pending' || o.status === 'overdue')
      );
      setUpiSettings(upi);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load payment submissions.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage, statusFilter]);

  useEffect(() => {
    if (!upiSettings || upiSettings.qr_code_data_url) {
      setGeneratedQrUrl(null);
      return;
    }
    let ignore = false;
    const link = `upi://pay?pa=${encodeURIComponent(upiSettings.upi_id)}&pn=${encodeURIComponent(
      upiSettings.payee_name
    )}&cu=INR`;
    QRCode.toDataURL(link, {
      width: 220,
      margin: 1,
      color: { dark: '#202522', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!ignore) setGeneratedQrUrl(url);
      })
      .catch(() => {
        if (!ignore) setGeneratedQrUrl(null);
      });
    return () => {
      ignore = true;
    };
  }, [upiSettings]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const filtered = useMemo(() => {
    if (!query.trim()) return submissions;
    const q = query.toLowerCase();
    return submissions.filter(
      (s) =>
        s.member_display_name.toLowerCase().includes(q) ||
        s.subscription_name_snapshot.toLowerCase().includes(q) ||
        (s.upi_reference || '').toLowerCase().includes(q) ||
        (s.receipt_number || '').toLowerCase().includes(q)
    );
  }, [submissions, query]);

  const totalApproved = useMemo(
    () =>
      filtered
        .filter((s) => s.status === 'approved')
        .reduce((sum, s) => sum + Number(s.amount), 0),
    [filtered]
  );

  const handleApprove = async (s: ApiPaymentSubmission) => {
    if (!selectedGroup) return;
    setBusyId(s.id);
    try {
      const updated = await apiClient.approvePaymentSubmission(selectedGroup.id, s.id);
      showToast({
        variant: 'success',
        title: `Approved ${s.member_display_name}'s payment`,
        description: `Receipt ${updated.receipt_number} generated.`,
      });
      await loadSubmissions();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Approval failed',
        description: err instanceof ApiError ? err.message : 'Unable to approve submission.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !rejectTarget) return;
    if (rejectReason.trim().length < 3) {
      setRejectError('Please enter a reason (at least 3 characters).');
      return;
    }
    setRejectError(null);
    setBusyId(rejectTarget.id);
    try {
      await apiClient.rejectPaymentSubmission(
        selectedGroup.id,
        rejectTarget.id,
        rejectReason.trim()
      );
      showToast({
        variant: 'info',
        title: `Rejected ${rejectTarget.member_display_name}'s submission`,
      });
      setRejectTarget(null);
      setRejectReason('');
      await loadSubmissions();
    } catch (err) {
      setRejectError(err instanceof ApiError ? err.message : 'Unable to reject submission.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    const obId = recordObId || openObligations[0]?.id;
    if (!obId) {
      setRecordError('No open obligation selected.');
      return;
    }
    setRecordError(null);
    setRecording(true);
    try {
      const rec = await apiClient.recordDirectPayment(selectedGroup.id, {
        obligation_id: obId,
        payment_method: recordMethod,
        reference_note: recordNote.trim() || null,
      });
      showToast({
        variant: 'success',
        title: `Recorded ${formatINR(Number(rec.amount))} payment`,
        description: `Receipt ${rec.receipt_number || ''}`,
      });
      setRecordOpen(false);
      setRecordNote('');
      await loadSubmissions();
    } catch (err) {
      setRecordError(err instanceof ApiError ? err.message : 'Unable to record payment.');
    } finally {
      setRecording(false);
    }
  };

  if (loading && submissions.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="Payments" />
        <LoadingSkeleton variant="list" rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Payments"
        description={
          selectedGroup
            ? `Manual UPI review queue and verified receipts for ${selectedGroup.name}.`
            : 'Review and verify member UPI transfers.'
        }
        actions={
          canManage && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right mr-1">
                <p className="text-xs text-[#59615B]">Confirmed shown</p>
                <p className="text-base font-semibold text-[#202522] money font-display">
                  {formatINR(totalApproved)}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<QrCode className="h-4 w-4" />}
                onClick={() => setQrModalOpen(true)}
              >
                Payment QR
              </Button>
              <Button
                size="sm"
                leftIcon={<PlusCircle className="h-4 w-4" />}
                disabled={openObligations.length === 0}
                onClick={() => {
                  setRecordError(null);
                  setRecordObId(openObligations[0]?.id || '');
                  setRecordOpen(true);
                }}
              >
                + Record payment
              </Button>
            </div>
          )
        }
      />

      {!canManage && selectedGroup && (
        <StateBanner
          variant="error"
          title="Administrator access required"
          description={`Your role (${selectedGroup.my_role}) cannot review or verify group payment submissions.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load payments"
          description={error}
          actionLabel="Retry"
          onAction={loadSubmissions}
        />
      )}

      {canManage && selectedGroup && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {statusTabs.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setStatusFilter(t.value)}
                className={[
                  'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                  statusFilter === t.value
                    ? 'bg-[#253D32] text-white border-[#253D32]'
                    : 'bg-white text-[#59615B] border-[#E8EBE7] hover:text-[#202522]',
                ].join(' ')}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-64 relative">
            <Search className="h-4 w-4 text-[#59615B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search member, UTR, receipt..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      )}

      {canManage &&
        (groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            description="Create a group to review manual UPI payments."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No payment submissions"
            description="Member UPI payment submissions awaiting verification or already reviewed will appear here."
          />
        ) : (
          <ContentSection noPadding>
            <div className="divide-y divide-[#E8EBE7]">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar name={s.member_display_name || s.member_email} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-[#202522]">
                          {s.member_display_name}
                        </p>
                        <StatusBadge status={s.status} />
                      </div>
                      <p className="text-xs text-[#59615B] mt-0.5">
                        {s.subscription_name_snapshot} · Submitted {formatShortDate(s.submitted_at)}
                        {s.upi_reference ? ` · UTR ${s.upi_reference}` : ' · No UTR provided'}
                      </p>
                      {s.payment_note && (
                        <p className="text-xs text-[#59615B] mt-0.5">Note: {s.payment_note}</p>
                      )}
                      {s.receipt_number && (
                        <p className="text-xs font-medium text-[#26845B] mt-1">
                          Receipt: {s.receipt_number}
                        </p>
                      )}
                      {s.rejection_reason && (
                        <p className="text-xs text-[#D75C54] mt-1">
                          Rejected: {s.rejection_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-sm font-semibold text-[#202522] money">
                      {formatINR(Number(s.amount))}
                    </span>

                    {s.status === 'pending_verification' && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                          loading={busyId === s.id}
                          onClick={() => handleApprove(s)}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<X className="h-3.5 w-3.5 text-[#D75C54]" />}
                          disabled={busyId === s.id}
                          onClick={() => {
                            setRejectReason('');
                            setRejectError(null);
                            setRejectTarget(s);
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </ContentSection>
        ))}

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.member_display_name}'s payment`}
        description="Provide a clear reason so the member can resubmit with the right reference."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRejectTarget(null)}
              disabled={Boolean(busyId)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reject-payment-form"
              variant="destructive"
              loading={Boolean(busyId)}
            >
              Confirm reject
            </Button>
          </>
        }
      >
        <form id="reject-payment-form" onSubmit={handleReject} className="space-y-3">
          {rejectError && (
            <StateBanner variant="error" title="Invalid reason" description={rejectError} />
          )}
          <Textarea
            label="Rejection reason"
            required
            rows={3}
            placeholder="e.g. UTR not found in bank statement"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </form>
      </Modal>

      <Modal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record direct payment"
        description="Log a cash or external transfer and mark the obligation paid immediately."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRecordOpen(false)} disabled={recording}>
              Cancel
            </Button>
            <Button type="submit" form="record-direct-form" loading={recording}>
              Mark paid
            </Button>
          </>
        }
      >
        <form id="record-direct-form" onSubmit={handleRecordDirect} className="space-y-4">
          {recordError && (
            <StateBanner variant="error" title="Could not record payment" description={recordError} />
          )}
          <Select
            label="Open obligation"
            value={recordObId || openObligations[0]?.id || ''}
            onChange={(e) => setRecordObId(e.target.value)}
            options={openObligations.map((o) => ({
              value: o.id,
              label: `${o.member_display_name} · ${o.subscription_name_snapshot} (${formatINR(
                Number(o.amount)
              )})`,
            }))}
          />
          <Select
            label="Payment method"
            value={recordMethod}
            onChange={(e) => setRecordMethod(e.target.value)}
            options={[
              { value: 'cash', label: 'Cash' },
              { value: 'upi', label: 'External UPI' },
              { value: 'bank_transfer', label: 'Bank transfer' },
              { value: 'other', label: 'Other' },
            ]}
          />
          <Input
            label="Reference note (optional)"
            placeholder="e.g. Paid in person at dinner"
            value={recordNote}
            onChange={(e) => setRecordNote(e.target.value)}
          />
        </form>
      </Modal>

      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Group payment QR"
        description={
          selectedGroup
            ? `Share this QR code with ${selectedGroup.name} members for manual UPI payments.`
            : 'Share this QR code for manual UPI payments.'
        }
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setQrModalOpen(false);
                navigate('/admin/settings');
              }}
            >
              Configure in Settings
            </Button>
            <Button onClick={() => setQrModalOpen(false)}>Close</Button>
          </>
        }
      >
        {upiSettings ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-4 flex flex-col items-center gap-3 text-center">
              {(upiSettings.qr_code_data_url || generatedQrUrl) && (
                <div className="bg-white p-3 rounded-lg border border-[#E8EBE7]">
                  <img
                    src={upiSettings.qr_code_data_url || generatedQrUrl || ''}
                    alt={`Payment QR for ${upiSettings.payee_name}`}
                    className="h-44 w-44 object-contain"
                  />
                </div>
              )}
              <div>
                <p className="text-sm font-medium text-[#202522]">{upiSettings.payee_name}</p>
                <div className="flex items-center justify-center gap-1.5 mt-1">
                  <span className="font-mono text-xs text-[#59615B]">{upiSettings.upi_id}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(upiSettings.upi_id);
                      setCopiedUpi(true);
                      setTimeout(() => setCopiedUpi(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] bg-white border border-[#E8EBE7] hover:bg-[#F6F7F5]"
                    aria-label="Copy UPI ID"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="h-3 w-3 text-[#26845B]" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-[#777F79] mt-1">
                  {upiSettings.qr_code_data_url
                    ? 'Using custom uploaded payment QR'
                    : 'Auto-generated from group UPI ID'}
                </p>
              </div>
              {(upiSettings.qr_code_data_url || generatedQrUrl) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => {
                    const url = upiSettings.qr_code_data_url || generatedQrUrl;
                    if (!url) return;
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${upiSettings.payee_name.toLowerCase().replace(/\s+/g, '-')}-upi-qr.png`;
                    a.click();
                  }}
                >
                  Download QR
                </Button>
              )}
            </div>
          </div>
        ) : (
          <EmptyState
            title="No UPI details configured"
            description="Add your payee name, UPI ID, or custom payment QR code in Settings first."
            action={
              <Button
                size="sm"
                onClick={() => {
                  setQrModalOpen(false);
                  navigate('/admin/settings');
                }}
              >
                Open Settings
              </Button>
            }
          />
        )}
      </Modal>
    </div>
  );
};

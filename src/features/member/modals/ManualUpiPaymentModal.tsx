import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input, Textarea } from '../../../components/ui/FormControls';
import { StateBanner } from '../../../components/ui/StateBanner';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiUpiInstructions,
} from '../../../services/apiClient';
import { useToast } from '../../../context/ToastContext';
import { formatINR } from '../../../utils/format';

interface ManualUpiPaymentModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  obligation: ApiBillingObligation | null;
  onSubmitted: () => void;
}

export const ManualUpiPaymentModal: React.FC<ManualUpiPaymentModalProps> = ({
  open,
  onClose,
  groupId,
  obligation,
  onSubmitted,
}) => {
  const { showToast } = useToast();

  const [instructions, setInstructions] = useState<ApiUpiInstructions | null>(null);
  const [_qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [upiReference, setUpiReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'manual'>('upi');

  useEffect(() => {
    if (!open || !obligation) return;
    let ignore = false;
    setLoading(true);
    setLoadError(null);
    setSubmitError(null);
    setUpiReference('');
    setPaymentNote('');

    apiClient
      .getUpiInstructions(groupId, obligation.id)
      .then(async (inst) => {
        if (ignore) return;
        setInstructions(inst);
        if (inst.qr_code_data_url) {
          setQrDataUrl(inst.qr_code_data_url);
          return;
        }
        try {
          const url = await QRCode.toDataURL(inst.upi_deep_link, {
            width: 180,
            margin: 1,
            color: { dark: '#202522', light: '#FFFFFF' },
          });
          if (!ignore) setQrDataUrl(url);
        } catch {
          if (!ignore) setQrDataUrl(null);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : 'Unable to load UPI payment instructions.'
          );
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [open, groupId, obligation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!obligation) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await apiClient.submitManualUpiPayment(groupId, obligation.id, {
        upi_reference: upiReference.trim() || null,
        payment_note: paymentNote.trim() || null,
      });
      showToast({
        variant: 'success',
        title: 'Payment pending verification',
        description: 'Your organizer will confirm the UPI transfer shortly.',
      });
      onSubmitted();
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : 'Unable to submit payment reference.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!obligation) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pay your share"
      description="Pay directly in your UPI app, then submit your reference for admin verification."
      size="lg"
    >
      {loading ? (
        <div className="py-8 text-center text-body-sm font-body text-on-surface-variant">
          Loading UPI instructions...
        </div>
      ) : loadError ? (
        <div className="space-y-4">
          <StateBanner variant="error" title="UPI instructions unavailable" description={loadError} />
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              <span className="text-label-lg font-label">Close</span>
            </Button>
          </div>
        </div>
      ) : instructions ? (
        <form onSubmit={handleSubmit} className="space-y-section">
          {/* Payment Summary Card */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-md">
              <div>
                <p className="text-label-md font-label text-on-surface-variant">Amount due</p>
                <h1 className="text-display-lg font-display text-on-surface tabular-nums money mt-gutter-xs">
                  {formatINR(Number(instructions.amount))}
                </h1>
              </div>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-warning-container text-on-warning-container shrink-0">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
                <span className="text-label-md font-label">Awaiting verification</span>
              </span>
            </div>

            <div className="pt-gutter-md border-t border-outline-variant grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <img
                  src={`https://ui-avatars.com/api/?name=${encodeURIComponent(instructions.payee_name)}&background=253D32&color=fff&size=40`}
                  alt={instructions.payee_name}
                  className="w-10 h-10 rounded-full object-cover border border-outline-variant shrink-0"
                />
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Recipient</p>
                  <p className="text-title-md font-title text-on-surface">{instructions.payee_name}</p>
                  <p className="text-mono-sm font-mono text-on-surface-variant">{instructions.upi_id}</p>
                </div>
              </div>
              <div>
                <p className="text-label-md font-label text-on-surface-variant">Reference</p>
                <p className="text-title-md font-title text-on-surface">{instructions.obligation_reference}</p>
                <p className="text-mono-sm font-mono text-on-surface-variant">
                  Split #{instructions.obligation_reference.split('-').pop() || '—'}
                </p>
              </div>
            </div>
          </section>

          {/* Payment Method & Instructions */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="text-title-md font-title text-on-surface">Choose payment method</h2>

            <div className="grid grid-cols-1 gap-gutter-sm">
              <label
                className={`flex items-center justify-between gap-gutter-md p-gutter-md rounded-md border-2 cursor-pointer ${
                  paymentMethod === 'upi'
                    ? 'border-primary bg-surface-container-low'
                    : 'border-outline-variant hover:bg-surface-container-low'
                }`}
              >
                <div className="flex items-center gap-gutter-md">
                  <input
                    type="radio"
                    name="method"
                    checked={paymentMethod === 'upi'}
                    onChange={() => setPaymentMethod('upi')}
                    className="text-primary focus:ring-primary"
                  />
                  <div>
                    <p className="text-title-md font-title text-on-surface">Pay via UPI App</p>
                    <p className="text-body-sm font-body text-on-surface-variant">GPay, PhonePe, Paytm, or BHIM</p>
                  </div>
                </div>
                <span className="px-gutter-sm py-gutter-xs rounded-sm bg-accent text-on-accent font-label text-label-md">Instant</span>
              </label>

              <label
                className={`flex items-center justify-between gap-gutter-md p-gutter-md rounded-md cursor-pointer ${
                  paymentMethod === 'manual'
                    ? 'border-primary bg-surface-container-low'
                    : 'border-outline-variant hover:bg-surface-container-low'
                }`}
              >
                <div className="flex items-center gap-gutter-md">
                  <input
                    type="radio"
                    name="method"
                    checked={paymentMethod === 'manual'}
                    onChange={() => setPaymentMethod('manual')}
                    className="text-primary focus:ring-primary"
                  />
                  <div>
                    <p className="text-title-md font-title text-on-surface">Record manual transfer</p>
                    <p className="text-body-sm font-body text-on-surface-variant">Already paid via cash or bank transfer? Log UTR</p>
                  </div>
                </div>
              </label>
</div>

              {/* QR Code Display */}
              {paymentMethod === 'upi' && _qrDataUrl && (
                <div className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg text-center">
                  <p className="text-label-md font-label text-on-surface-variant mb-gutter-md">Scan to pay</p>
                  <img
                    src={_qrDataUrl}
                    alt={`UPI QR code for ${instructions?.payee_name}`}
                    className="w-48 h-48 mx-auto object-contain"
                  />
                  <p className="text-body-sm font-body text-on-surface-variant mt-gutter-sm">
                    <a
                      href={instructions?.upi_deep_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-mono text-mono-sm"
                    >
                      {instructions?.upi_deep_link}
                    </a>
                  </p>
                </div>
              )}

              {/* Important UPI Verification Note */}
            <div className="p-gutter-md rounded-md bg-surface-container border border-outline-variant flex items-start gap-gutter-sm">
              <span className="material-symbols-outlined text-[20px] text-on-surface shrink-0 mt-0.5" aria-hidden="true">info</span>
              <div>
                <p className="text-title-md font-title text-on-surface">Opening your UPI app does not confirm payment</p>
                <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">
                  After completing the {formatINR(Number(instructions.amount))} transfer in your UPI app, return here and enter your 12-digit UTR or tap "I've paid" so {instructions.payee_name} can verify receipt.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-gutter-sm pt-gutter-xs">
              <Button
                variant="primary"
                size="lg"
                className="flex-1 inline-flex items-center justify-center gap-gutter-sm h-11 px-gutter-md rounded"
                disabled={submitting}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">open_in_new</span>
                <span className="text-label-lg font-label">
                  Open UPI app ({formatINR(Number(instructions.amount))})
                </span>
              </Button>
              <Button
                variant="secondary"
                size="lg"
                type="submit"
                className="inline-flex items-center justify-center h-11 px-gutter-lg rounded"
                disabled={submitting}
              >
                <span className="text-label-lg font-label">I've paid</span>
              </Button>
            </div>
          </section>

          {/* Payment State Reference Strip */}
          <section aria-label="Payment states" className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
            <p className="text-label-md font-label text-on-surface-variant">Payment status lifecycle</p>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-surface-container text-on-surface font-label text-label-md">1. Pending</span>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-surface-container text-on-surface font-label text-label-md">2. Processing</span>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-warning-container text-on-warning-container font-label text-label-md">3. Awaiting verification</span>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container font-label text-label-md">4. Successful</span>
              <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-danger-container text-on-danger-container font-label text-label-md">5. Failed</span>
            </div>
          </section>

          {/* UPI Reference & Note Inputs */}
          <div className="space-y-gutter-md pt-gutter-md border-t border-outline-variant">
            <Input
              label="UPI Reference / UTR (optional)"
              placeholder="e.g. 634510928312"
              value={upiReference}
              onChange={(e) => setUpiReference(e.target.value)}
              hint="12-digit UTR or transaction ID from your UPI app helps your organizer verify faster."
            />

            <Textarea
              label="Payment note (optional)"
              rows={2}
              placeholder="e.g. Paid via Google Pay"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
            />
          </div>

          <StateBanner
            variant="info"
            title="Manual verification required"
            description="Submitting this form marks your payment as pending verification. Your balance updates after an admin confirms receipt."
          />

          {submitError && (
            <StateBanner variant="error" title="Submission failed" description={submitError} />
          )}

          <div className="pt-gutter-xs flex justify-end gap-gutter-sm">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              <span className="text-label-lg font-label">Cancel</span>
            </Button>
            <Button type="submit" loading={submitting}>
              <span className="text-label-lg font-label">
                I have paid · Submit for verification
              </span>
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
};
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, ExternalLink } from 'lucide-react';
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
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [upiReference, setUpiReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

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
      title="Pay via UPI"
      description="Pay directly in your UPI app, then submit your reference for admin verification."
      size="md"
    >
      {loading ? (
        <div className="py-8 text-center text-xs text-[#59615B]">
          Loading UPI instructions...
        </div>
      ) : loadError ? (
        <div className="space-y-4">
          <StateBanner variant="error" title="UPI instructions unavailable" description={loadError} />
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : instructions ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-4 flex flex-col sm:flex-row items-center gap-4">
            {qrDataUrl && (
              <div className="bg-white p-2 rounded-lg border border-[#E8EBE7] shrink-0 text-center">
                <img
                  src={qrDataUrl}
                  alt={`UPI QR code for ${instructions.payee_name}`}
                  className="h-36 w-36 object-contain"
                />
                {instructions.qr_code_data_url && (
                  <p className="text-[10px] text-[#59615B] mt-1">Custom payment QR</p>
                )}
              </div>
            )}
            <div className="flex-1 w-full space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#59615B]">Payee</span>
                <span className="font-medium text-[#202522]">{instructions.payee_name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#59615B]">UPI ID</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-[#202522]">{instructions.upi_id}</span>
                  <button
                    type="button"
                    aria-label="Copy UPI ID"
                    onClick={() => {
                      navigator.clipboard?.writeText(instructions.upi_id);
                      setCopiedUpi(true);
                      setTimeout(() => setCopiedUpi(false), 1500);
                    }}
                    className="text-[#253D32] hover:underline cursor-pointer"
                  >
                    {copiedUpi ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#59615B]">Reference</span>
                <span className="font-mono text-[#202522]">
                  {instructions.obligation_reference}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E8EBE7] flex items-center justify-between">
                <span className="text-sm font-medium text-[#202522]">Amount</span>
                <span className="text-lg font-semibold text-[#202522] money font-display">
                  {formatINR(Number(instructions.amount))}
                </span>
              </div>
              <a
                href={instructions.upi_deep_link}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#253D32] hover:underline pt-1"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in UPI app
              </a>
            </div>
          </div>

          <StateBanner
            variant="info"
            title="Manual verification required"
            description="Submitting this form marks your payment as pending verification. Your balance updates after an admin confirms receipt."
          />

          {submitError && (
            <StateBanner variant="error" title="Submission failed" description={submitError} />
          )}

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

          <div className="pt-1 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              I have paid · Submit for verification
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
};

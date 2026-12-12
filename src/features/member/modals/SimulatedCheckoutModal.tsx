import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/FormControls';
import { useAppState } from '../../../context/AppStateContext';
import { useToast } from '../../../context/ToastContext';
import type { BillingItem, PaymentMethod } from '../../../types/domain';
import { formatINR, formatShortDate } from '../../../utils/format';

interface SimulatedCheckoutModalProps {
  open: boolean;
  onClose: () => void;
  billingItem: BillingItem | null;
}

export const SimulatedCheckoutModal: React.FC<SimulatedCheckoutModalProps> = ({
  open,
  onClose,
  billingItem,
}) => {
  const { db, simulateMemberPayment } = useAppState();
  const { showToast } = useToast();

  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [processing, setProcessing] = useState(false);

  if (!billingItem) return null;

  const sub = db.subscriptions.find((s) => s.id === billingItem.subscriptionId);
  const settings = db.settings.find((s) => s.groupId === billingItem.groupId);

  const handleConfirm = () => {
    setProcessing(true);
    setTimeout(() => {
      simulateMemberPayment(billingItem.id, method);
      setProcessing(false);
      showToast({
        variant: 'success',
        title: 'Simulated payment recorded',
        description: `Demo checkout marked ${formatINR(billingItem.amount)} as paid.`,
      });
      onClose();
    }, 350);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Simulated checkout confirmation"
      description="Phase 1 demo only — no real money or payment gateway is connected."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={processing}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} loading={processing}>
            Confirm simulated payment
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-[#F3DFB4] bg-[#FDF6E7] p-3 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 text-[#A87518] shrink-0 mt-0.5" />
          <p className="text-xs text-[#202522] leading-relaxed">
            This is a <span className="font-semibold">simulated checkout</span> for
            frontend prototyping. No real UPI, card, or bank transaction will occur.
          </p>
        </div>

        <div className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#59615B]">
            <span>Subscription</span>
            <span className="font-medium text-[#202522]">{sub?.name}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-[#59615B]">
            <span>Due date</span>
            <span className="font-medium text-[#202522]">
              {formatShortDate(billingItem.dueDate)}
            </span>
          </div>
          {settings?.upiCollectId && (
            <div className="flex items-center justify-between text-xs text-[#59615B]">
              <span>Organizer UPI</span>
              <span className="font-medium text-[#202522]">{settings.upiCollectId}</span>
            </div>
          )}
          <div className="pt-2 border-t border-[#E8EBE7] flex items-center justify-between">
            <span className="text-sm font-medium text-[#202522]">Amount</span>
            <span className="text-lg font-semibold text-[#202522] money font-display">
              {formatINR(billingItem.amount)}
            </span>
          </div>
        </div>

        <Select
          label="Simulated payment method"
          value={method}
          onChange={(e) => setMethod(e.target.value as PaymentMethod)}
          options={[
            { value: 'UPI', label: 'UPI (Simulated)' },
            { value: 'Card', label: 'Debit / Credit Card (Simulated)' },
            { value: 'Bank Transfer', label: 'Bank Transfer (Simulated)' },
          ]}
        />
      </div>
    </Modal>
  );
};

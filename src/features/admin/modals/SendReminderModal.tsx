import React, { useMemo, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Select, Textarea } from '../../../components/ui/FormControls';
import { useAppState } from '../../../context/AppStateContext';
import { useToast } from '../../../context/ToastContext';
import type { ReminderChannel } from '../../../types/domain';
import { formatINR, formatMonthDay } from '../../../utils/format';

interface SendReminderModalProps {
  open: boolean;
  onClose: () => void;
  defaultBillingItemId?: string;
}

export const SendReminderModal: React.FC<SendReminderModalProps> = ({
  open,
  onClose,
  defaultBillingItemId,
}) => {
  const { db, selectedGroupId, sendReminder } = useAppState();
  const { showToast } = useToast();

  const pendingItems = useMemo(
    () =>
      db.billingItems.filter(
        (b) =>
          b.groupId === selectedGroupId &&
          (b.status === 'pending' || b.status === 'overdue')
      ),
    [db.billingItems, selectedGroupId]
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const [channel, setChannel] = useState<ReminderChannel>('In-app');
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeId = selectedId || defaultBillingItemId || pendingItems[0]?.id || '';
  const currentItem = pendingItems.find((b) => b.id === activeId) || pendingItems[0];
  const member = currentItem
    ? db.members.find((m) => m.id === currentItem.memberId)
    : undefined;
  const sub = currentItem
    ? db.subscriptions.find((s) => s.id === currentItem.subscriptionId)
    : undefined;

  const defaultMessage =
    currentItem && member && sub
      ? `Hi ${member.name}, quick reminder that your ${formatINR(
          currentItem.amount
        )} share for ${sub.name} is due on ${formatMonthDay(currentItem.dueDate)}.`
      : '';

  const message = customMessage !== null ? customMessage : defaultMessage;

  const handleClose = () => {
    setSelectedId('');
    setCustomMessage(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem) return;

    setSubmitting(true);
    setTimeout(() => {
      sendReminder({
        billingItemId: currentItem.id,
        channel,
        message,
      });
      setSubmitting(false);
      showToast({
        variant: 'success',
        title: `Reminder logged for ${member?.name || 'member'}`,
        description: `Simulated ${channel} nudge recorded in Reminders.`,
      });
      handleClose();
    }, 250);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Send reminder"
      description="Preview and log a friendly nudge (no external messages are sent in Phase 1)."
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="send-reminder-form"
            loading={submitting}
            disabled={!currentItem}
          >
            Send reminder
          </Button>
        </>
      }
    >
      <form id="send-reminder-form" onSubmit={handleSubmit} className="space-y-4">
        <Select
          label="Pending member"
          value={currentItem?.id || ''}
          onChange={(e) => {
            setSelectedId(e.target.value);
            setCustomMessage(null);
          }}
          disabled={pendingItems.length === 0}
          options={
            pendingItems.length > 0
              ? pendingItems.map((b) => {
                  const m = db.members.find((mem) => mem.id === b.memberId);
                  return {
                    value: b.id,
                    label: `${m?.name || 'Member'} — ${formatINR(b.amount)} (${b.status})`,
                  };
                })
              : [{ value: '', label: 'Everyone is settled up' }]
          }
        />

        <Select
          label="Channel"
          value={channel}
          onChange={(e) => setChannel(e.target.value as ReminderChannel)}
          disabled={pendingItems.length === 0}
          options={[
            { value: 'In-app', label: 'In-app alert' },
            { value: 'WhatsApp', label: 'WhatsApp (template preview)' },
            { value: 'Email', label: 'Email' },
          ]}
        />

        <Textarea
          label="Message"
          rows={3}
          value={message}
          onChange={(e) => setCustomMessage(e.target.value)}
          disabled={pendingItems.length === 0}
          required
        />
      </form>
    </Modal>
  );
};

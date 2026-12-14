import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiEligibleObligation,
  type ApiReminderDelivery,
  type ApiReminderSettings,
} from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { Checkbox, Input, Toggle } from '../../components/ui/FormControls';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatINR, formatMonthDay, formatRelativeTime } from '../../utils/format';

const ReminderScheduleForm: React.FC<{
  groupId: string;
  initial: ApiReminderSettings;
  onSaved: (next: ApiReminderSettings) => void;
}> = ({ groupId, initial, onSaved }) => {
  const { showToast } = useToast();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [beforeDaysStr, setBeforeDaysStr] = useState(initial.before_due_days.join(', '));
  const [onDueDate, setOnDueDate] = useState(initial.on_due_date);
  const [overdueDays, setOverdueDays] = useState(String(initial.overdue_interval_days));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedBefore = beforeDaysStr
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n) && n >= 1 && n <= 60);

    const interval = Number(overdueDays);
    if (Number.isNaN(interval) || interval < 1 || interval > 30) {
      setError('Overdue recurrence interval must be between 1 and 30 days.');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiClient.updateReminderSettings(groupId, {
        enabled,
        before_due_days: parsedBefore,
        on_due_date: onDueDate,
        overdue_interval_days: interval,
      });
      onSaved(updated);
      showToast({
        variant: 'success',
        title: 'Reminder schedule saved',
        description: 'Automated in-app schedule updated (Asia/Kolkata).',
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save schedule.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {error && <StateBanner variant="error" title="Invalid schedule" description={error} />}

      <Toggle
        checked={enabled}
        onChange={setEnabled}
        label="Enable daily automated in-app reminders"
        description="Evaluated daily in Asia/Kolkata; suppressed automatically when payment is pending verification."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E8EBE7]">
        <Input
          label="Days before due date"
          value={beforeDaysStr}
          onChange={(e) => setBeforeDaysStr(e.target.value)}
          placeholder="5, 2"
          hint="Comma-separated days (e.g. 5, 2)."
          disabled={!enabled}
        />
        <Input
          label="Overdue repeat interval (days)"
          type="number"
          min={1}
          max={30}
          value={overdueDays}
          onChange={(e) => setOverdueDays(e.target.value)}
          hint="Every N days while overdue."
          disabled={!enabled}
        />
      </div>

      <Checkbox
        checked={onDueDate}
        onChange={setOnDueDate}
        disabled={!enabled}
        label="Send reminder on the due date"
      />

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Save schedule
        </Button>
      </div>
    </form>
  );
};

export const AdminRemindersPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const { showToast } = useToast();

  const [settings, setSettings] = useState<ApiReminderSettings | null>(null);
  const [obligations, setObligations] = useState<ApiEligibleObligation[]>([]);
  const [history, setHistory] = useState<ApiReminderDelivery[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const pendingSendRef = useRef<{ signature: string; key: string } | null>(null);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadAll = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setSettings(null);
      setObligations([]);
      setHistory([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cfg, elig, hist] = await Promise.all([
        apiClient.getReminderSettings(selectedGroup.id),
        apiClient.listReminderEligibleObligations(selectedGroup.id),
        apiClient.listReminderHistory(selectedGroup.id),
      ]);
      setSettings(cfg);
      setObligations(elig);
      setHistory(hist);
      setSelectedIds({});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load reminders.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sendForIds = async (ids: string[]) => {
    if (!selectedGroup || ids.length === 0 || sending) return;
    const signature = `${selectedGroup.id}:${[...ids].sort().join(',')}`;
    if (!pendingSendRef.current || pendingSendRef.current.signature !== signature) {
      pendingSendRef.current = {
        signature,
        key: crypto.randomUUID(),
      };
    }
    const idempotencyKey = pendingSendRef.current.key;

    setSending(true);
    try {
      const res = await apiClient.sendManualReminders(selectedGroup.id, ids, idempotencyKey);
      // Clear key only after confirmed response so transport retries reuse the same key
      pendingSendRef.current = null;
      showToast({
        variant: res.idempotent_replay ? 'info' : res.sent_count > 0 ? 'success' : 'info',
        title: res.idempotent_replay
          ? `Reminder already sent (${res.sent_count})`
          : `Sent ${res.sent_count} in-app ${
              res.sent_count === 1 ? 'notification' : 'notifications'
            }`,
        description:
          res.skipped_count > 0
            ? `${res.skipped_count} suppressed (e.g. payment pending verification).`
            : 'Delivered to member in-app alerts.',
      });
      await loadAll();
    } catch (err) {
      // Preserve pendingSendRef so retrying reuses the exact same idempotency_key
      showToast({
        variant: 'error',
        title: 'Send failed — retry is safe',
        description: err instanceof ApiError ? err.message : 'Unable to send reminders.',
      });
    } finally {
      setSending(false);
    }
  };

  const chosenIds = obligations
    .filter((o) => o.eligible && selectedIds[o.obligation_id])
    .map((o) => o.obligation_id);

  if (loading && !settings) {
    return (
      <div className="space-y-6">
        <PageHeading title="Reminders" />
        <LoadingSkeleton variant="list" rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Reminders"
        description={
          selectedGroup
            ? `Automated and manual in-app notifications for ${selectedGroup.name}.`
            : 'Configure in-app payment reminders.'
        }
        actions={
          canManage &&
          chosenIds.length > 0 && (
            <Button
              leftIcon={<BellRing className="h-4 w-4" />}
              loading={sending}
              disabled={sending}
              onClick={() => sendForIds(chosenIds)}
            >
              Send in-app reminder ({chosenIds.length})
            </Button>
          )
        }
      />

      {!canManage && selectedGroup && (
        <StateBanner
          variant="error"
          title="Administrator access required"
          description={`Your role (${selectedGroup.my_role}) cannot configure reminder schedules or send reminders.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load reminders"
          description={error}
          actionLabel="Retry"
          onAction={loadAll}
        />
      )}

      {canManage && selectedGroup && (
        <>
          <StateBanner
            variant="info"
            title="Channel: In-app notification"
            description="SubTrack delivers free in-app notifications on the Alerts screen. WhatsApp, SMS, and paid email delivery are not enabled."
          />

          {settings && (
            <ContentSection
              title="Default schedule (Asia/Kolkata)"
              description="Automated daily schedule (currently disabled); suppresses reminders while payment is pending verification."
            >
              <ReminderScheduleForm
                key={`${selectedGroup.id}-${settings.updated_at || 'default'}`}
                groupId={selectedGroup.id}
                initial={settings}
                onSaved={setSettings}
              />
            </ContentSection>
          )}

          <ContentSection
            title="Eligible obligations"
            description="Select one or more open obligations to send an immediate in-app notification."
            noPadding
          >
            {groups.length === 0 || obligations.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No open obligations"
                  description="Pending or overdue obligations eligible for in-app reminders will appear here."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#E8EBE7]">
                {obligations.map((ob) => (
                  <div
                    key={ob.obligation_id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={Boolean(selectedIds[ob.obligation_id])}
                        disabled={!ob.eligible}
                        onChange={(checked) =>
                          setSelectedIds((prev) => ({ ...prev, [ob.obligation_id]: checked }))
                        }
                        ariaLabel={`Select ${ob.member_display_name} ${ob.subscription_name_snapshot} due ${formatMonthDay(ob.due_date)}`}
                      />
                      <div>
                        <p className="text-sm font-medium text-[#202522]">
                          {ob.member_display_name} · {ob.subscription_name_snapshot}
                        </p>
                        <p className="text-xs text-[#59615B]">
                          Due {formatMonthDay(ob.due_date)} ·{' '}
                          <span className="money">{formatINR(Number(ob.amount))}</span>
                          {ob.suppression_reason && (
                            <span className="text-[#7A5300] font-medium">
                              {' '}
                              · Suppressed: {ob.suppression_reason}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-end sm:self-center">
                      <StatusBadge status={ob.status} />
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Send className="h-3.5 w-3.5" />}
                        disabled={!ob.eligible || sending}
                        onClick={() => sendForIds([ob.obligation_id])}
                      >
                        Send in-app
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ContentSection>

          <ContentSection title="Reminder history" noPadding>
            {history.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No reminders sent yet"
                  description="Scheduled and manual in-app notifications will appear here."
                />
              </div>
            ) : (
              <div className="divide-y divide-[#E8EBE7]">
                {history.map((d) => (
                  <div
                    key={d.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#202522]">
                        {d.recipient_display_name} · {d.subscription_name_snapshot}
                      </p>
                      <p className="text-xs text-[#59615B]">
                        In-app notification ·{' '}
                        {d.trigger_type === 'scheduled'
                          ? 'Automated schedule'
                          : `Manual (${d.initiated_by_name || 'Admin'})`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusBadge status={d.status === 'sent' ? 'sent' : 'failed'} />
                      <span className="text-xs text-[#59615B]">
                        {formatRelativeTime(d.sent_at)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ContentSection>
        </>
      )}
    </div>
  );
};

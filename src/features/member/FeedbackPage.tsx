import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatRelativeDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import {
  MessageCircle,
  Lightbulb,
  AlertCircle,
  Star,
  Send,
  ThumbsUp,
  RefreshCw,
} from 'lucide-react';

type FeedbackType = 'bug' | 'feature' | 'praise' | 'general';

interface FeedbackItem {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: 'open' | 'in-progress' | 'resolved' | 'declined';
  createdAt: string;
}

const TYPE_CONFIG: Record<FeedbackType, { label: string; icon: React.ReactNode; accent: string }> = {
  bug: { label: 'Bug', icon: <AlertCircle className="h-4 w-4" />, accent: 'text-danger' },
  feature: { label: 'Feature', icon: <Lightbulb className="h-4 w-4" />, accent: 'text-primary' },
  praise: { label: 'Praise', icon: <ThumbsUp className="h-4 w-4" />, accent: 'text-success' },
  general: { label: 'General', icon: <MessageCircle className="h-4 w-4" />, accent: 'text-on-surface-variant' },
};

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  open: { label: 'Open', color: 'text-warning', bg: 'bg-warning-container/20' },
  'in-progress': { label: 'In Progress', color: 'text-primary', bg: 'bg-primary/10' },
  resolved: { label: 'Resolved', color: 'text-success', bg: 'bg-success-container/20' },
  declined: { label: 'Declined', color: 'text-danger', bg: 'bg-danger-container/20' },
};

export const FeedbackPage: React.FC = () => {
  const { showToast } = useToast();

  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(true);
  const [newFeedback, setNewFeedback] = useState({
    type: 'general' as FeedbackType,
    title: '',
    description: '',
  });
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadFeedback = useCallback(async () => {
    try {
      setLoading(true);
      const result = await apiClient.listMyFeedback({ limit: '50', offset: '0' });
      setFeedback(result.feedback || []);
    } catch {
      setFeedback([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const handleInputChange = useCallback(
    (field: keyof typeof newFeedback, value: string) => {
      setNewFeedback((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitError(null);

      if (!newFeedback.title.trim() || !newFeedback.description.trim()) {
        showToast({
          variant: 'error',
          title: 'Please fill in both title and description.',
        });
        return;
      }

      setSubmitting(true);
      try {
        await apiClient.submitFeedback({
          type: newFeedback.type,
          title: newFeedback.title.trim(),
          description: newFeedback.description.trim(),
        });
        setNewFeedback({ type: 'general', title: '', description: '' });
        setShowForm(false);

        showToast({
          variant: 'success',
          title: 'Feedback sent! 🎉',
          description: "We'll review it and get back to you.",
        });
        await loadFeedback();
      } catch (err: any) {
        const msg =
          err?.response?.data?.error ||
          err?.message ||
          'Server not reachable. Please check your connection and try again.';
        setSubmitError(msg);
        showToast({
          variant: 'error',
          title: 'Failed to submit',
          description: msg.length > 80 ? msg.slice(0, 80) + '…' : msg,
        });
      } finally {
        setSubmitting(false);
      }
    },
    [newFeedback, showToast, apiClient, loadFeedback],
  );

  const typeCounts = useMemo(() => {
    const counts: Record<FeedbackType, number> = { bug: 0, feature: 0, praise: 0, general: 0 };
    feedback.forEach((item) => {
      counts[item.type] = (counts[item.type] || 0) + 1;
    });
    return counts;
  }, [feedback]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto min-h-screen flex flex-col items-center justify-center">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-4xl mx-auto space-y-gutter-lg pb-gutter-xl min-h-[calc(100vh-4rem)]">
      <PageHeading
        title="Feedback"
        subtitle="Help us make SubTrack better"
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowForm(true)}
            leftIcon={<MessageCircle className="h-4 w-4" />}
          >
            New Feedback
          </Button>
        }
      />

      {/* Success banner after submission */}
      {!showForm && (
        <StateBanner
          variant="success"
          title="Thanks! We received your feedback."
          description="We read every submission and may reach out if we need more details."
          actionLabel="Send Another"
          onAction={() => setShowForm(true)}
        />
      )}

      {/* Submit Feedback Card */}
      {showForm && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-gutter-sm">
              <MessageCircle className="h-5 w-5 text-on-surface-variant" />
              <span className="text-title-md font-title text-on-surface">Tell us what you think</span>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <Select
                  label="Type"
                  options={Object.entries(TYPE_CONFIG).map(([value, cfg]) => ({
                    value,
                    label: cfg.label,
                  }))}
                  value={newFeedback.type}
                  onChange={(e) =>
                    handleInputChange('type', e.target.value as FeedbackType)
                  }
                />
                <Input
                  label="Title"
                  placeholder="What's on your mind?"
                  value={newFeedback.title}
                  onChange={(e) => handleInputChange('title', e.target.value)}
                  required
                />
              </div>

              <Textarea
                label="Description"
                placeholder="Describe the issue, idea, or compliment in detail."
                value={newFeedback.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                rows={5}
                required
              />

              {submitError && (
                <div className="p-gutter-md rounded-lg bg-danger-container/20 border border-danger/30 text-danger text-body-sm">
                  {submitError}
                </div>
              )}

              <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                <p className="min-w-0 text-body-xs text-on-surface-variant">
                  We read every submission. For urgent support, contact us directly.
                </p>
                <Button
                  type="submit"
                  loading={submitting}
                  leftIcon={<Send className="h-4 w-4" />}
                  className="w-full sm:w-auto shrink-0"
                >
                  Send Feedback
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Your Feedback History */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex min-w-0 items-center gap-gutter-sm">
              <Star className="h-5 w-5 shrink-0 text-on-surface-variant" />
              <span className="text-title-md font-title text-on-surface truncate">
                Your Feedback ({feedback.length})
              </span>
            </div>
            <div className="flex flex-wrap gap-gutter-xs">
              {Object.entries(TYPE_CONFIG).map(([value, cfg]) => (
                <Button
                  key={value}
                  variant="ghost"
                  size="sm"
                  onClick={() => {}}
                  className="hidden sm:flex"
                >
                  {cfg.label} ({typeCounts[value as FeedbackType]})
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {feedback.length === 0 ? (
            <EmptyState
              icon={<RefreshCw className="h-5 w-5 text-on-surface-variant" />}
              title="No feedback yet"
              description="Submit your first piece of feedback above."
            />
          ) : (
            <div className="space-y-gutter-sm">
              {feedback.map((item) => {
                const cfg = TYPE_CONFIG[item.type];
                const sc = STATUS_CONFIG[item.status];
                return (
                  <div
                    key={item.id}
                    className="p-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest"
                  >
                    <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between sm:gap-gutter-md">
                      <div className="flex min-w-0 flex-1 items-start gap-gutter-sm">
                        <div className={`flex-shrink-0 ${cfg.accent}`}>{cfg.icon}</div>
                        <div className="min-w-0 flex-1">
                          <p className="text-body-md font-medium text-on-surface break-words">{item.title}</p>
                          <p className="text-body-sm text-on-surface-variant truncate">
                            {item.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-gutter-xs mt-gutter-xs">
                            <span
                              className={`inline-flex items-center px-gutter-sm py-0.5 rounded text-label-xs font-label ${sc.color} ${sc.bg}`}
                            >
                              {sc.label}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 whitespace-nowrap text-body-sm text-on-surface-variant sm:text-right">
                        {formatRelativeDate(item.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

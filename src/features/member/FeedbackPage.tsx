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
  Search,
  X,
} from 'lucide-react';

type FeedbackType = 'bug' | 'feature' | 'praise' | 'general';

interface FeedbackItem {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: 'open' | 'in-progress' | 'resolved' | 'declined';
  priority: string;
  createdAt: string;
  userId?: string;
}

const FEEDBACK_TYPES: { value: FeedbackType; label: string; icon: React.ReactNode }[] = [
  { value: 'bug', label: 'Bug Report', icon: <AlertCircle className="h-4 w-4" /> },
  { value: 'feature', label: 'Feature Request', icon: <Lightbulb className="h-4 w-4" /> },
  { value: 'praise', label: 'Praise / Thank You', icon: <ThumbsUp className="h-4 w-4" /> },
  { value: 'general', label: 'General Feedback', icon: <MessageCircle className="h-4 w-4" /> },
];

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  'in-progress': 'In Progress',
  resolved: 'Resolved',
  declined: 'Declined',
};

export const FeedbackPage: React.FC = () => {
  const { showToast } = useToast();

  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [filterType, setFilterType] = useState<FeedbackType | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [newFeedback, setNewFeedback] = useState({
    type: 'general' as FeedbackType,
    title: '',
    description: '',
  });

  const loadFeedback = useCallback(async () => {
    try {
      setLoading(true);
      const result = await apiClient.listMyFeedback({
        type: filterType === 'all' ? undefined : filterType,
        status: filterStatus === 'all' ? undefined : filterStatus,
        search: search || undefined,
        limit: '50',
        offset: '0',
      });
      setFeedback(result.feedback || []);
      setTotal(result.total || 0);
    } catch {
      setFeedback([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [filterType, filterStatus, search]);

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

        showToast({
          variant: 'success',
          title: 'Feedback submitted',
          description: 'Thank you for helping us improve SubTrack.',
        });

        // Refresh feedback list
        await loadFeedback();
      } catch {
        showToast({
          variant: 'error',
          title: 'Failed to submit feedback',
          description: 'Please try again later.',
        });
      } finally {
        setSubmitting(false);
      }
    },
    [newFeedback, showToast, apiClient, loadFeedback],
  );

  const handleReset = useCallback(() => {
    setNewFeedback({ type: 'general', title: '', description: '' });
  }, []);

  const typeCounts = useMemo(() => {
    const counts: Record<FeedbackType, number> = { bug: 0, feature: 0, praise: 0, general: 0 };
    feedback.forEach((item) => {
      counts[item.type] = (counts[item.type] || 0) + 1;
    });
    return counts;
  }, [feedback]);

  const typeLabel = (type: FeedbackType) => {
    const found = FEEDBACK_TYPES.find((t) => t.value === type);
    return found ? found.label : type;
  };

  const typeIcon = (type: FeedbackType) => {
    const found = FEEDBACK_TYPES.find((t) => t.value === type);
    return found ? found.icon : <MessageCircle className="h-4 w-4" />;
  };

  const statusColor = (status: string) => {
    switch (status) {
      case 'open': return 'bg-outline-variant text-on-surface-variant';
      case 'in-progress': return 'bg-primary text-on-primary';
      case 'resolved': return 'bg-success text-on-success';
      case 'declined': return 'bg-danger text-on-danger';
      default: return 'bg-outline-variant text-on-surface-variant';
    }
  };

  const statusLabel = (status: string) => STATUS_LABELS[status] || status;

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
        title="Feedback"
        subtitle="Help us make SubTrack better"
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSubmitted(false)}
            leftIcon={<MessageCircle className="h-4 w-4" />}
          >
            New Feedback
          </Button>
        }
      />

      {submitted && (
        <StateBanner
          variant="success"
          title="Thank you!"
          description="Your feedback has been submitted. We review all submissions and may reach out if we need more details."
        />
      )}

      {/* Submit Feedback Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <MessageCircle className="h-5 w-5 text-on-surface-variant" />
            <span className="text-title-md font-title text-on-surface">
              {submitted ? 'Submit Another' : 'Submit Feedback'}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <Select
                label="Feedback type"
                options={FEEDBACK_TYPES.map((t) => ({ value: t.value, label: t.label }))}
                value={newFeedback.type}
                onChange={(e) =>
                  handleInputChange('type', e.target.value as FeedbackType)
                }
              />
              <Input
                label="Title"
                placeholder="Briefly summarize your feedback"
                value={newFeedback.title}
                onChange={(e) => handleInputChange('title', e.target.value)}
                required
              />
            </div>

            <Textarea
              label="Description"
              placeholder="Tell us more about your experience, the issue you encountered, or the feature you'd like to see."
              value={newFeedback.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              rows={5}
              required
            />

            <p className="text-body-xs text-on-surface-variant">
              We read every submission. For urgent support issues, please also contact us directly.
            </p>

            <div className="flex flex-wrap gap-gutter-sm">
              <Button type="submit" loading={submitting} leftIcon={<Send className="h-4 w-4" />}>
                Submit Feedback
              </Button>
              <Button type="button" variant="ghost" onClick={handleReset}>
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Your Feedback History */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-gutter-xs sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-gutter-sm">
              <Star className="h-5 w-5 text-on-surface-variant" />
              <span className="text-title-md font-title text-on-surface">Your Feedback ({total})</span>
            </div>
            <div className="flex flex-wrap gap-gutter-xs">
              <Button
                variant={filterType === 'all' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setFilterType('all')}
                className="hidden sm:flex"
              >
                All
              </Button>
              {FEEDBACK_TYPES.map((t) => (
                <Button
                  key={t.value}
                  variant={filterType === t.value ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setFilterType(t.value)}
                  className="hidden sm:flex"
                >
                  {t.label} ({typeCounts[t.value]})
                </Button>
              ))}
              <Button
                variant={filterStatus === 'all' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setFilterStatus('all')}
                className="hidden sm:flex"
              >
                All Status
              </Button>
              {[
                { value: 'open', label: 'Open' },
                { value: 'in-progress', label: 'In Progress' },
                { value: 'resolved', label: 'Resolved' },
                { value: 'declined', label: 'Declined' },
              ].map((s) => (
                <Button
                  key={s.value}
                  variant={filterStatus === s.value ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setFilterStatus(s.value)}
                  className="hidden sm:flex"
                >
                  {s.label}
                </Button>
              ))}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
                <Input
                  placeholder="Search feedback..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFilterType('all');
                  setFilterStatus('all');
                  setSearch('');
                }}
                leftIcon={<X className="h-4 w-4" />}
              >
                Clear
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {feedback.length === 0 ? (
            <EmptyState
              icon={<RefreshCw className="h-5 w-5 text-on-surface-variant" />}
              title="No feedback yet"
              description={search || filterType !== 'all' || filterStatus !== 'all'
                ? 'Try adjusting your search or filters'
                : 'Submit your first piece of feedback above to see it here.'}
            />
          ) : (
            <div className="space-y-gutter-sm">
              {feedback.map((item) => (
                <div
                  key={item.id}
                  className="p-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest"
                >
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <div className="flex-shrink-0">{typeIcon(item.type)}</div>
                      <div>
                        <p className="text-body-md font-medium text-on-surface">{item.title}</p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {item.description}
                        </p>
                        <div className="flex items-center gap-gutter-xs mt-gutter-xs">
                          <span
                            className={`inline-flex items-center px-gutter-xs py-0.5 rounded text-label-xs font-label ${statusColor(item.status)}`}
                          >
                            {statusLabel(item.status)}
                          </span>
                          <span className="text-body-xs text-on-surface-variant ml-gutter-sm">
                            {typeLabel(item.type)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-body-sm text-on-surface-variant">
                      {formatRelativeDate(item.createdAt)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* What we do with feedback */}
      <Card variant="outlined">
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">How we use your feedback</span>
        </CardHeader>
        <CardContent className="space-y-gutter-sm">
          <div className="flex items-start gap-gutter-md">
            <Lightbulb className="h-5 w-5 shrink-0 text-primary mt-0.5" />
            <div className="min-w-0">
              <p className="text-body-md text-on-surface">Feature requests shape our roadmap</p>
              <p className="text-body-sm text-on-surface-variant">
                Your suggestions help us prioritize what to build next.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-gutter-md">
            <AlertCircle className="h-5 w-5 shrink-0 text-warning mt-0.5" />
            <div className="min-w-0">
              <p className="text-body-md text-on-surface">Bug reports get fixed faster</p>
              <p className="text-body-sm text-on-surface-variant">
                Include steps to reproduce so we can investigate quickly.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-gutter-md">
            <ThumbsUp className="h-5 w-5 shrink-0 text-success mt-0.5" />
            <div className="min-w-0">
              <p className="text-body-md text-on-surface">Praise keeps us going</p>
              <p className="text-body-sm text-on-surface-variant">
                Tell us what you love — it helps us know what's working.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

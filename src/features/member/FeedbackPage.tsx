import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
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
  userId?: string;
}

const FEEDBACK_TYPES: { value: FeedbackType; label: string; icon: React.ReactNode }[] = [
  { value: 'bug', label: 'Bug Report', icon: <AlertCircle className="h-4 w-4" /> },
  { value: 'feature', label: 'Feature Request', icon: <Lightbulb className="h-4 w-4" /> },
  { value: 'praise', label: 'Praise / Thank You', icon: <ThumbsUp className="h-4 w-4" /> },
  { value: 'general', label: 'General Feedback', icon: <MessageCircle className="h-4 w-4" /> },
];

const STORAGE_KEY = 'subtrack_feedback';

export const FeedbackPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [newFeedback, setNewFeedback] = useState({
    type: 'general' as FeedbackType,
    title: '',
    description: '',
  });

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      try {
        setFeedback(JSON.parse(stored));
      } catch {
        setFeedback([]);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!loading) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(feedback));
    }
  }, [feedback, loading]);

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
        const item: FeedbackItem = {
          id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          type: newFeedback.type,
          title: newFeedback.title.trim(),
          description: newFeedback.description.trim(),
          status: 'open',
          createdAt: new Date().toISOString(),
          userId: user?.id,
        };

        setFeedback((prev) => [item, ...prev]);
        setNewFeedback({ type: 'general', title: '', description: '' });
        setSubmitted(true);

        showToast({
          variant: 'success',
          title: 'Feedback submitted',
          description: 'Thank you for helping us improve SubTrack.',
        });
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
    [newFeedback, user?.id, showToast],
  );

  const handleReset = useCallback(() => {
    setSubmitted(false);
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
      case 'declined': return 'bg-outline-variant text-on-surface-variant';
      default: return 'bg-outline-variant text-on-surface-variant';
    }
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
        title="Feedback & Feature Improvement"
        subtitle="Help us make SubTrack better"
      />

      {submitted && (
        <StateBanner
          variant="success"
          title="Thank you!"
          description="Your feedback has been submitted. We review all submissions and may reach out if we need more details."
        />
      )}

      {/* Submit Feedback Card */}
      {!submitted && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-gutter-sm">
              <MessageCircle className="h-5 w-5 text-on-surface-variant" />
              <span className="text-title-md font-title text-on-surface">Submit Feedback</span>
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
      )}

      {/* Your Feedback History */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-gutter-sm">
              <Star className="h-5 w-5 text-on-surface-variant" />
              <span className="text-title-md font-title text-on-surface">Your Feedback</span>
            </div>
            <div className="flex gap-gutter-xs">
              {FEEDBACK_TYPES.map((t) => (
                <Button
                  key={t.value}
                  variant="ghost"
                  size="sm"
                  onClick={() => {}}
                  className="hidden sm:flex"
                >
                  {t.label} ({typeCounts[t.value]})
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
              description="Submit your first piece of feedback above to see it here."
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
                            {item.status}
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

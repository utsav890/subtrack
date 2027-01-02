import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lightbulb,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  Send,
  Star,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { formatRelativeDate, formatShortDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';

type FeedbackType = 'bug' | 'feature' | 'praise' | 'general';
type FilterType = 'all' | FeedbackType;
type FeedbackStatus = 'open' | 'under-review' | 'in-progress' | 'resolved' | 'declined';

interface FeedbackItem {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: FeedbackStatus | string;
  adminNotes?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

const MAX_TITLE = 200;
const MAX_DESCRIPTION = 2000;

const TYPE_ORDER: FeedbackType[] = ['bug', 'feature', 'praise', 'general'];

const TYPE_CONFIG: Record<
  FeedbackType,
  { label: string; hint: string; icon: React.ReactNode; iconBox: string }
> = {
  bug: {
    label: 'Bug',
    hint: 'Something is not working',
    icon: <AlertCircle className="h-4 w-4 text-danger" aria-hidden="true" />,
    iconBox: 'bg-danger-container',
  },
  feature: {
    label: 'Feature',
    hint: 'An idea to improve SubTrack',
    icon: <Lightbulb className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />,
    iconBox: 'bg-accent-tint',
  },
  praise: {
    label: 'Praise',
    hint: 'A thank-you or compliment',
    icon: <ThumbsUp className="h-4 w-4 text-success" aria-hidden="true" />,
    iconBox: 'bg-success-container',
  },
  general: {
    label: 'General',
    hint: 'Anything else on your mind',
    icon: <MessageCircle className="h-4 w-4 text-on-surface-variant" aria-hidden="true" />,
    iconBox: 'bg-surface-container-high',
  },
};

const STATUS_CONFIG: Record<
  FeedbackStatus,
  { label: string; badge: string; dot: string; icon: React.ReactNode }
> = {
  open: {
    label: 'Submitted',
    badge: 'bg-surface-container-high text-on-surface-variant',
    dot: 'bg-on-surface-variant',
    icon: <Clock className="h-3 w-3" aria-hidden="true" />,
  },
  'under-review': {
    label: 'Under Review',
    badge: 'bg-accent-tint text-on-accent-tint',
    dot: 'bg-on-accent-tint',
    icon: <Clock className="h-3 w-3" aria-hidden="true" />,
  },
  'in-progress': {
    label: 'In Progress',
    badge: 'bg-warning-container text-on-warning-container',
    dot: 'bg-warning',
    icon: <Clock className="h-3 w-3" aria-hidden="true" />,
  },
  resolved: {
    label: 'Resolved',
    badge: 'bg-success-container text-on-success-container',
    dot: 'bg-success',
    icon: <CheckCircle2 className="h-3 w-3" aria-hidden="true" />,
  },
  declined: {
    label: 'Declined',
    badge: 'bg-danger-container text-on-danger-container',
    dot: 'bg-danger',
    icon: <XCircle className="h-3 w-3" aria-hidden="true" />,
  },
};

function normalizeType(value: unknown): FeedbackType {
  const type = String(value || '').toLowerCase();
  return TYPE_ORDER.includes(type as FeedbackType) ? (type as FeedbackType) : 'general';
}

function normalizeStatus(value: unknown): FeedbackStatus {
  const status = String(value || '').toLowerCase();
  if (status === 'under_review' || status === 'review') return 'under-review';
  if (status in STATUS_CONFIG) return status as FeedbackStatus;
  return 'open';
}

function formatFullDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className = '' }) => {
  const config = STATUS_CONFIG[normalizeStatus(status)];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label-sm font-label whitespace-nowrap ${config.badge} ${className}`}
    >
      {config.icon}
      {config.label}
    </span>
  );
};

const FILTER_TABS: Array<{ value: FilterType; label: string }> = [
  { value: 'all', label: 'All' },
  ...TYPE_ORDER.map((type) => ({ value: type as FilterType, label: TYPE_CONFIG[type].label })),
];

/** Animated check mark used in the success confirmation. */
const AnimatedCheck: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => (
  <svg
    viewBox="0 0 24 24"
    className="h-5 w-5 text-success"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <motion.path
      d="M5 13l4 4L19 7"
      initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.35, delay: 0.08, ease: 'easeOut' }}
    />
  </svg>
);

export const FeedbackPage: React.FC = () => {
  const { showToast } = useToast();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(true);
  const [newFeedback, setNewFeedback] = useState({
    type: 'general' as FeedbackType,
    title: '',
    description: '',
  });
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackItem | null>(null);

  const loadFeedback = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoading(true);
      setLoadError(null);
      const result = await apiClient.listMyFeedback({ limit: '50', offset: '0' });
      setFeedback(
        (result.feedback || []).map((item: any) => ({
          ...item,
          type: normalizeType(item.type),
          status: normalizeStatus(item.status),
        })),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load your feedback.');
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const handleInputChange = useCallback((field: 'title' | 'description', value: string) => {
    setNewFeedback((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitError(null);

      const title = newFeedback.title.trim();
      const description = newFeedback.description.trim();
      const nextErrors: { title?: string; description?: string } = {};

      if (!title) {
        nextErrors.title = 'Add a short title for your feedback.';
      } else if (title.length > MAX_TITLE) {
        nextErrors.title = `Title must be ${MAX_TITLE} characters or less.`;
      }

      if (!description) {
        nextErrors.description = 'Tell us a bit more in the description.';
      } else if (description.length > MAX_DESCRIPTION) {
        nextErrors.description = `Description must be ${MAX_DESCRIPTION} characters or less.`;
      }

      if (nextErrors.title || nextErrors.description) {
        setFieldErrors(nextErrors);
        showToast({
          variant: 'error',
          title: nextErrors.title || nextErrors.description || 'Please check the form.',
        });
        return;
      }

      setSubmitting(true);
      try {
        await apiClient.submitFeedback({
          type: newFeedback.type,
          title,
          description,
        });
        setNewFeedback({ type: 'general', title: '', description: '' });
        setFieldErrors({});
        setShowForm(false);
        setActiveFilter('all');

        showToast({
          variant: 'success',
          title: 'Feedback sent! 🎉',
          description: "We'll review it and get back to you.",
        });
        await loadFeedback(false);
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
    [newFeedback, showToast, loadFeedback],
  );

  const typeCounts = useMemo(() => {
    const counts: Record<FeedbackType, number> = { bug: 0, feature: 0, praise: 0, general: 0 };
    feedback.forEach((item) => {
      counts[item.type] = (counts[item.type] || 0) + 1;
    });
    return counts;
  }, [feedback]);

  const filteredFeedback = useMemo(
    () => (activeFilter === 'all' ? feedback : feedback.filter((item) => item.type === activeFilter)),
    [feedback, activeFilter],
  );

  const titleLength = newFeedback.title.length;
  const descriptionLength = newFeedback.description.length;

  if (loading) {
    return (
      <div className="min-w-0 max-w-4xl mx-auto space-y-gutter-lg pb-gutter-md">
        <PageHeading title="Feedback" subtitle="Help us make SubTrack better" />
        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-gutter-md sm:p-gutter-lg space-y-gutter-md">
          <div className="h-5 w-44 rounded-md bg-surface-container-high shimmer" />
          <div className="grid grid-cols-2 gap-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-14 rounded-xl bg-surface-container-high shimmer" />
            ))}
          </div>
          <div className="h-11 rounded-xl bg-surface-container-high shimmer" />
          <div className="h-28 rounded-xl bg-surface-container-high shimmer" />
        </div>
        <div className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-gutter-md sm:p-gutter-lg">
          <LoadingSkeleton variant="list" rows={3} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-4xl mx-auto space-y-gutter-lg pb-gutter-md">
      <PageHeading
        title="Feedback"
        subtitle="Help us make SubTrack better"
        actions={
          !showForm ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowForm(true)}
              leftIcon={<MessageCircle className="h-4 w-4" />}
              className="w-full sm:w-auto"
            >
              New Feedback
            </Button>
          ) : undefined
        }
      />

      {/* Success confirmation after submission */}
      <AnimatePresence initial={false}>
        {!showForm && (
          <motion.div
            key="success"
            role="status"
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' }}
            className="rounded-2xl border border-success/30 bg-success-container/50 p-gutter-md sm:p-gutter-lg flex flex-col sm:flex-row sm:items-center gap-gutter-md"
          >
            <motion.span
              initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={
                prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 18 }
              }
              className="w-11 h-11 rounded-full bg-success-container flex items-center justify-center shrink-0"
            >
              <AnimatedCheck reducedMotion={prefersReducedMotion} />
            </motion.span>
            <div className="min-w-0 flex-1">
              <p className="text-title-md font-title text-on-surface">Thanks! We received your feedback.</p>
              <p className="mt-1 text-body-sm text-on-surface-variant">
                We read every submission and may reach out if we need more details.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowForm(true)}
              className="w-full sm:w-auto shrink-0"
            >
              Send Another
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Submit Feedback Card */}
      <AnimatePresence initial={false}>
        {showForm && (
          <motion.section
            key="form"
            aria-labelledby="feedback-form-heading"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.24, ease: 'easeOut' }}
            className="rounded-2xl border border-outline-variant bg-surface-container-lowest p-gutter-md sm:p-gutter-lg shadow-card"
          >
            <div className="flex items-center gap-gutter-sm pb-gutter-md border-b border-outline-variant/80">
              <span className="w-9 h-9 rounded-xl bg-lime-soft flex items-center justify-center shrink-0">
                <MessageCircle className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="feedback-form-heading" className="text-title-md font-title text-on-surface">
                  Tell us what you think
                </h2>
                <p className="text-body-xs text-on-surface-variant">
                  Share a bug, an idea, or a compliment.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} noValidate className="pt-gutter-md space-y-gutter-md">
              <fieldset className="min-w-0">
                <legend className="text-label-md font-label text-on-surface mb-2">
                  Type <span className="text-danger" aria-hidden="true">*</span>
                </legend>
                <div role="radiogroup" aria-label="Feedback type" className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                  {TYPE_ORDER.map((type) => {
                    const cfg = TYPE_CONFIG[type];
                    const selected = newFeedback.type === type;
                    return (
                      <motion.label
                        key={type}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                        className={[
                          'relative flex items-center gap-2.5 min-h-[56px] min-w-0 p-2.5 pr-8 rounded-xl border cursor-pointer select-none',
                          'transition-colors duration-state-change focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary',
                          selected
                            ? 'border-primary bg-mint/45 dark:bg-accent-tint ring-1 ring-primary/20'
                            : 'border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low hover:border-outline',
                        ].join(' ')}
                      >
                        <input
                          type="radio"
                          name="feedback-type"
                          value={type}
                          checked={selected}
                          onChange={() => setNewFeedback((prev) => ({ ...prev, type }))}
                          className="sr-only"
                        />
                        <span
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${cfg.iconBox}`}
                        >
                          {cfg.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block text-body-md font-medium leading-snug break-words ${
                              selected ? 'text-on-accent-tint' : 'text-on-surface'
                            }`}
                          >
                            {cfg.label}
                          </span>
                          <span className="hidden sm:block text-body-xs text-on-surface-variant truncate">
                            {cfg.hint}
                          </span>
                        </span>
                        <motion.span
                          aria-hidden="true"
                          initial={false}
                          animate={
                            prefersReducedMotion
                              ? { opacity: selected ? 1 : 0 }
                              : { scale: selected ? 1 : 0.7, opacity: selected ? 1 : 0 }
                          }
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 420, damping: 26 }
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-accent text-on-accent flex items-center justify-center"
                        >
                          <Check className="h-3 w-3 stroke-[2.5]" />
                        </motion.span>
                      </motion.label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="feedback-title" className="text-label-md font-label text-on-surface">
                    Title <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <span
                    className={`text-body-xs tabular-nums ${
                      titleLength >= MAX_TITLE ? 'text-text-danger font-medium' : 'text-on-surface-variant'
                    }`}
                  >
                    {titleLength} / {MAX_TITLE}
                  </span>
                </div>
                <input
                  id="feedback-title"
                  type="text"
                  placeholder="What's on your mind?"
                  value={newFeedback.title}
                  onChange={(e) => handleInputChange('title', e.target.value)}
                  maxLength={MAX_TITLE}
                  aria-invalid={Boolean(fieldErrors.title) || undefined}
                  aria-describedby={fieldErrors.title ? 'feedback-title-error' : undefined}
                  className={[
                    'w-full min-h-11 rounded-xl border bg-surface-container-lowest px-3.5 text-body-md text-on-surface',
                    'placeholder:text-on-surface-variant/70 outline-none transition-colors duration-state-change',
                    fieldErrors.title
                      ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15',
                  ].join(' ')}
                />
                {fieldErrors.title && (
                  <p id="feedback-title-error" role="alert" className="mt-1.5 text-body-xs text-text-danger">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="feedback-description" className="text-label-md font-label text-on-surface">
                    Description <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <span
                    className={`text-body-xs tabular-nums ${
                      descriptionLength >= MAX_DESCRIPTION ? 'text-text-danger font-medium' : 'text-on-surface-variant'
                    }`}
                  >
                    {descriptionLength} / {MAX_DESCRIPTION}
                  </span>
                </div>
                <textarea
                  id="feedback-description"
                  placeholder="Describe the issue, idea, or compliment in detail."
                  value={newFeedback.description}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  rows={5}
                  maxLength={MAX_DESCRIPTION}
                  aria-invalid={Boolean(fieldErrors.description) || undefined}
                  aria-describedby={fieldErrors.description ? 'feedback-description-error' : undefined}
                  className={[
                    'w-full min-h-28 rounded-xl border bg-surface-container-lowest px-3.5 py-2.5 text-body-md text-on-surface',
                    'placeholder:text-on-surface-variant/70 outline-none transition-colors duration-state-change resize-y',
                    fieldErrors.description
                      ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                      : 'border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15',
                  ].join(' ')}
                />
                {fieldErrors.description && (
                  <p id="feedback-description-error" role="alert" className="mt-1.5 text-body-xs text-text-danger">
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="p-gutter-md rounded-xl bg-danger-container/40 border border-danger/30 text-on-danger-container text-body-sm break-words"
                >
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
          </motion.section>
        )}
      </AnimatePresence>

      {/* Your Feedback History */}
      <section
        aria-labelledby="feedback-history-heading"
        className="rounded-2xl border border-outline-variant bg-surface-container-lowest overflow-hidden shadow-card"
      >
        <div className="p-gutter-md sm:p-gutter-lg pb-0 space-y-gutter-md">
          <div className="flex min-w-0 items-center gap-gutter-sm">
            <span className="w-9 h-9 rounded-xl bg-mint text-on-mint flex items-center justify-center shrink-0">
              <Star className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="feedback-history-heading" className="text-title-md font-title text-on-surface">
                Your Feedback
              </h2>
              <p className="text-body-xs text-on-surface-variant">
                {feedback.length} {feedback.length === 1 ? 'submission' : 'submissions'} in total
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter feedback by type"
            className="flex flex-wrap sm:grid sm:grid-cols-5 gap-1.5 bg-surface-container-low rounded-xl p-1.5"
          >
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab.value;
              const count = tab.value === 'all' ? feedback.length : typeCounts[tab.value as FeedbackType];
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-pressed={active}
                  onClick={() => setActiveFilter(tab.value)}
                  className={[
                    'min-h-10 flex-1 sm:flex-none px-3 rounded-lg text-label-md font-label whitespace-nowrap',
                    'inline-flex items-center justify-center gap-1.5 transition-colors duration-state-change',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    active
                      ? 'bg-accent text-on-accent font-semibold shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
                  ].join(' ')}
                >
                  {tab.label}
                  <span
                    className={`text-body-xs tabular-nums ${
                      active ? 'text-on-accent/80' : 'text-on-surface-variant/85'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-gutter-md sm:p-gutter-lg">
          {loadError ? (
            <StateBanner
              variant="error"
              compact
              title="Could not load your feedback"
              description={loadError}
              actionLabel="Retry"
              onAction={() => loadFeedback(false)}
            />
          ) : filteredFeedback.length === 0 ? (
            <EmptyState
              icon={
                activeFilter === 'all' ? (
                  <RefreshCw className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
                ) : (
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${TYPE_CONFIG[activeFilter].iconBox}`}
                  >
                    {TYPE_CONFIG[activeFilter].icon}
                  </span>
                )
              }
              title={
                activeFilter === 'all'
                  ? 'No feedback yet'
                  : `No ${TYPE_CONFIG[activeFilter].label.toLowerCase()} feedback yet`
              }
              description={
                activeFilter === 'all'
                  ? 'Submit your first piece of feedback above.'
                  : `Use the ${TYPE_CONFIG[activeFilter].label.toLowerCase()} option in the form to share one.`
              }
            />
          ) : (
            <div className="space-y-gutter-sm">
              <AnimatePresence
                mode="popLayout"
                initial={prefersReducedMotion ? false : true}
              >
                {filteredFeedback.map((item, index) => {
                  const cfg = TYPE_CONFIG[item.type];
                  const hasResponse = Boolean(item.adminNotes && item.adminNotes.trim());
                  return (
                    <motion.div
                      key={item.id}
                      layout={prefersReducedMotion ? false : 'position'}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { duration: 0.2, delay: Math.min(index, 6) * 0.03, ease: 'easeOut' }
                      }
                    >
                      <motion.button
                        type="button"
                        onClick={() => setSelectedFeedback(item)}
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.995 }}
                        className="w-full min-w-0 text-left flex items-start gap-gutter-sm rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md transition-colors duration-state-change hover:border-accent hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                        aria-label={`${cfg.label}: ${item.title}, ${STATUS_CONFIG[normalizeStatus(item.status)].label}`}
                      >
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${cfg.iconBox}`}
                        >
                          {cfg.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className="min-w-0 text-body-md font-medium text-on-surface break-words">
                              {item.title}
                            </span>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-on-surface-variant mt-0.5"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block text-body-sm text-on-surface-variant line-clamp-2 break-words">
                            {item.description}
                          </span>
                          <span className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded-full bg-surface-container px-2 py-0.5 text-label-sm font-label text-on-surface-variant">
                              {cfg.label}
                            </span>
                            <StatusBadge status={item.status} />
                            {hasResponse && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent-tint px-2 py-0.5 text-label-sm font-label text-on-accent-tint">
                                <MessageSquareText className="h-3 w-3" aria-hidden="true" />
                                Team replied
                              </span>
                            )}
                            <span className="text-label-sm font-label text-on-surface-variant/80 whitespace-nowrap">
                              {formatRelativeDate(item.createdAt)}
                            </span>
                          </span>
                        </span>
                      </motion.button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </section>

      {/* Feedback detail modal */}
      <Modal
        open={Boolean(selectedFeedback)}
        onClose={() => setSelectedFeedback(null)}
        title={selectedFeedback?.title || 'Feedback details'}
        description={
          selectedFeedback
            ? `${TYPE_CONFIG[selectedFeedback.type].label} · Submitted ${formatShortDate(selectedFeedback.createdAt)}`
            : undefined
        }
        size="md"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setSelectedFeedback(null)}>
            Close
          </Button>
        }
      >
        {selectedFeedback && (
          <div className="min-w-0 space-y-gutter-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-2.5 py-1 text-label-sm font-label text-on-surface-variant">
                <span
                  className={`w-5 h-5 rounded-md flex items-center justify-center ${TYPE_CONFIG[selectedFeedback.type].iconBox}`}
                >
                  {TYPE_CONFIG[selectedFeedback.type].icon}
                </span>
                {TYPE_CONFIG[selectedFeedback.type].label}
              </span>
              <StatusBadge status={selectedFeedback.status} className="px-2.5 py-1" />
            </div>

            <div>
              <p className="mb-1.5 text-label-md font-label text-on-surface-variant">Your message</p>
              <div className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md">
                <p className="text-body-md text-on-surface whitespace-pre-wrap break-words">
                  {selectedFeedback.description}
                </p>
                <p className="mt-2 text-body-xs text-on-surface-variant">
                  Submitted {formatFullDate(selectedFeedback.createdAt)}
                </p>
              </div>
            </div>

            {selectedFeedback.adminNotes && selectedFeedback.adminNotes.trim() && (
              <div>
                <p className="mb-1.5 text-label-md font-label text-on-surface-variant">
                  Response from the SubTrack team
                </p>
                <div className="rounded-xl border border-success/30 bg-success-container/40 p-gutter-md">
                  <div className="flex items-start gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-success-container flex items-center justify-center shrink-0">
                      <MessageSquareText className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-medium text-on-surface">SubTrack team</p>
                      <p className="mt-1 text-body-md text-on-surface whitespace-pre-wrap break-words">
                        {selectedFeedback.adminNotes}
                      </p>
                      <p className="mt-2 text-body-xs text-on-surface-variant">
                        Updated {formatFullDate(selectedFeedback.updatedAt || selectedFeedback.resolvedAt)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!selectedFeedback.adminNotes?.trim() && (
              <p className="text-body-xs text-on-surface-variant">
                No team response yet. Status updates will appear here.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

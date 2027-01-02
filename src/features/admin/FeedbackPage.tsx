import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { PageWrap, StaggerGroup, listItemVariants } from '../../components/ui/Motion';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { formatRelativeDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import {
  MessageCircle,
  Lightbulb,
  AlertCircle,
  ThumbsUp,
  Star,
  Edit,
  Search,
  RefreshCw as Refresh,
} from 'lucide-react';

type FeedbackType = 'bug' | 'feature' | 'praise' | 'general';
type FeedbackStatus = 'open' | 'in-progress' | 'resolved' | 'declined';
type FeedbackPriority = 'low' | 'medium' | 'high';

interface AdminFeedback {
  id: string;
  userId: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  adminNotes: string | null;
  adminId: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; email: string };
  admin: { id: string; name: string; email: string } | null;
}

const typeConfig: Record<FeedbackType, { label: string; icon: React.ReactNode }> = {
  bug: { label: 'Bug Report', icon: <AlertCircle className="h-4 w-4" /> },
  feature: { label: 'Feature Request', icon: <Lightbulb className="h-4 w-4" /> },
  praise: { label: 'Praise / Thank You', icon: <ThumbsUp className="h-4 w-4" /> },
  general: { label: 'General Feedback', icon: <MessageCircle className="h-4 w-4" /> },
};

const statusConfig: Record<FeedbackStatus, { label: string; color: string; bg: string }> = {
  open: { label: 'Open', color: 'text-on-surface-variant', bg: 'bg-surface-container-high' },
  'in-progress': { label: 'In Progress', color: 'text-on-sky', bg: 'bg-sky' },
  resolved: { label: 'Resolved', color: 'text-on-success-container', bg: 'bg-success-container' },
  declined: { label: 'Declined', color: 'text-on-danger-container', bg: 'bg-danger-container' },
};

const priorityConfig: Record<FeedbackPriority, { label: string; color: string; bg: string }> = {
  low: { label: 'Low', color: 'text-on-surface-variant', bg: 'bg-surface-container-high' },
  medium: { label: 'Medium', color: 'text-on-warning-container', bg: 'bg-warning-container' },
  high: { label: 'High', color: 'text-on-danger-container', bg: 'bg-danger-container' },
};

export const AdminFeedbackPage: React.FC = () => {
  const { showToast } = useToast();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [feedback, setFeedback] = useState<AdminFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<FeedbackType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<FeedbackPriority | 'all'>('all');

  // Selected feedback for detail view
  const [selectedFeedback, setSelectedFeedback] = useState<AdminFeedback | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const result = await apiClient.adminListFeedback({
        status: statusFilter === 'all' ? undefined : statusFilter,
        type: typeFilter === 'all' ? undefined : typeFilter,
        priority: priorityFilter === 'all' ? undefined : priorityFilter,
        search: search || undefined,
      });
      setFeedback(result.feedback);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, priorityFilter, apiClient]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredFeedback = useMemo(() => {
    return feedback.filter((f) => {
      const matchesSearch =
        f.title.toLowerCase().includes(search.toLowerCase()) ||
        f.description.toLowerCase().includes(search.toLowerCase()) ||
        f.user.name.toLowerCase().includes(search.toLowerCase());
      const matchesType = typeFilter === 'all' || f.type === typeFilter;
      const matchesStatus = statusFilter === 'all' || f.status === statusFilter;
      const matchesPriority = priorityFilter === 'all' || f.priority === priorityFilter;
      return matchesSearch && matchesType && matchesStatus && matchesPriority;
    });
  }, [feedback, search, typeFilter, statusFilter, priorityFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<FeedbackStatus, number> = { open: 0, 'in-progress': 0, resolved: 0, declined: 0 };
    feedback.forEach((f) => {
      counts[f.status] = (counts[f.status] || 0) + 1;
    });
    return counts;
  }, [feedback]);

  const handleUpdateFeedback = async () => {
    if (!selectedFeedback) return;
    setSaving(true);
    try {
      await apiClient.adminUpdateFeedback(selectedFeedback.id, {
        status: selectedFeedback.status,
        priority: selectedFeedback.priority,
        adminNotes: adminNotes.trim() || undefined,
      });
      showToast({ variant: 'success', title: 'Feedback updated' });
      await loadData();
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to update feedback' });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectFeedback = (item: AdminFeedback) => {
    setSelectedFeedback(item);
    setAdminNotes(item.adminNotes || '');
  };

  const handleStatusChange = (status: FeedbackStatus) => {
    if (selectedFeedback) {
      setSelectedFeedback({ ...selectedFeedback, status });
    }
  };

  const handlePriorityChange = (priority: FeedbackPriority) => {
    if (selectedFeedback) {
      setSelectedFeedback({ ...selectedFeedback, priority });
    }
  };

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setAdminNotes(e.target.value);
    if (selectedFeedback) {
      setSelectedFeedback({ ...selectedFeedback, adminNotes: e.target.value });
    }
  };

  const refreshData = async () => {
    try {
      await loadData();
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to refresh.');
    }
  };

  if (loading) {
    return (
      <PageWrap className="max-w-6xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-64 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="min-w-0 max-w-6xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Feedback Management"
        subtitle="Review and manage user feedback"
        actions={
          <div className="flex items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              {statusCounts.open} open • {statusCounts['in-progress']} in progress
            </span>
          </div>
        }
      />

      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load feedback"
          description={loadError}
          actionLabel="Retry"
          onAction={refreshData}
        />
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="grid grid-cols-1 items-end gap-gutter-md sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative min-w-0 sm:col-span-2 lg:col-span-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <Input
                placeholder="Search title, description, member..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select
              label="Type"
              options={[
                { value: 'all', label: 'All Types' },
                { value: 'bug', label: 'Bug Report' },
                { value: 'feature', label: 'Feature Request' },
                { value: 'praise', label: 'Praise' },
                { value: 'general', label: 'General' },
              ]}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as FeedbackType | 'all')}
            />
            <Select
              label="Status"
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'open', label: 'Open' },
                { value: 'in-progress', label: 'In Progress' },
                { value: 'resolved', label: 'Resolved' },
                { value: 'declined', label: 'Declined' },
              ]}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as FeedbackStatus | 'all')}
            />
            <Select
              label="Priority"
              options={[
                { value: 'all', label: 'All Priorities' },
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as FeedbackPriority | 'all')}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={refreshData}
              leftIcon={<Refresh className="h-4 w-4" />}
              className="w-full justify-center"
            >
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stats summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md">
        <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-lg text-center">
          <PastelDecoration tone="mint" />
          <p className="relative text-label-sm font-label text-on-mint/85">Total Feedback</p>
          <p className="relative text-2xl font-display text-on-mint money tabular-nums mt-1">
            {filteredFeedback.length}
          </p>
        </PastelPanel>
        <PastelPanel tone="peach" className="relative overflow-hidden p-gutter-lg text-center">
          <PastelDecoration tone="peach" />
          <p className="relative text-label-sm font-label text-on-peach/85">Open</p>
          <p className="relative text-2xl font-display text-on-peach money tabular-nums mt-1">
            {statusCounts.open}
          </p>
        </PastelPanel>
        <PastelPanel tone="sky" className="relative overflow-hidden p-gutter-lg text-center">
          <PastelDecoration tone="sky" />
          <p className="relative text-label-sm font-label text-on-sky/85">In Progress</p>
          <p className="relative text-2xl font-display text-on-sky money tabular-nums mt-1">
            {statusCounts['in-progress']}
          </p>
        </PastelPanel>
        <PastelPanel tone="lavender" className="relative overflow-hidden p-gutter-lg text-center">
          <PastelDecoration tone="lavender" />
          <p className="relative text-label-sm font-label text-on-lavender/85">Resolved</p>
          <p className="relative text-2xl font-display text-on-lavender money tabular-nums mt-1">
            {statusCounts.resolved}
          </p>
        </PastelPanel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        {/* Feedback list (left, 7 columns) */}
        <div className="min-w-0 lg:col-span-7">
          <Card>
            <CardHeader>
              <span className="text-title-md font-title text-on-surface">Feedback List</span>
            </CardHeader>
            <CardContent>
              {filteredFeedback.length === 0 ? (
                !loadError && (
                  <EmptyState
                    icon={<Star className="h-5 w-5 text-on-surface-variant" />}
                    title={search ? 'No feedback found' : 'No feedback yet'}
                    description={search ? 'Try adjusting your search or filters' : 'User feedback will appear here.'}
                  />
                )
              ) : (
                <StaggerGroup respectReducedMotion className="space-y-0">
                  {filteredFeedback.map((item) => {
                    const cfg = statusConfig[item.status];
                    const tcfg = typeConfig[item.type];
                    const pcfg = priorityConfig[item.priority];
                    return (
                      <motion.div
                        key={item.id}
                        variants={listItemVariants}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selectedFeedback?.id === item.id}
                        onClick={() => handleSelectFeedback(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectFeedback(item);
                          }
                        }}
                        className={`p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary ${
                          selectedFeedback?.id === item.id ? 'bg-mint/30 border-mint-strong/30' : ''
                        }`}
                      >
                        <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between sm:gap-gutter-md">
                          <div className="flex min-w-0 flex-1 items-start gap-gutter-sm">
                            <div className="flex-shrink-0">{tcfg.icon}</div>
                            <div className="min-w-0 flex-1">
                              <p className="text-body-sm font-medium text-on-surface break-words">
                                {item.title}
                              </p>
                              <p className="text-body-xs text-on-surface-variant line-clamp-2 break-words">
                                {item.description}
                              </p>
                              <p className="text-body-xs text-on-surface-variant mt-0.5 truncate">
                                {item.user.name} • {item.user.email}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label whitespace-nowrap ${cfg.bg} ${cfg.color}`}
                            >
                              {cfg.label}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label whitespace-nowrap ${pcfg.bg} ${pcfg.color}`}
                            >
                              {pcfg.label}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </StaggerGroup>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Feedback detail + admin actions (right, 5 columns) */}
        <div className="min-w-0 lg:col-span-5 space-y-gutter-lg">
          <AnimatePresence initial={false}>
          {selectedFeedback ? (
            <motion.div
              key={selectedFeedback.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
              className="space-y-gutter-lg"
            >
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="text-title-md font-title text-on-surface">Feedback Detail</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setSelectedFeedback(null)}
                      aria-label="Close detail"
                    >
                      <AlertCircle className="h-4 w-4" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-gutter-md">
                  <div className="space-y-gutter-md">
                    <div className="flex items-start gap-gutter-sm min-w-0">
                      <div className="flex-shrink-0">{typeConfig[selectedFeedback.type].icon}</div>
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface break-words">{selectedFeedback.title}</p>
                        <p className="text-body-sm text-on-surface-variant break-words">
                          {typeConfig[selectedFeedback.type].label} • {selectedFeedback.user.name}
                        </p>
                      </div>
                    </div>
                    <div className="p-gutter-md bg-surface-container-lowest rounded-lg min-w-0">
                      <p className="text-body-sm text-on-surface whitespace-pre-wrap break-words">
                        {selectedFeedback.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-gutter-sm text-body-sm text-on-surface-variant">
                      <span className="text-label-sm font-label">Submitted:</span>
                      <span>{formatRelativeDate(selectedFeedback.createdAt)}</span>
                    </div>
                    {selectedFeedback.resolvedAt && (
                      <div className="flex items-center gap-gutter-sm text-body-sm text-on-surface-variant">
                        <span className="text-label-sm font-label">Resolved:</span>
                        <span>{formatRelativeDate(selectedFeedback.resolvedAt)}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card variant="outlined">
                <CardHeader>
                  <span className="text-title-md font-title text-on-surface">Admin Actions</span>
                </CardHeader>
                <CardContent className="space-y-gutter-md">
                  <div className="space-y-gutter-md">
                    <Select
                      label="Status"
                      options={[
                        { value: 'open', label: 'Open' },
                        { value: 'in-progress', label: 'In Progress' },
                        { value: 'resolved', label: 'Resolved' },
                        { value: 'declined', label: 'Declined' },
                      ]}
                      value={selectedFeedback.status}
                      onChange={(e) => handleStatusChange(e.target.value as FeedbackStatus)}
                    />
                    <Select
                      label="Priority"
                      options={[
                        { value: 'low', label: 'Low' },
                        { value: 'medium', label: 'Medium' },
                        { value: 'high', label: 'High' },
                      ]}
                      value={selectedFeedback.priority}
                      onChange={(e) => handlePriorityChange(e.target.value as FeedbackPriority)}
                    />
                    <Textarea
                      label="Admin Notes"
                      placeholder="Add internal notes..."
                      value={adminNotes}
                      onChange={handleNotesChange}
                      rows={4}
                    />
                    <Button
                      type="button"
                      onClick={handleUpdateFeedback}
                      loading={saving}
                      className="w-full"
                    >
                      Save Changes
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ) : (
            <motion.div
              key="empty-detail"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            >
            <Card>
              <CardContent className="py-gutter-xl text-center">
                <EmptyState
                  icon={<Edit className="h-5 w-5 text-on-surface-variant" />}
                  title="Select a feedback item"
                  description="Click on a feedback item in the list to view details and manage its status."
                />
              </CardContent>
            </Card>
            </motion.div>
          )}
          </AnimatePresence>
        </div>
      </div>
    </PageWrap>
  );
};

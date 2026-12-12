import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient, ApiError, type ApiNotification } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatRelativeTime } from '../../utils/format';

export const MemberNotificationsPage: React.FC = () => {
  const { selectedGroup, groups, refreshUnreadCount } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const isAdminView = location.pathname.startsWith('/admin');

  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isViewer = selectedGroup?.my_role === 'viewer';

  const loadNotifications = useCallback(async () => {
    if (!selectedGroup || isViewer) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listMyNotifications(selectedGroup.id);
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, isViewer]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    if (!selectedGroup) return;
    setBusyId(id);
    try {
      await apiClient.markNotificationRead(selectedGroup.id, id);
      await loadNotifications();
      await refreshUnreadCount();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to mark read',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!selectedGroup) return;
    setBusyId('all');
    try {
      await apiClient.markAllNotificationsRead(selectedGroup.id);
      await loadNotifications();
      await refreshUnreadCount();
      showToast({ variant: 'success', title: 'All notifications marked as read' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to mark all read',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading && notifications.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="Notifications" />
        <LoadingSkeleton variant="list" rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Notifications"
        description={
          isAdminView
            ? 'Group billing, member, and reminder alerts appear here.'
            : 'In-app payment reminders for your shared obligations.'
        }
        actions={
          !isViewer && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<CheckCheck className="h-4 w-4" />}
              disabled={unreadCount === 0}
              loading={busyId === 'all'}
              onClick={handleMarkAllRead}
            >
              Mark all read
            </Button>
          )
        }
      />

      {isViewer && (
        <StateBanner
          variant="info"
          title="Viewer access"
          description="Viewers do not receive personal payment reminder notifications."
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load notifications"
          description={error}
          actionLabel="Retry"
          onAction={loadNotifications}
        />
      )}

      {!isViewer &&
        (groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            description="Accept a group invitation to view your in-app notifications."
          />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="No alerts right now"
            description={
              isAdminView
                ? 'No group billing, member, or reminder alerts yet.'
                : 'In-app payment reminders from your organizer or daily schedule will appear here.'
            }
          />
        ) : (
          <ContentSection noPadding>
            <div className="divide-y divide-[#E8EBE7]">
              {notifications.map((n) => {
                const isUnread = n.read_at === null;
                return (
                  <div
                    key={n.id}
                    className={[
                      'px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3',
                      isUnread ? 'bg-[#E6F1E9]/30' : '',
                    ].join(' ')}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isUnread && (
                          <span className="h-2 w-2 rounded-full bg-[#253D32] shrink-0" />
                        )}
                        <p className="text-sm font-medium text-[#202522]">{n.title}</p>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F6F7F5] border border-[#E8EBE7] text-[#59615B]">
                          In-app notification
                        </span>
                      </div>
                      <p className="text-xs text-[#59615B] leading-relaxed">{n.body}</p>
                      {n.obligation_id && (
                        <Link
                          to={`/member/home?obligation=${n.obligation_id}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#253D32] hover:underline pt-0.5"
                        >
                          View obligation <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                      <span className="text-xs text-[#59615B] whitespace-nowrap">
                        {formatRelativeTime(n.created_at)}
                      </span>
                      {isUnread && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busyId === n.id}
                          onClick={() => handleMarkRead(n.id)}
                        >
                          Mark read
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </ContentSection>
        ))}
    </div>
  );
};

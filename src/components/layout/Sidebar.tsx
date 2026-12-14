import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/domain';

export interface NavItem {
  to: string;
  label: string;
  icon: string;
}

export const adminNavItems: NavItem[] = [
  { to: '/admin/overview', label: 'Overview', icon: 'dashboard' },
  { to: '/admin/members', label: 'Members', icon: 'groups' },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: 'autorenew' },
  { to: '/admin/billing', label: 'Billing', icon: 'receipt_long' },
  { to: '/admin/payments', label: 'Payments', icon: 'payments' },
  { to: '/admin/reminders', label: 'Reminders', icon: 'notifications' },
  { to: '/admin/activity', label: 'Activity', icon: 'history' },
  { to: '/admin/reports', label: 'Reports', icon: 'table_chart' },
  { to: '/admin/settings', label: 'Settings', icon: 'settings' },
];

export const memberNavItems: NavItem[] = [
  { to: '/member/home', label: 'Home', icon: 'home' },
  { to: '/member/subscriptions', label: 'Plans', icon: 'autorenew' },
  { to: '/member/splits', label: 'Splits', icon: 'call_split' },
  { to: '/member/payments', label: 'Payments', icon: 'payments' },
  { to: '/member/notifications', label: 'Notifications', icon: 'notifications' },
  { to: '/member/profile', label: 'Profile', icon: 'person' },
];

interface SidebarProps {
  role: UserRole;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  role,
  collapsed = false,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const { unreadNotificationsCount } = useAuth();
  const isAdmin = role === 'admin';
  const items = isAdmin ? adminNavItems : memberNavItems;

  const navContent = (
    <div
      className={[
        'flex flex-col h-full border-r',
        isAdmin
          ? 'bg-surface-container-lowest border-outline-variant'
          : 'bg-surface-container-lowest border-outline-variant',
      ].join(' ')}
    >
      <div
        className={[
          'h-14 px-gutter-sm flex items-center justify-between border-b border-outline-variant',
        ].join(' ')}
      >
        <div className="flex items-center gap-gutter-sm min-w-0">
          <div
            className={[
              'w-8 h-8 rounded bg-primary flex items-center justify-center shrink-0',
            ].join(' ')}
          >
            <span className="w-3 h-3 rounded-sm bg-accent block" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <span
                className={[
                  'text-title-md font-title block leading-none text-on-surface',
                ].join(' ')}
              >
                SubTrack
              </span>
              <span
                className={[
                  'text-label-md font-label block mt-0.5 truncate text-on-surface-variant',
                ].join(' ')}
              >
                {isAdmin ? 'Admin console' : 'Shared expenses. Sorted.'}
              </span>
            </div>
          )}
        </div>
        {mobileOpen && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className={[
              'p-gutter-xs rounded-md lg:hidden cursor-pointer text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors duration-state-change',
            ].join(' ')}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        )}
      </div>

      <nav className="flex-1 px-gutter-sm py-gutter-md space-y-gutter-xs overflow-y-auto" aria-label="Primary">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              [
                'flex items-center gap-gutter-sm px-gutter-sm h-10 rounded-md text-label-lg font-label transition-colors duration-state-change',
                collapsed ? 'justify-center' : '',
                isActive
                  ? 'bg-accent text-on-accent'
                  : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface',
              ].join(' ')
            }
            title={collapsed ? item.label : undefined}
          >
            <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
              {item.icon}
            </span>
            {!collapsed && <span className="truncate flex-1">{item.label}</span>}
            {!collapsed && item.to === '/member/notifications' && unreadNotificationsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-gutter-xs rounded-full bg-accent text-on-accent tabular-nums">
                <span className="text-label-md font-label">{unreadNotificationsCount}</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {!collapsed && (
        <div
          className={[
            'p-gutter-md border-t border-outline-variant',
          ].join(' ')}
        >
          <p
            className={[
              'text-label-sm font-label leading-relaxed text-on-surface-variant',
            ].join(' ')}
          >
            Shared subscriptions, without the awkward reminders.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet persistent sidebar */}
      <aside
        className={[
          'hidden lg:flex shrink-0 transition-all duration-150 min-h-screen',
          collapsed ? 'w-16' : 'w-60',
        ].join(' ')}
      >
        <div className="sticky top-0 h-screen flex flex-col">{navContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-primary/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 h-full shadow-xl">{navContent}</div>
        </div>
      )}
    </>
  );
};
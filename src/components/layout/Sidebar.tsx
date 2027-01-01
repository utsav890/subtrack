import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../types/domain';
import { AnimatePresence, motion } from 'framer-motion';
import { slideInRight } from '../motion/MotionPrimitives';

export interface NavItem {
  to: string;
  label: string;
  icon: string;
}

export const adminNavItems: NavItem[] = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/admin/users', label: 'Users', icon: 'groups' },
  { to: '/admin/groups', label: 'Groups', icon: 'folder_shared' },
  { to: '/admin/expenses', label: 'Expenses', icon: 'receipt_long' },
  { to: '/admin/settlements', label: 'Settlements', icon: 'payments' },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: 'subscriptions' },
  { to: '/admin/feedback', label: 'Feedback', icon: 'feedback' },
  { to: '/admin/settings', label: 'Settings', icon: 'settings' },
];

export const memberNavItems: NavItem[] = [
  { to: '/member/home', label: 'Home', icon: 'home' },
  { to: '/member/groups', label: 'Groups', icon: 'folder_shared' },
  { to: '/member/trips', label: 'Trips', icon: 'luggage' },
  { to: '/member/personal', label: 'Personal', icon: 'account_balance_wallet' },
  { to: '/member/subscriptions', label: 'Subscriptions', icon: 'subscriptions' },
  { to: '/member/wrapped', label: 'Wrapped', icon: 'auto_awesome' },
  { to: '/member/activity', label: 'Activity', icon: 'history' },
  { to: '/member/profile', label: 'Profile', icon: 'person' },
  { to: '/member/feedback', label: 'Feedback', icon: 'feedback' },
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
  const { unreadNotificationsCount, isSuperAdmin } = useAuth();
  const location = useLocation();
  const isMemberRoute = location.pathname.startsWith('/member/');
  // On member routes, always show member nav items regardless of role
  const showAdminNav = !isMemberRoute && (isSuperAdmin || role === 'admin');
  const items = showAdminNav ? adminNavItems : memberNavItems;
  const isAdmin = showAdminNav;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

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
            <span className="text-[10px] font-bold text-on-primary">S</span>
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
              'inline-flex h-11 w-11 items-center justify-center rounded-md lg:hidden cursor-pointer text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors duration-state-change',
            ].join(' ')}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        )}
      </div>

      <nav className="flex-1 px-gutter-sm py-gutter-md space-y-gutter-xs overflow-y-auto overscroll-contain" aria-label="Primary">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              [
                'flex items-center gap-gutter-sm px-gutter-sm min-h-11 lg:h-10 lg:min-h-0 rounded-md text-label-lg font-label transition-colors duration-state-change',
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
            {!collapsed && item.to === '/member/activity' && unreadNotificationsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-gutter-xs rounded-full bg-accent text-on-accent tabular-nums">
                <span className="text-label-md font-label">{unreadNotificationsCount}</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {!collapsed && (
        <>
          {showAdminNav === false && isSuperAdmin && (
            <div className="p-gutter-md border-t border-outline-variant border-b border-outline-variant mb-gutter-md">
              <a
                href="/admin/dashboard"
                className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded-md text-label-lg font-label transition-colors hover:bg-surface-container hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                  login
                </span>
                <span className="truncate flex-1">Back to Admin</span>
              </a>
            </div>
          )}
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
              Private group expenses, simply split.
            </p>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet persistent sidebar */}
      <aside
        className={[
          'hidden lg:flex shrink-0 transition-[width] duration-150 min-h-screen',
          collapsed ? 'w-16' : 'w-60',
        ].join(' ')}
      >
        <div className="sticky top-0 h-screen flex flex-col">{navContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            key="mobile-nav"
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/35"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial="hidden"
              animate="visible"
              exit="exit"
              variants={slideInRight}
              className="relative z-10 w-64 h-full shadow-popover"
            >
              {navContent}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
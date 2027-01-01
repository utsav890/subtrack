import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { History, Home, UsersRound, MessageCircle, Luggage } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { StateBanner } from '../ui/StateBanner';
import { motion } from 'framer-motion';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, error, reloadData, clearError } = useAppState();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const groupsContextActive =
    location.pathname.startsWith('/member/groups')
    || location.pathname.startsWith('/member/expenses')
    || location.pathname === '/member/settlements';

  return (
    <div className="min-h-[100dvh] flex bg-surface text-on-surface">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Sidebar
        role={role}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <AppHeader
          onOpenMobileNav={() => setMobileOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={[
            'main-content flex-1 w-full max-w-5xl mx-auto px-gutter-md pt-gutter-md outline-none lg:px-gutter-xl lg:py-gutter-xl lg:pb-gutter-xl',
            role === 'member'
              ? 'pb-[calc(5rem+env(safe-area-inset-bottom))]'
              : 'pb-gutter-lg',
          ].join(' ')}
        >
          {error && (
            <div className="mb-gutter-lg">
              <StateBanner
                variant="error"
                title="Something went wrong"
                description={error}
                actionLabel="Retry"
                onAction={() => {
                  clearError();
                  reloadData();
                }}
              />
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation for Member experience */}
      {role === 'member' && (
        <>
          <div className="member-bottom-nav fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest border-t border-outline-variant px-gutter-sm h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] lg:hidden">
              <nav
                aria-label="Member mobile navigation"
                className="flex flex-row justify-around items-center h-full gap-1 w-full"
              >
                {[
                  { to: '/member/home', label: 'Home', Icon: Home, extraActive: false },
                  { to: '/member/groups', label: 'Groups', Icon: UsersRound, extraActive: groupsContextActive },
                  { to: '/member/trips', label: 'Trips', Icon: Luggage, extraActive: false },
                  { to: '/member/activity', label: 'Activity', Icon: History, extraActive: false },
                  { to: '/member/feedback', label: 'Feedback', Icon: MessageCircle, extraActive: false },
                ].map(({ to, label, Icon, extraActive }) => (
                  <NavLink
                    key={to}
                    to={to}
                    aria-current={extraActive ? 'page' : undefined}
                    className={({ isActive }) => {
                      const active = isActive || extraActive;
                      return [
                        'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-0.5 text-label-md font-label transition-colors',
                        active ? 'text-on-surface font-semibold' : 'text-on-surface-variant',
                      ].join(' ');
                    }}
                  >
                    {({ isActive }) => {
                      const active = isActive || extraActive;
                      return (
                        <>
                          <span
                            className={[
                              'relative inline-flex items-center justify-center px-3.5 py-1 rounded-full',
                              active ? 'text-on-accent' : 'text-inherit',
                            ].join(' ')}
                          >
                            {active && (
                              <motion.span
                                layoutId="member-mobile-nav-active"
                                className="absolute inset-0 rounded-full bg-accent"
                                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                                aria-hidden="true"
                              />
                            )}
                            <Icon className="relative h-5 w-5" aria-hidden="true" />
                          </span>
                          <span>{label}</span>
                        </>
                      );
                    }}
                  </NavLink>
                ))}
              </nav>
          </div>
        </>
      )}
    </div>
  );
};
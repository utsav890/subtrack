import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { History, Home, UserRound, UsersRound, MessageCircle } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { StateBanner } from '../ui/StateBanner';
import { AnimatePresence, motion } from 'framer-motion';
import { slideInRight } from '../motion/MotionPrimitives';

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
          className={[
            'main-content flex-1 w-full max-w-5xl mx-auto px-gutter-md pt-gutter-md pb-[calc(5rem+env(safe-area-inset-bottom))] lg:px-gutter-xl lg:py-gutter-xl lg:pb-gutter-xl',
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
          <AnimatePresence mode="wait">
            <motion.div
              initial="hidden"
              animate="visible"
              exit="exit"
              variants={slideInRight}
              className="member-bottom-nav fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest border-t border-outline-variant px-gutter-sm h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
              <nav
                aria-label="Member mobile navigation"
                className="flex flex-row justify-around items-center h-full gap-1 w-full"
              >
                <NavLink
                  to="/member/home"
                  className={({ isActive }) =>
                    [
                      'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                      isActive ? 'text-on-surface' : 'text-on-surface-variant',
                    ].join(' ')
                  }
                >
                  <>
                    <Home className="h-5 w-5" aria-hidden="true" />
                    <span>Home</span>
                  </>
                </NavLink>
                <NavLink
                  to="/member/groups"
                  aria-current={groupsContextActive ? 'page' : undefined}
                  className={({ isActive }) =>
                    [
                      'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                      isActive || groupsContextActive ? 'text-on-surface' : 'text-on-surface-variant',
                    ].join(' ')
                  }
                >
                  <UsersRound className="h-5 w-5" aria-hidden="true" />
                  <span>Groups</span>
                </NavLink>
                <NavLink
                  to="/member/activity"
                  className={({ isActive }) =>
                    [
                      'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                      isActive ? 'text-on-surface' : 'text-on-surface-variant',
                    ].join(' ')
                  }
                >
                  <History className="h-5 w-5" aria-hidden="true" />
                  <span>Activity</span>
                </NavLink>
                <NavLink
                  to="/member/profile"
                  className={({ isActive }) =>
                    [
                      'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                      isActive ? 'text-on-surface' : 'text-on-surface-variant',
                    ].join(' ')
                  }
                >
                  <UserRound className="h-5 w-5" aria-hidden="true" />
                  <span>Profile</span>
                </NavLink>
                <NavLink
                  to="/member/feedback"
                  className={({ isActive }) =>
                    [
                      'flex-1 flex min-h-11 h-full flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                      isActive ? 'text-on-surface' : 'text-on-surface-variant',
                    ].join(' ')
                  }
                >
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  <span>Feedback</span>
                </NavLink>
              </nav>
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </div>
  );
};
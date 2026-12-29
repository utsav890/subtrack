import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { History, Home, UserRound, UsersRound, MessageCircle, type LucideIcon } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { StateBanner } from '../ui/StateBanner';
import { AnimatePresence, motion } from 'motion/react';
import { slideInRight } from '../motion/MotionPrimitives';

interface MemberTab {
  to: string;
  label: string;
  icon: LucideIcon;
}

const memberTabs: MemberTab[] = [
  { to: '/member/home', label: 'Home', icon: Home },
  { to: '/member/groups', label: 'Groups', icon: UsersRound },
  { to: '/member/activity', label: 'Activity', icon: History },
  { to: '/member/profile', label: 'Profile', icon: UserRound },
  { to: '/member/feedback', label: 'Feedback', icon: MessageCircle },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, error, reloadData, clearError } = useAppState();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const groupsContextActive =
    location.pathname.startsWith('/member/groups')
    || location.pathname.startsWith('/member/expenses')
    || location.pathname === '/member/settlements';

  const isTabActive = (to: string, routerActive: boolean) =>
    routerActive || (to === '/member/groups' && groupsContextActive);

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
              className="member-bottom-nav fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest/95 backdrop-blur border-t border-outline-variant px-gutter-xs shadow-[0_-4px_16px_rgba(0,0,0,0.06)] h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
              <nav
                aria-label="Member mobile navigation"
                className="flex flex-row justify-around items-stretch h-full gap-0.5 w-full max-w-lg mx-auto"
              >
                {memberTabs.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) => {
                      const active = isTabActive(to, isActive);
                      return [
                        'flex-1 flex min-w-0 min-h-11 h-full flex-col items-center justify-center gap-0.5 px-1 text-label-sm font-label transition-colors duration-state-change focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary rounded-lg',
                        active ? 'text-on-surface' : 'text-on-surface-variant hover:text-on-surface',
                      ].join(' ');
                    }}
                  >
                    {({ isActive }) => {
                      const active = isTabActive(to, isActive);
                      return (
                        <>
                          <span
                            className={[
                              'flex items-center justify-center h-7 w-12 rounded-full transition-colors duration-state-change',
                              active ? 'bg-accent text-on-accent' : 'bg-transparent',
                            ].join(' ')}
                          >
                            <Icon
                              className="h-[18px] w-[18px]"
                              strokeWidth={active ? 2.2 : 1.8}
                              aria-hidden="true"
                            />
                          </span>
                          <span className={`truncate max-w-full ${active ? 'font-semibold' : ''}`}>
                            {label}
                          </span>
                        </>
                      );
                    }}
                  </NavLink>
                ))}
              </nav>
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </div>
  );
};

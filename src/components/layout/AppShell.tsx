import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { AppHeader } from './AppHeader';
import { Sidebar } from './Sidebar';
import { StateBanner } from '../ui/StateBanner';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, error, reloadData, clearError } = useAppState();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-surface text-on-surface">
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
            'flex-1 w-full max-w-5xl mx-auto px-gutter-xl py-gutter-xl',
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
                  reloadData(false);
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
          <div className="fixed bottom-20 right-4 z-30 lg:hidden">
            <button
              type="button"
              className="w-14 h-14 rounded-full bg-accent text-on-accent border border-outline-variant shadow-sm flex items-center justify-center"
            >
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">add</span>
              <span className="visually-hidden">Create subscription or split</span>
            </button>
          </div>

          <nav
            aria-label="Member mobile navigation"
            className="fixed bottom-0 inset-x-0 z-20 bg-surface-container-lowest border-t border-outline-variant px-gutter-sm h-16 grid grid-cols-5 items-center lg:hidden"
          >
            <NavLink
              to="/member/home"
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                  isActive ? 'text-on-surface' : 'text-on-surface-variant',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    {isActive ? 'home' : 'home_outline'}
                  </span>
                  <span>Home</span>
                </>
              )}
            </NavLink>
            <NavLink
              to="/member/subscriptions"
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                  isActive ? 'text-on-surface' : 'text-on-surface-variant',
                ].join(' ')
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">autorenew</span>
              <span>Plans</span>
            </NavLink>
            <NavLink
              to="/member/splits"
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                  isActive ? 'text-on-surface' : 'text-on-surface-variant',
                ].join(' ')
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">call_split</span>
              <span>Splits</span>
            </NavLink>
            <NavLink
              to="/member/payments"
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                  isActive ? 'text-on-surface' : 'text-on-surface-variant',
                ].join(' ')
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">receipt_long</span>
              <span>Activity</span>
            </NavLink>
            <NavLink
              to="/member/profile"
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-gutter-xs text-label-md font-label transition-colors',
                  isActive ? 'text-on-surface' : 'text-on-surface-variant',
                ].join(' ')
              }
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">person</span>
              <span>Profile</span>
            </NavLink>
          </nav>
        </>
      )}
    </div>
  );
};
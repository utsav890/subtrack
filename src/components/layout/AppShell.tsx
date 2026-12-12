import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { AppHeader } from './AppHeader';
import { Sidebar, memberNavItems } from './Sidebar';
import { StateBanner } from '../ui/StateBanner';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, error, reloadData, clearError } = useAppState();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#FFFFFF] text-[#202522]">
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
            'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7',
            role === 'member' ? 'pb-24 md:pb-8' : 'pb-8',
          ].join(' ')}
        >
          {error && (
            <div className="mb-5">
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
        <nav
          aria-label="Member mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E8EBE7] px-2 py-1.5 flex items-center justify-around"
        >
          {memberNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-medium min-w-[56px] transition-colors',
                  isActive ? 'text-[#253D32] bg-[#E6F1E9]/70' : 'text-[#59615B]',
                ].join(' ')
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
};

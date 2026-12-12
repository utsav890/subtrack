import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Users,
  Layers,
  Receipt,
  CreditCard,
  Bell,
  Activity,
  FileSpreadsheet,
  Settings,
  Home,
  User,
  X,
} from 'lucide-react';
import type { UserRole } from '../../types/domain';

export interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export const adminNavItems: NavItem[] = [
  { to: '/admin/overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
  { to: '/admin/members', label: 'Members', icon: <Users className="h-4 w-4" /> },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: <Layers className="h-4 w-4" /> },
  { to: '/admin/billing', label: 'Billing', icon: <Receipt className="h-4 w-4" /> },
  { to: '/admin/payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" /> },
  { to: '/admin/reminders', label: 'Reminders', icon: <Bell className="h-4 w-4" /> },
  { to: '/admin/activity', label: 'Activity', icon: <Activity className="h-4 w-4" /> },
  { to: '/admin/reports', label: 'Reports', icon: <FileSpreadsheet className="h-4 w-4" /> },
  { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

export const memberNavItems: NavItem[] = [
  { to: '/member/home', label: 'Home', icon: <Home className="h-4 w-4" /> },
  { to: '/member/subscriptions', label: 'Subscriptions', icon: <Layers className="h-4 w-4" /> },
  { to: '/member/payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" /> },
  { to: '/member/notifications', label: 'Alerts', icon: <Bell className="h-4 w-4" /> },
  { to: '/member/profile', label: 'Profile', icon: <User className="h-4 w-4" /> },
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
  const items = role === 'admin' ? adminNavItems : memberNavItems;

  const navContent = (
    <div className="flex flex-col h-full bg-[#F6F7F5] border-r border-[#E8EBE7]">
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E8EBE7]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-7 w-7 rounded-lg bg-[#253D32] text-white flex items-center justify-center text-xs font-semibold shrink-0 font-display">
            ST
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <span className="text-sm font-semibold text-[#202522] font-display block leading-none">
                SubTrack
              </span>
              <span className="text-[11px] text-[#59615B] block mt-0.5 truncate">
                {role === 'admin' ? 'Organizer view' : 'Member view'}
              </span>
            </div>
          )}
        </div>
        {mobileOpen && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="p-1.5 rounded-lg text-[#59615B] hover:text-[#202522] hover:bg-white lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto" aria-label="Primary">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              [
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150',
                collapsed ? 'justify-center px-2' : '',
                isActive
                  ? 'bg-[#E6F1E9] text-[#253D32]'
                  : 'text-[#59615B] hover:text-[#202522] hover:bg-white/70',
              ].join(' ')
            }
            title={collapsed ? item.label : undefined}
          >
            <span className="shrink-0">{item.icon}</span>
            {!collapsed && <span className="truncate flex-1">{item.label}</span>}
            {!collapsed && item.to === '/member/notifications' && unreadNotificationsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#253D32] text-white text-[10px] font-semibold">
                {unreadNotificationsCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {!collapsed && (
        <div className="p-3 border-t border-[#E8EBE7]">
          <p className="text-[11px] text-[#59615B] leading-relaxed">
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
          'hidden md:block shrink-0 transition-all duration-150',
          collapsed ? 'w-16' : 'w-56',
        ].join(' ')}
      >
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-[#202522]/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 h-full shadow-xl">{navContent}</div>
        </div>
      )}
    </>
  );
};

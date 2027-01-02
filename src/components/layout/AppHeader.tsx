import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Menu, Moon, Sun } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../ui/Avatar';
import { getSystemPrefersDark, resolveThemePreference } from '../../utils/theme';
import { formatDisplayText } from '../../utils/format';
import { NotificationBell } from './NotificationBell';

interface AppHeaderProps {
  onOpenMobileNav: () => void;
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onOpenMobileNav,
  sidebarCollapsed,
  onToggleCollapse,
}) => {
  const { user, updateThemePreference } = useAuth();
  const { showToast } = useToast();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [savingTheme, setSavingTheme] = useState(false);

  const resolvedTheme = resolveThemePreference(user?.themePreference, getSystemPrefersDark());
  const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';

  const handleToggleTheme = async () => {
    if (!user || savingTheme) return;
    setSavingTheme(true);
    try {
      await updateThemePreference(nextTheme);
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Theme preference not saved',
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      // Always re-enable the button after the save completes
      setSavingTheme(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 h-[calc(4rem+env(safe-area-inset-top))] bg-surface-container-lowest/95 backdrop-blur border-b border-outline-variant px-gutter-md pt-[env(safe-area-inset-top)] sm:px-gutter-xl flex items-center justify-between">
      <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden inline-flex items-center justify-center shrink-0 min-h-11 min-w-11 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span className="visually-hidden">Open navigation</span>
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex shrink-0 min-h-11 min-w-11 items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          )}
          <span className="visually-hidden">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
        </button>
      </div>

      <div className="flex items-center gap-gutter-sm shrink-0">
        {user && <NotificationBell />}
        {user && (
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-on-surface-variant transition-colors duration-150 hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed"
            onClick={handleToggleTheme}
            aria-label={`Switch to ${nextTheme} theme`}
            aria-pressed={resolvedTheme === 'dark'}
            title={`Switch to ${nextTheme} theme`}
            disabled={savingTheme}
          >
            {savingTheme ? (
              <span className="relative flex h-5 w-5 items-center justify-center">
                <svg className={`${prefersReducedMotion ? '' : 'animate-spin'} h-4 w-4 text-on-surface-variant`} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              </span>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={resolvedTheme}
                  initial={prefersReducedMotion ? false : { opacity: 0, rotate: -12, scale: 0.9 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, rotate: 12, scale: 0.9 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
                >
                  {resolvedTheme === 'dark' ? (
                    <Sun className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Moon className="h-5 w-5" aria-hidden="true" />
                  )}
                </motion.span>
              </AnimatePresence>
            )}
          </button>
        )}
        {user && (
          <Link
            to="/member/profile"
            aria-label="Open profile"
            title="Profile"
            className="flex items-center gap-gutter-sm min-h-11 min-w-11 justify-center rounded-full px-1.5 hover:bg-surface-container transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Avatar name={user.name} src={user.avatar} size="md" />
            <span className="hidden sm:inline text-label-lg font-label text-on-surface pr-1.5">
              {formatDisplayText(user.name)}
            </span>
          </Link>
        )}
      </div>
    </header>
  );
};
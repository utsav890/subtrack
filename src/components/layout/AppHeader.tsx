import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/Avatar';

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
  const { user, logout, updateThemePreference } = useAuth();
  const { showToast } = useToast();
  const [savingTheme, setSavingTheme] = useState(false);

  const handleToggleTheme = async () => {
    if (!user || savingTheme) return;
    setSavingTheme(true);
    try {
      await updateThemePreference(user.themePreference === 'dark' ? 'light' : 'dark');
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

  const handleLogout = async () => {
    await logout();
    showToast({ variant: 'success', title: 'Signed out successfully' });
  };

  return (
    <header className="sticky top-0 z-30 h-[calc(4rem+env(safe-area-inset-top))] bg-surface-container-lowest/95 backdrop-blur border-b border-outline-variant px-gutter-md pt-[env(safe-area-inset-top)] sm:px-gutter-xl flex items-center justify-between">
      <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden shrink-0 min-h-11 min-w-11 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">menu</span>
          <span className="visually-hidden">Open navigation</span>
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex shrink-0 p-gutter-xs rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
            {sidebarCollapsed ? 'chevron_right' : 'chevron_left'}
          </span>
          <span className="visually-hidden">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
        </button>
      </div>

      <div className="flex items-center gap-gutter-sm shrink-0">
        {user && (
          <Button
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11 relative"
            onClick={handleToggleTheme}
            aria-label={`Switch to ${user.themePreference === 'dark' ? 'light' : 'dark'} theme`}
            aria-pressed={user.themePreference === 'dark'}
            title={`Switch to ${user.themePreference === 'dark' ? 'light' : 'dark'} theme`}
          >
            {savingTheme ? (
              <span className="relative flex h-5 w-5 items-center justify-center">
                <svg className="animate-spin h-4 w-4 text-on-surface-variant" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              </span>
            ) : user.themePreference === 'dark' ? (
              <Sun className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        )}
        {user && (
          <div className="flex items-center gap-gutter-sm">
            <Avatar name={user.name} size="sm" />
            <span className="hidden sm:inline text-label-lg font-label text-on-surface">
              {user.name}
            </span>
          </div>
        )}

        <Button
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          onClick={handleLogout}
          title="Sign out"
          aria-label="Sign out"
        >
          <span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">logout</span>
          <span className="visually-hidden">Sign out</span>
        </Button>
      </div>
    </header>
  );
};
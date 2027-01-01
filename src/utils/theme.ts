import type { ThemePreference } from '../types/domain';

export type ResolvedTheme = 'light' | 'dark';

export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(SYSTEM_DARK_QUERY).matches;
}

export function resolveThemePreference(
  preference: ThemePreference | null | undefined,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'dark') return 'dark';
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return 'light';
}

const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#F6F6F2',
  dark: '#171923',
};

export function applyDocumentTheme(theme: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.dataset.theme = 'dark';
  } else {
    delete document.documentElement.dataset.theme;
  }
  // Keep the browser status bar color in step with the page background.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
}

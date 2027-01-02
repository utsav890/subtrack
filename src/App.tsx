import React, { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Compass, WifiOff } from 'lucide-react';
import { MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { memberPageVariants, pageVariants } from './components/ui/Motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { ToastProvider } from './context/ToastContext';
import { MaintenanceScreen } from './components/ui/MaintenanceScreen';
import { ToastContainer } from './components/ui/Toast';
import { UpdateNotification } from './components/ui/UpdateNotification';
import { EmptyState } from './components/ui/EmptyState';
import { AppLoader, PageLoadingFallback } from './components/ui/AppLoader';
import { Button } from './components/ui/Button';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { useToast } from './context/ToastContext';
import { apiClient } from './services/apiClient';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { dismissBootSplash } from './lib/bootSplash';
import {
  SYSTEM_DARK_QUERY,
  applyDocumentTheme,
  getSystemPrefersDark,
  resolveThemePreference,
} from './utils/theme';

// Auth pages
const LoginPage = lazyWithRetry(() =>
  import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const ForgotPasswordPage = lazyWithRetry(() =>
  import('./features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazyWithRetry(() =>
  import('./features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const RegisterPage = lazyWithRetry(() =>
  import('./features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);

// Member pages
const MemberDashboardPage = lazyWithRetry(() =>
  import('./features/member/MemberDashboardPage').then((m) => ({ default: m.MemberDashboardPage }))
);
const MemberGroupsPage = lazyWithRetry(() =>
  import('./features/member/MemberGroupsPage').then((m) => ({ default: m.MemberGroupsPage }))
);
const MemberGroupDetailPage = lazyWithRetry(() =>
  import('./features/member/MemberGroupDetailPage').then((m) => ({ default: m.MemberGroupDetailPage }))
);
const AddGroupMemberPage = lazyWithRetry(() =>
  import('./features/member/AddGroupMemberPage').then((m) => ({ default: m.AddGroupMemberPage }))
);
const AddExpensePage = lazyWithRetry(() =>
  import('./features/member/AddExpensePage').then((m) => ({ default: m.AddExpensePage }))
);
const ExpenseDetailPage = lazyWithRetry(() =>
  import('./features/member/ExpenseDetailPage').then((m) => ({ default: m.ExpenseDetailPage }))
);
const SettlementPage = lazyWithRetry(() =>
  import('./features/member/SettlementPage').then((m) => ({ default: m.SettlementPage }))
);
const FeedbackPage = lazyWithRetry(() =>
  import('./features/member/FeedbackPage').then((m) => ({ default: m.FeedbackPage }))
);
const TransactionHistoryPage = lazyWithRetry(() =>
  import('./features/member/TransactionHistoryPage').then((m) => ({ default: m.TransactionHistoryPage }))
);
const NotificationCentrePage = lazyWithRetry(() =>
  import('./features/member/NotificationCentrePage').then((m) => ({ default: m.NotificationCentrePage }))
);
const MemberProfilePage = lazyWithRetry(() =>
  import('./features/member/MemberProfilePage').then((m) => ({ default: m.MemberProfilePage }))
);
const PersonalExpensesPage = lazyWithRetry(() =>
  import('./features/member/PersonalExpensesPage').then((m) => ({ default: m.PersonalExpensesPage }))
);
const MonthlyWrappedPage = lazyWithRetry(() =>
  import('./features/wrapped/MonthlyWrappedPage').then((m) => ({ default: m.MonthlyWrappedPage }))
);
const SubscriptionsPage = lazyWithRetry(() =>
  import('./features/member/SubscriptionsPage').then((m) => ({ default: m.SubscriptionsPage }))
);
const TripsPage = lazyWithRetry(() =>
  import('./features/trips/TripsPage').then((m) => ({ default: m.TripsPage }))
);
const TripDetailPage = lazyWithRetry(() =>
  import('./features/trips/TripDetailPage').then((m) => ({ default: m.TripDetailPage }))
);
const AdminSettlementsPage = lazyWithRetry(() =>
  import('./features/admin/SettlementsPage').then((m) => ({ default: m.AdminSettlementsPage }))
);
const AdminFeedbackPage = lazyWithRetry(() =>
  import('./features/admin/FeedbackPage').then((m) => ({ default: m.AdminFeedbackPage }))
);
const AdminSubscriptionsPage = lazyWithRetry(() =>
  import('./features/admin/AdminSubscriptionsPage').then((m) => ({ default: m.AdminSubscriptionsPage }))
);

// Redirects "/member/add-expense" to the user's first group's add-expense page,
// or to the groups list when the user has no groups.
const AddExpenseRedirect: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  useEffect(() => {
    let active = true;
    apiClient
      .listGroups()
      .then((groups) => {
        if (!active) return;
        if (groups.length > 0) {
          navigate(`/member/groups/${groups[0].id}/add-expense`);
        } else {
          showToast({
            variant: 'info',
            title: 'Create or join a group first',
            description: 'Add an expense only after you have a group.',
          });
          navigate('/member/groups');
        }
      })
      .catch(() => {
        if (active) navigate('/member/groups');
      });
    return () => {
      active = false;
    };
  }, [navigate, showToast]);
  return null;
};

// Admin pages
const AdminDashboardPage = lazyWithRetry(() =>
  import('./features/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminUsersPage = lazyWithRetry(() =>
  import('./features/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminGroupsPage = lazyWithRetry(() =>
  import('./features/admin/AdminGroupsPage').then((m) => ({ default: m.AdminGroupsPage }))
);
const AdminExpensesPage = lazyWithRetry(() =>
  import('./features/admin/AdminExpensesPage').then((m) => ({ default: m.AdminExpensesPage }))
);
const AdminSettingsPage = lazyWithRetry(() =>
  import('./features/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

const RouteRoleSync: React.FC = () => {
  const location = useLocation();
  const { role, setRole } = useAppState();

  useEffect(() => {
    if (location.pathname.startsWith('/member') && role !== 'member') {
      setRole('member');
    } else if (location.pathname.startsWith('/admin') && role !== 'admin') {
      setRole('admin');
    }
  }, [location.pathname, role, setRole]);

  return null;
};

// Start each new page at the top so the user never lands mid-scroll.
const RouteScrollReset: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    if (window.scrollX === 0 && window.scrollY === 0) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);

  return null;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <AppLoader variant="fullscreen" label="Checking your session…" />;
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSuperAdmin } = useAuth();
  if (!isSuperAdmin) {
    return <Navigate to="/member/home" replace />;
  }
  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  const { isAuthenticated, isInitializing, isSuperAdmin } = useAuth();
  if (isInitializing) {
    return <AppLoader variant="fullscreen" label="Checking your session…" />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={isSuperAdmin ? '/admin/dashboard' : '/member/home'} replace />;
};

const NotFoundPage: React.FC = () => {
  const { role } = useAppState();
  const navigate = useNavigate();
  const homePath = role === 'member' ? '/member/home' : '/admin/dashboard';

  return (
    <div className="py-12 max-w-md mx-auto">
      <EmptyState
        icon={<Compass className="h-5 w-5 text-[#253D32]" />}
        title="Page not found"
        description="That URL does not match any SubTrack view. Head back to your home screen."
        action={
          <Button size="sm" onClick={() => navigate(homePath)}>
            {role === 'member' ? 'Go to Member home' : 'Go to Admin dashboard'}
          </Button>
        }
      />
    </div>
  );
};

const OnlineOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const hasReloadedOnRestore = useRef(false);

  useEffect(() => {
    const handleOffline = () => setIsOnline(false);
    const handleOnline = () => {
      // Only reload once per session when connectivity is restored, to avoid
      // an infinite reload loop when the network keeps flapping.
      if (!hasReloadedOnRestore.current) {
        hasReloadedOnRestore.current = true;
        window.location.reload();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return (
    <>
      {isOnline ? (
        children
      ) : (
        <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-gutter-md px-gutter-md text-center">
          <WifiOff className="h-8 w-8 text-on-surface-variant" aria-hidden="true" />
          <h1 className="text-headline-lg font-headline text-on-surface">Connection required</h1>
          <p className="max-w-md text-body-md text-on-surface-variant">
            Connect to the internet to view account data. SubTrack does not keep private account data offline.
          </p>
        </main>
      )}
      <div role="status" aria-live="polite" className="visually-hidden">
        {!isOnline ? 'Connection required. Connect to the internet to view account data.' : ''}
      </div>
    </>
  );
};

const AppRoutes: React.FC = () => {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const isMemberRoute = location.pathname.startsWith('/member/');
  const isAuthenticatedRoute =
    location.pathname.startsWith('/member/') || location.pathname.startsWith('/admin/');
  const { user, isAuthenticated } = useAuth();
  const [maintenance, setMaintenance] = useState<{ maintenanceMode: boolean; message: string }>({
    maintenanceMode: false,
    message: '',
  });

  const refreshMaintenance = useCallback(async () => {
    if (typeof apiClient.getMaintenanceStatus !== 'function') return;
    try {
      const state = await apiClient.getMaintenanceStatus();
      if (state && typeof state.maintenanceMode === 'boolean') {
        setMaintenance(state);
      }
    } catch {
      // Ignore transient network errors during background maintenance checks.
    }
  }, []);

  useEffect(() => {
    refreshMaintenance();
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ maintenanceMode?: boolean; message?: string }>).detail;
      if (detail && typeof detail.maintenanceMode === 'boolean') {
        setMaintenance({
          maintenanceMode: detail.maintenanceMode,
          message: detail.message || '',
        });
      } else {
        refreshMaintenance();
      }
    };
    window.addEventListener('subtrack:maintenance-updated', onUpdate);
    return () => window.removeEventListener('subtrack:maintenance-updated', onUpdate);
  }, [refreshMaintenance]);

  const isAuthBypassRoute =
    location.pathname === '/login' ||
    location.pathname === '/forgot-password' ||
    location.pathname === '/reset-password';
  const isSuperAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const showMaintenanceBlocker =
    maintenance.maintenanceMode && !isSuperAdmin && !isAuthBypassRoute;
  const showShellFallback =
    isAuthenticatedRoute && location.pathname !== '/member/wrapped';

  useLayoutEffect(() => {
    if (!isAuthenticatedRoute || !isAuthenticated) {
      applyDocumentTheme('light');
      return () => {
        applyDocumentTheme('light');
      };
    }

    const apply = () => {
      applyDocumentTheme(
        resolveThemePreference(user?.themePreference, getSystemPrefersDark()),
      );
    };
    apply();

    // Follow live OS theme changes while the user chose "System".
    let media: MediaQueryList | null = null;
    if (
      user?.themePreference === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      media = window.matchMedia(SYSTEM_DARK_QUERY);
      if (typeof media.addEventListener === 'function') {
        media.addEventListener('change', apply);
      } else if (typeof media.addListener === 'function') {
        media.addListener(apply);
      }
    }

    return () => {
      if (media) {
        if (typeof media.removeEventListener === 'function') {
          media.removeEventListener('change', apply);
        } else if (typeof media.removeListener === 'function') {
          media.removeListener(apply);
        }
      }
    };
  }, [isAuthenticated, isAuthenticatedRoute, user?.themePreference]);

  if (showMaintenanceBlocker) {
    return <MaintenanceScreen message={maintenance.message} onRetry={refreshMaintenance} />;
  }

  return (
    <>
      {maintenance.maintenanceMode && isSuperAdmin && (
        <div
          role="status"
          className="bg-warning-container text-on-warning-container px-4 py-2 text-center text-body-xs font-medium border-b border-warning/30"
        >
          Maintenance mode is active — members cannot access SubTrack.
        </div>
      )}
      <RouteRoleSync />
      <RouteScrollReset />
      <Suspense
        fallback={
          showShellFallback ? (
            <PageLoadingFallback />
          ) : (
            <AppLoader variant="fullscreen" label="Opening SubTrack…" />
          )
        }
      >
        <Routes>
          <Route path="/" element={<RootRedirect />} />

          {/* Public Auth routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Protected full-screen Monthly Wrapped */}
          <Route
            path="/member/wrapped"
            element={
              <ProtectedRoute>
                <ErrorBoundary>
                  <MonthlyWrappedPage />
                </ErrorBoundary>
              </ProtectedRoute>
            }
          />

          {/* Protected App routes */}
          <Route
            path="/*"
            element={
              <ProtectedRoute>
                <AppShell>
                  <motion.div
                    key={location.pathname}
                    variants={isMemberRoute ? memberPageVariants : pageVariants}
                    initial={prefersReducedMotion ? false : 'initial'}
                    animate="animate"
                    className="min-w-0"
                  >
                    <Routes>
                      {/* Member routes */}
                      <Route path="/member/home" element={<ErrorBoundary><MemberDashboardPage /></ErrorBoundary>} />
                      <Route path="/member/groups" element={<ErrorBoundary><MemberGroupsPage /></ErrorBoundary>} />
                      <Route path="/member/add-expense" element={<ErrorBoundary><AddExpenseRedirect /></ErrorBoundary>} />
                      <Route path="/member/groups/:groupId/members/add" element={<ErrorBoundary><AddGroupMemberPage /></ErrorBoundary>} />
                      <Route path="/member/groups/:groupId" element={<ErrorBoundary><MemberGroupDetailPage /></ErrorBoundary>} />
                      <Route path="/member/groups/:groupId/add-expense" element={<ErrorBoundary><AddExpensePage /></ErrorBoundary>} />
                      <Route path="/member/expenses/:expenseId" element={<ErrorBoundary><ExpenseDetailPage /></ErrorBoundary>} />
                      <Route path="/member/settlements" element={<ErrorBoundary><SettlementPage /></ErrorBoundary>} />
                      <Route path="/member/activity" element={<ErrorBoundary><TransactionHistoryPage /></ErrorBoundary>} />
                      <Route path="/member/notifications" element={<ErrorBoundary><NotificationCentrePage /></ErrorBoundary>} />
                      <Route path="/member/personal" element={<ErrorBoundary><PersonalExpensesPage /></ErrorBoundary>} />
                      <Route path="/member/subscriptions" element={<ErrorBoundary><SubscriptionsPage /></ErrorBoundary>} />
                      <Route path="/member/profile" element={<ErrorBoundary><MemberProfilePage /></ErrorBoundary>} />
                      <Route path="/member/feedback" element={<ErrorBoundary><FeedbackPage /></ErrorBoundary>} />
                      <Route path="/member/trips" element={<ErrorBoundary><TripsPage /></ErrorBoundary>} />
                      <Route path="/member/trips/:tripId" element={<ErrorBoundary><TripDetailPage /></ErrorBoundary>} />

                      {/* Admin routes */}
                      <Route path="/admin/dashboard" element={<AdminRoute><ErrorBoundary><AdminDashboardPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/users" element={<AdminRoute><ErrorBoundary><AdminUsersPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/groups" element={<AdminRoute><ErrorBoundary><AdminGroupsPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/expenses" element={<AdminRoute><ErrorBoundary><AdminExpensesPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/settlements" element={<AdminRoute><ErrorBoundary><AdminSettlementsPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/feedback" element={<AdminRoute><ErrorBoundary><AdminFeedbackPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/subscriptions" element={<AdminRoute><ErrorBoundary><AdminSubscriptionsPage /></ErrorBoundary></AdminRoute>} />
                      <Route path="/admin/settings" element={<AdminRoute><ErrorBoundary><AdminSettingsPage /></ErrorBoundary></AdminRoute>} />

                      {/* Fallback */}
                      <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </motion.div>
                </AppShell>
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </>
  );
};

/**
 * Fades out the inline boot splash once the session check finishes (or after
 * a short cap, so a slow network never keeps the splash up for long).
 */
const BootGate: React.FC = () => {
  const { isInitializing } = useAuth();

  useEffect(() => {
    if (!isInitializing) {
      const frame = window.requestAnimationFrame(() => dismissBootSplash());
      return () => window.cancelAnimationFrame(frame);
    }
    const timer = window.setTimeout(() => dismissBootSplash(), 1600);
    return () => window.clearTimeout(timer);
  }, [isInitializing]);

  return null;
};

/**
 * Warm the chunks for the most common screens after the first paint so
 * navigation opens without a loading fallback flash.
 */
const useIdleRoutePrefetch = () => {
  useEffect(() => {
    if (!import.meta.env.PROD || typeof window === 'undefined') return;
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (connection?.saveData) return;

    const warmRoutes = () => {
      void Promise.allSettled([
        import('./features/auth/LoginPage'),
        import('./features/member/MemberDashboardPage'),
        import('./features/member/MemberGroupsPage'),
        import('./features/admin/AdminDashboardPage'),
      ]);
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmRoutes, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warmRoutes, 1200);
    return () => window.clearTimeout(id);
  }, []);
};

export function App() {
  useIdleRoutePrefetch();

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationProvider>
            <AppStateProvider>
              <BootGate />
              <MotionConfig reducedMotion="user">
                <OnlineOnly>
                  <AppRoutes />
                  <ToastContainer />
                  <UpdateNotification />
                </OnlineOnly>
              </MotionConfig>
            </AppStateProvider>
          </NotificationProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
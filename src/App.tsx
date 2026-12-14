import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppStateProvider, useAppState } from './context/AppStateContext';
import { ToastProvider } from './context/ToastContext';
import { ToastContainer } from './components/ui/Toast';
import { EmptyState } from './components/ui/EmptyState';
import { LoadingSkeleton } from './components/ui/LoadingSkeleton';
import { Button } from './components/ui/Button';
import { AppShell } from './components/layout/AppShell';

const LoginPage = lazy(() =>
  import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const AcceptInvitationPage = lazy(() =>
  import('./features/auth/AcceptInvitationPage').then((m) => ({ default: m.AcceptInvitationPage }))
);

const AdminOverviewPage = lazy(() =>
  import('./features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminMembersPage = lazy(() =>
  import('./features/admin/AdminMembersPage').then((m) => ({ default: m.AdminMembersPage }))
);
const AdminSubscriptionsPage = lazy(() =>
  import('./features/admin/AdminSubscriptionsPage').then((m) => ({
    default: m.AdminSubscriptionsPage,
  }))
);
const AdminBillingPage = lazy(() =>
  import('./features/admin/AdminBillingPage').then((m) => ({ default: m.AdminBillingPage }))
);
const AdminPaymentsPage = lazy(() =>
  import('./features/admin/AdminPaymentsPage').then((m) => ({ default: m.AdminPaymentsPage }))
);
const AdminRemindersPage = lazy(() =>
  import('./features/admin/AdminRemindersPage').then((m) => ({ default: m.AdminRemindersPage }))
);
const AdminActivityPage = lazy(() =>
  import('./features/admin/AdminActivityPage').then((m) => ({ default: m.AdminActivityPage }))
);
const AdminReportsPage = lazy(() =>
  import('./features/admin/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./features/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

const MemberHomePage = lazy(() =>
  import('./features/member/MemberHomePage').then((m) => ({ default: m.MemberHomePage }))
);
const MemberSubscriptionsPage = lazy(() =>
  import('./features/member/MemberSubscriptionsPage').then((m) => ({
    default: m.MemberSubscriptionsPage,
  }))
);
const MemberPaymentsPage = lazy(() =>
  import('./features/member/MemberPaymentsPage').then((m) => ({ default: m.MemberPaymentsPage }))
);
const MemberNotificationsPage = lazy(() =>
  import('./features/member/MemberNotificationsPage').then((m) => ({
    default: m.MemberNotificationsPage,
  }))
);
const MemberProfilePage = lazy(() =>
  import('./features/member/MemberProfilePage').then((m) => ({ default: m.MemberProfilePage }))
);
const MemberSplitsPage = lazy(() =>
  import('./features/member/MemberSplitsPage').then((m) => ({ default: m.MemberSplitsPage }))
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

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { selectedGroup, groups, isInitializing } = useAuth();
  if (isInitializing) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }
  const hasAnyAdminRole = groups.some(
    (g) => g.my_role === 'group_admin' || g.my_role === 'super_admin'
  );
  const isCurrentGroupAdmin =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  if (groups.length > 0 && (!hasAnyAdminRole || (selectedGroup && !isCurrentGroupAdmin))) {
    return <Navigate to="/member/home" replace />;
  }
  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  const { isAuthenticated, isInitializing, selectedGroup } = useAuth();
  if (isInitializing) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  const isAdmin =
    selectedGroup?.my_role === 'super_admin' || selectedGroup?.my_role === 'group_admin';
  return <Navigate to={isAdmin ? '/admin/overview' : '/member/home'} replace />;
};

const NotFoundPage: React.FC = () => {
  const { role } = useAppState();
  const navigate = useNavigate();
  const homePath = role === 'member' ? '/member/home' : '/admin/overview';

  return (
    <div className="py-12 max-w-md mx-auto">
      <EmptyState
        icon={<Compass className="h-5 w-5 text-[#253D32]" />}
        title="Page not found"
        description="That URL does not match any SubTrack view. Head back to your home screen."
        action={
          <Button size="sm" onClick={() => navigate(homePath)}>
            {role === 'member' ? 'Go to Member home' : 'Go to Admin overview'}
          </Button>
        }
      />
    </div>
  );
};

const AppRoutes: React.FC = () => {
  return (
    <>
      <RouteRoleSync />
      <Suspense
        fallback={
          <div className="max-w-4xl mx-auto p-6">
            <LoadingSkeleton variant="overview" />
          </div>
        }
      >
        <Routes>
        <Route path="/" element={<RootRedirect />} />

        {/* Public Auth & Invitation routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invitations/accept" element={<AcceptInvitationPage />} />

        {/* Protected App routes */}
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <AppShell>
                <Routes>
                  {/* Admin routes */}
                  <Route path="/admin/overview" element={<AdminRoute><AdminOverviewPage /></AdminRoute>} />
                  <Route path="/admin/members" element={<AdminRoute><AdminMembersPage /></AdminRoute>} />
                  <Route path="/admin/subscriptions" element={<AdminRoute><AdminSubscriptionsPage /></AdminRoute>} />
                  <Route path="/admin/billing" element={<AdminRoute><AdminBillingPage /></AdminRoute>} />
                  <Route path="/admin/payments" element={<AdminRoute><AdminPaymentsPage /></AdminRoute>} />
                  <Route path="/admin/reminders" element={<AdminRoute><AdminRemindersPage /></AdminRoute>} />
                  <Route path="/admin/activity" element={<AdminRoute><AdminActivityPage /></AdminRoute>} />
                  <Route path="/admin/reports" element={<AdminRoute><AdminReportsPage /></AdminRoute>} />
                  <Route path="/admin/settings" element={<AdminRoute><AdminSettingsPage /></AdminRoute>} />
                  <Route path="/admin/notifications" element={<AdminRoute><MemberNotificationsPage /></AdminRoute>} />

                  {/* Member routes */}
                  <Route path="/member/home" element={<MemberHomePage />} />
                  <Route path="/member/subscriptions" element={<MemberSubscriptionsPage />} />
                  <Route path="/member/splits" element={<MemberSplitsPage />} />
                  <Route path="/member/payments" element={<MemberPaymentsPage />} />
                  <Route path="/member/notifications" element={<MemberNotificationsPage />} />
                  <Route path="/member/profile" element={<MemberProfilePage />} />

                  {/* Fallback */}
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </AppShell>
            </ProtectedRoute>
          }
        />
        </Routes>
      </Suspense>
    </>
  );
};

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppStateProvider>
            <AppRoutes />
            <ToastContainer />
          </AppStateProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;

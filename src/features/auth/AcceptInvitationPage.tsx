import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../services/apiClient';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';

export const AcceptInvitationPage: React.FC = () => {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, acceptInvitation } = useAuth();

  const [token, setToken] = useState(params.get('token') || '');
  const [error, setError] = useState<string | null>(null);
  const [acceptedMsg, setAcceptedMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentUrl = `${location.pathname}${location.search}`;

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await acceptInvitation(token.trim());
      setAcceptedMsg(`${res.message} Assigned role: ${res.role}.`);
      const nextRoute =
        res.role === 'super_admin' || res.role === 'group_admin'
          ? '/admin/overview'
          : '/member/home';
      setTimeout(() => navigate(nextRoute, { replace: true }), 900);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Accept group invitation"
      subtitle="Join a shared subscription group using your one-time invitation token."
      footer={
        isAuthenticated ? (
          <Link to="/member/home" className="font-medium text-[#253D32] hover:underline">
            Return to SubTrack
          </Link>
        ) : (
          <Link to="/login" className="font-medium text-[#253D32] hover:underline">
            Sign in
          </Link>
        )
      }
    >
      {!isAuthenticated ? (
        <div className="space-y-4">
          <StateBanner
            variant="info"
            title="Sign in required"
            description="Sign in or create an account with the invited email address to accept this invitation."
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              className="flex-1"
              onClick={() => navigate('/login', { state: { from: currentUrl } })}
            >
              Sign in
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => navigate('/register', { state: { from: currentUrl } })}
            >
              Create account
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleAccept} className="space-y-4">
          <p className="text-xs text-[#59615B]">
            Signed in as <span className="font-medium text-[#202522]">{user?.email}</span>
          </p>

          {error && <StateBanner variant="error" title="Could not join group" description={error} />}
          {acceptedMsg && (
            <StateBanner variant="success" title="Invitation accepted" description={acceptedMsg} />
          )}

          <Input
            label="Invitation token"
            required
            placeholder="Paste invitation token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />

          <Button type="submit" className="w-full" loading={submitting}>
            Accept invitation
          </Button>
        </form>
      )}
    </AuthLayout>
  );
};

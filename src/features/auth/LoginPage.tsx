import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../services/apiClient';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { groups } = await login(email, password);
      const primaryRole = groups[0]?.my_role;
      const isAdmin = primaryRole === 'super_admin' || primaryRole === 'group_admin';
      if (from && (isAdmin || !from.startsWith('/admin'))) {
        navigate(from, { replace: true });
        return;
      }
      const target = isAdmin ? '/admin/overview' : '/member/home';
      navigate(target, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in. Check that the backend server is running.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Access your shared subscription groups."
      footer={
        <span>
          Don’t have an account?{' '}
          <Link to="/register" state={{ from }} className="font-medium text-[#253D32] hover:underline">
            Create one
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <StateBanner variant="error" title="Sign-in failed" description={error} />}

        <Input
          label="Email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="space-y-1">
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="flex justify-end">
            <Link to="/forgot-password" className="text-xs text-[#253D32] hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>

        <Button type="submit" className="w-full" loading={submitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
};

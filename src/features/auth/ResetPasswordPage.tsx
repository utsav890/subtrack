import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';
import { apiClient } from '../../services/apiClient';

export const ResetPasswordPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (window.location.hash) {
      navigate(`${location.pathname}${location.search}`, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setConfirmPasswordError('Passwords do not match.');
      return;
    }
    setConfirmPasswordError(undefined);

    if (submitting) return;
    setSubmitting(true);
    try {
      await apiClient.resetPassword({ token, password });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset your password. Request a new reset link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Use at least 8 characters. Your other sessions will be signed out."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline inline-flex items-center min-h-11 px-1 align-middle">
          Back to sign in
        </Link>
      }
    >
      {submitted ? (
        <StateBanner
          variant="success"
          title="Password updated"
          description="You can now sign in with your new password."
        />
      ) : !token ? (
        <StateBanner
          variant="error"
          title="Reset link is missing"
          description="Request a new password reset link to continue."
          actionLabel="Request a link"
          onAction={() => navigate('/forgot-password')}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <>
              <StateBanner variant="error" title="Reset failed" description={error} />
              <p className="text-sm text-on-surface-variant">
                Need a new reset link?{' '}
                <Link to="/forgot-password" className="font-medium text-primary hover:underline inline-flex items-center min-h-11 px-1 align-middle">
                  Request one
                </Link>
              </p>
            </>
          )}
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            hint="At least 8 characters."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            error={confirmPasswordError}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (event.target.value === password) setConfirmPasswordError(undefined);
            }}
          />
          <Button type="submit" className="w-full" loading={submitting}>
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
};

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient, ApiError } from '../../services/apiClient';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await apiClient.forgotPassword(email);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your email address to request a reset token."
      footer={
        <Link to="/login" className="font-medium text-[#253D32] hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <StateBanner variant="error" title="Request failed" description={error} />}
        {message && (
          <StateBanner
            variant="success"
            title="Check your inbox"
            description={`${message} Email delivery is deferred to a later phase; if you have a reset token, continue on the Reset Password page.`}
          />
        )}

        <Input
          label="Email"
          type="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <Button type="submit" className="w-full" loading={submitting}>
          Request reset
        </Button>

        <div className="text-center pt-1">
          <Link to="/reset-password" className="text-xs text-[#253D32] hover:underline">
            Already have a reset token?
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
};

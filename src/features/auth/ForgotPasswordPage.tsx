import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';
import { apiClient } from '../../services/apiClient';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.requestPasswordReset(email);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset instructions. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we’ll send a reset link if it matches an account."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline inline-flex items-center min-h-11 px-1 align-middle">
          Back to sign in
        </Link>
      }
    >
      {submitted ? (
        <StateBanner
          variant="success"
          title="Check your email"
          description="If an account exists for that email, reset instructions will be sent."
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <StateBanner variant="error" title="Request failed" description={error} />}
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Button type="submit" className="w-full" loading={submitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
};

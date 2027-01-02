import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { AuthLayout } from './AuthLayout';
import { Input } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { StateBanner } from '../../components/ui/StateBanner';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const prefersReducedMotion = Boolean(useReducedMotion());
  const from = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slowNetwork, setSlowNetwork] = useState(false);
  const slowTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    setSlowNetwork(false);
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
    }
    slowTimerRef.current = window.setTimeout(() => {
      setSlowNetwork(true);
    }, 2200);

    try {
      await login(email, password);
      if (from) {
        navigate(from, { replace: true });
        return;
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your credentials.'
      );
    } finally {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      setSlowNetwork(false);
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Access your groups and track shared expenses."
      footer={
        <span>
          Don&apos;t have an account?{' '}
          <Link to="/register" state={{ from }} className="font-medium text-primary hover:underline inline-flex items-center min-h-11 px-1 align-middle">
            Create one
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} aria-busy={submitting} className="space-y-4">
        <AnimatePresence initial={false}>
          {submitting && (
            <motion.div
              key="login-progress"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              aria-hidden="true"
              className="h-1 w-full overflow-hidden rounded-full bg-surface-container-high"
            >
              <span className="page-progress-bar block h-full w-1/3 rounded-full bg-primary" />
            </motion.div>
          )}
        </AnimatePresence>

        {error && <StateBanner variant="error" title="Sign-in failed" description={error} />}

        <div className={submitting ? 'space-y-4 opacity-70 transition-opacity duration-200' : 'space-y-4 transition-opacity duration-200'}>
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            required
            disabled={submitting}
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
              disabled={submitting}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex justify-end">
              <Link to="/forgot-password" className="inline-flex items-center min-h-11 px-1 -my-2 text-xs text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
          </div>
        </div>

        <Button type="submit" className="w-full" loading={submitting}>
          {submitting ? (slowNetwork ? 'Waking server…' : 'Signing in…') : 'Sign in'}
        </Button>

        <AnimatePresence initial={false}>
          {submitting && slowNetwork && (
            <motion.div
              key="slow-network-status"
              role="status"
              aria-live="polite"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="flex items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-primary animate-pulse" aria-hidden="true" />
              <span>Waking up server &amp; verifying your session…</span>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </AuthLayout>
  );
};
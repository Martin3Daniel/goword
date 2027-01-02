'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Chrome, Loader2, Mail, ArrowLeft, RotateCcw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth-context';
import {
  ensureNativeGoogleReady,
  isGoogleSignInCanceled,
  isNativePlatform,
  signInWithGoogleNative,
} from '@/lib/google-native';

type Status = 'idle' | 'sending' | 'sent' | 'verifying' | 'error';

function messageForError(error: string | undefined, fallback: string): string {
  const value = (error ?? '').toLowerCase();
  if (value.includes('offline') || value.includes('network')) return 'You are offline. Connect to the internet and try again.';
  if (value.includes('expired') || value.includes('one-time code')) return 'That code has expired. Request a new code.';
  if (value.includes('not valid') || value.includes('invalid') || value.includes('incorrect')) return 'That code is not correct. Try again.';
  if (value.includes('double submit') || value.includes('rate limit')) return 'Too many attempts. Wait a moment and try again.';
  return fallback;
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, needsSetup } = useAuth();
  const supabase = useMemo(() => createClient(), []);

  const [mode, setMode] = useState<'session' | 'email' | 'otp'>('session');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const sentEmail = mode === 'otp' ? email : '';
  const canSubmit = email.trim().length > 3 && (status !== 'sending' && status !== 'verifying');

  useEffect(() => {
    if (user) {
      router.replace(needsSetup ? '/setup' : '/today');
    }
  }, [user, needsSetup, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!window.location.search.includes('error=auth')) return;
    setError('Sign-in did not complete. Return to Google or try the email code.');
  }, []);

  async function sendCode() {
    setError(null);
    if (!canSubmit) return;
    if (!navigator.onLine) {
      setError('You are offline. Connect to the internet and request a code.');
      return;
    }
    setStatus('sending');
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/setup`,
        },
      });
      if (otpError) {
        setStatus('error');
        setError(messageForError(otpError.message, 'Could not send the code.'));
        return;
      }
      setStatus('sent');
      setMode('otp');
      setCooldown(60);
    } catch (err) {
      setStatus('error');
      setError(messageForError(err instanceof Error ? err.message : undefined, 'Could not send the code.'));
    }
  }

  async function verifyCode() {
    setError(null);
    if (code.trim().length !== 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (!navigator.onLine) {
      setError('You are offline. Connect to the internet to verify the code.');
      return;
    }
    setStatus('verifying');
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'email',
      });
      if (error) {
        setStatus('error');
        setError(messageForError(error.message, 'Could not verify that code.'));
        return;
      }
      setStatus('sent');
      setCode('');
    } catch (err) {
      setStatus('error');
      setError(messageForError(err instanceof Error ? err.message : undefined, 'Could not verify that code.'));
    }
  }

  async function googleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      if (!navigator.onLine) throw new Error('offline');

      if (isNativePlatform()) {
        await ensureNativeGoogleReady();
        await signInWithGoogleNative();
        setGoogleLoading(false);
        return;
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/setup` },
      });
      if (error) {
        setGoogleLoading(false);
        setStatus('error');
        setError(messageForError(error.message, 'Google sign-in did not start.'));
      }
    } catch (err) {
      setGoogleLoading(false);
      if (err instanceof Error && err.message === 'offline') {
        setError('You are offline. Connect to the internet to sign in with Google.');
      } else if (isGoogleSignInCanceled(err)) {
        setError('Google sign-in was cancelled. Try again or use an email code.');
      } else {
        setError(
          err instanceof Error
            ? messageForError(err.message, 'Google sign-in was cancelled or could not start. Try again or use an email code.')
            : 'Google sign-in was cancelled or could not start. Try again or use an email code.',
        );
      }
    }
  }

  if (loading) {
    return (
      <main className="auth-shell">
        <div className="auth-card auth-card--center">
          <Loader2 className="spin" aria-hidden="true" size={28} />
          <p className="small muted">Opening GoWord…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <button
          type="button"
          className="auth-back"
          onClick={() => router.push('/welcome')}
          aria-label="Back to welcome"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>

        <div className="auth-wordmark">
          <span className="auth-wordmark__mark" aria-hidden="true">G</span>
          <div>
            <h1>GoWord</h1>
            <p>Daily Bible reading & reflection</p>
          </div>
        </div>

        <p className="auth-tagline">
          Read, reflect, and keep a streak — saved on your device first.
        </p>

        {mode === 'session' ? (
          <>
            <button
              type="button"
              className="btn btn--primary btn--block auth-google"
              onClick={googleSignIn}
              disabled={googleLoading}
            >
              {googleLoading ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <Chrome size={18} aria-hidden="true" />}
              {googleLoading ? 'Opening Google…' : 'Continue with Google'}
            </button>

            <div className="auth-divider">
              <span>or use an email code</span>
            </div>

            <button
              type="button"
              className="btn btn--secondary btn--block"
              onClick={() => {
                setMode('email');
                setError(null);
              }}
            >
              <Mail size={18} aria-hidden="true" /> Email me a code
            </button>

            <p className="auth-note">
              Google sign-in needs OAuth configured in Supabase. Email sign-in needs SMTP
              configured and the template to include <code>{'{{ .Token }}'}</code>.
            </p>
          </>
        ) : (
          <>
            <label className="field__label" htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={status === 'sending' || status === 'verifying'}
              autoFocus
            />

            {mode === 'email' ? (
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={sendCode}
                disabled={!canSubmit}
              >
                {status === 'sending' ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <Mail size={18} aria-hidden="true" />}
                {status === 'sending' ? 'Sending code…' : 'Send code'}
              </button>
            ) : (
              <>
                <label className="field__label" htmlFor="auth-code">6-digit code</label>
                <input
                  id="auth-code"
                  className="input auth-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={status === 'verifying'}
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  onClick={verifyCode}
                  disabled={status === 'verifying' || code.length !== 6}
                >
                  {status === 'verifying' ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <RotateCcw size={18} aria-hidden="true" />}
                  {status === 'verifying' ? 'Verifying…' : 'Verify code'}
                </button>
              </>
            )}

            {status === 'sent' || mode === 'otp' ? (
              <div className="auth-sent">
                <p className="small">
                  We sent a 6-digit code to <strong>{sentEmail}</strong>.
                </p>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm grow"
                    onClick={() => {
                      setCode('');
                      setStatus('idle');
                      setError(null);
                    }}
                  >
                    Edit email
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={sendCode}
                    disabled={cooldown > 0 || status === 'verifying'}
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                  </button>
                </div>
              </div>
            ) : null}

            <button
              type="button"
              className="auth-text-button"
              onClick={() => {
                setMode('session');
                setStatus('idle');
                setCode('');
                setError(null);
              }}
            >
              Use Google instead
            </button>
          </>
        )}

        {error ? (
          <div className="notice auth-error" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <p className="auth-fine">
          By continuing you agree to read responsibly. Your data stays on this device until sync.
        </p>
      </div>
    </main>
  );
}
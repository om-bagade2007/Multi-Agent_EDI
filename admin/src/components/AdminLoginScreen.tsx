import { FormEvent, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

interface AdminLoginScreenProps {
  onAuthenticated: () => Promise<void>;
}

export function AdminLoginScreen({ onAuthenticated }: AdminLoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (!tempToken) {
        const result = await api.login(email, password);
        if (result.user?.role !== 'ADMIN') {
          await api.logout();
          throw new Error('This portal requires an administrator account.');
        }
        if (!result.require2FA || !result.tempToken) {
          await onAuthenticated();
          return;
        }

        if (result.setupUri) {
          setSetupSecret(new URL(result.setupUri).searchParams.get('secret'));
        }
        setTempToken(result.tempToken);
        setPassword('');
        return;
      }

      const result = await api.complete2Fa(tempToken, totpCode);
      if (result.user?.role !== 'ADMIN') {
        await api.logout();
        throw new Error('This portal requires an administrator account.');
      }
      await onAuthenticated();
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : 'Sign-in failed. Check your connection and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const restartLogin = () => {
    setTempToken(null);
    setSetupSecret(null);
    setTotpCode('');
    setError(null);
  };

  return (
    <main className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-5">
      <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#0d1322] p-7 shadow-2xl shadow-black/40 sm:p-9">
        <div className="mb-8 flex items-center gap-4">
          <img
            src="/aegis-crest.png"
            alt="Aegis Metropolis Emergency Crest"
            className="h-14 w-14 rounded-xl object-contain"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">
              Aegis Emergency
            </p>
            <h1 className="mt-1 text-xl font-bold text-white">Command Center</h1>
          </div>
        </div>

        <div className="mb-6 flex items-start gap-3 rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-300" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              {tempToken ? 'Verify administrator sign-in' : 'Administrator sign-in'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {tempToken
                ? 'Enter the current 6-digit code from your authenticator app.'
                : 'Sign in with your administrator account. Two-factor verification is required.'}
            </p>
          </div>
        </div>

        {setupSecret && tempToken && (
          <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
            <h3 className="text-sm font-semibold text-amber-200">
              Set up your authenticator
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Add an account in your authenticator app using this setup key, then
              enter the 6-digit code it generates. Keep this key private.
            </p>
            <code className="mt-3 block select-all break-all rounded-lg bg-black/30 p-3 text-center font-mono text-sm tracking-widest text-white">
              {setupSecret}
            </code>
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          {!tempToken ? (
            <>
              <label className="block text-sm text-slate-300">
                Email
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-[#070b14] px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                  placeholder="admin@example.com"
                />
              </label>
              <label className="block text-sm text-slate-300">
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-[#070b14] px-4 py-3 text-white outline-none transition focus:border-cyan-400"
                  placeholder="Enter your password"
                />
              </label>
            </>
          ) : (
            <label className="block text-sm text-slate-300">
              Authenticator code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="[0-9]{6}"
                maxLength={6}
                value={totpCode}
                onChange={(event) =>
                  setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                className="mt-2 w-full rounded-xl border border-slate-700 bg-[#070b14] px-4 py-3 text-center font-mono text-xl tracking-[0.5em] text-white outline-none transition focus:border-cyan-400"
                placeholder="000000"
              />
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <LoaderCircle className="h-5 w-5 animate-spin" />
            ) : tempToken ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <ArrowRight className="h-5 w-5" />
            )}
            {isSubmitting
              ? 'Verifying…'
              : tempToken
                ? 'Verify and continue'
                : 'Continue securely'}
          </button>
        </form>

        {tempToken && (
          <button
            type="button"
            onClick={restartLogin}
            disabled={isSubmitting}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm text-slate-400 transition hover:text-white disabled:opacity-60"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to sign-in
          </button>
        )}
      </section>
    </main>
  );
}

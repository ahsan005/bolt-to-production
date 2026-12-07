import { useState } from 'react';
import { Building2, Loader2, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../lib/auth';

export default function Login() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'client' | 'staff'>('client');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'signin'
          ? await signIn(email, password)
          : await signUp(email, password, fullName, role, code);
      if (res.error) setError(res.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-stone-100">
      {/* Left panel */}
      <div className="relative flex-1 lg:flex-[1.2] flex flex-col justify-between p-8 lg:p-16 bg-slate-900 text-white overflow-hidden">
        <div className="absolute inset-0 opacity-[0.07] pointer-events-none bg-[radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] bg-[length:24px_24px]" />
        <div className="flex items-center gap-3 relative">
          <div className="w-10 h-10 rounded-lg bg-emerald-500 flex items-center justify-center">
            <Building2 className="w-5 h-5 text-slate-900" />
          </div>
          <div>
            <p className="font-semibold tracking-tight">Northbeam Studio</p>
            <p className="text-xs text-slate-400">Client Portal</p>
          </div>
        </div>

        <div className="relative max-w-md mt-12 lg:mt-0">
          <h1 className="text-3xl lg:text-4xl font-semibold leading-tight tracking-tight">
            Your campaigns, invoices and files — all in one place.
          </h1>
          <p className="mt-4 text-slate-400 leading-relaxed">
            Track project progress, download invoices, and share briefs with the
            team. Sign in to see everything your agency is working on for you.
          </p>
        </div>

        <div className="relative hidden lg:flex items-center gap-2 text-sm text-slate-500">
          <ShieldCheck className="w-4 h-4" />
          Your data is private and only visible to you and the agency team.
        </div>
      </div>

      {/* Right panel - form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 p-8">
            <div className="flex gap-1 p-1 bg-stone-100 rounded-lg mb-8">
              <button
                type="button"
                onClick={() => { setMode('signin'); setError(null); }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === 'signin' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setError(null); }}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === 'signup' ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Full name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Cooper"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">I am a</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('client')}
                        className={`px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                          role === 'client'
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-stone-300 text-slate-600 hover:border-stone-400'
                        }`}
                      >
                        Client
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('staff')}
                        className={`px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                          role === 'staff'
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-stone-300 text-slate-600 hover:border-stone-400'
                        }`}
                      >
                        Agency staff
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      {role === 'client' ? 'Company invite code' : 'Staff access code'}
                    </label>
                    <input
                      type="text"
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder={role === 'client' ? 'e.g. ACME-CLIENT-1' : 'Provided by the agency'}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      {role === 'client'
                        ? 'Ask your account manager for your company code.'
                        : 'Ask an agency admin for the staff code.'}
                    </p>
                  </div>
                </>
              )}

              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'signin' ? 'Sign in' : (
                  <>
                    <UserPlus className="w-4 h-4" /> Create account
                  </>
                )}
              </button>
            </form>

            {mode === 'signin' && (
              <p className="mt-6 text-xs text-slate-500 text-center leading-relaxed">
                New client? Use "Create account" with the invite code your agency
                gave you.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

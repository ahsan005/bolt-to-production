import { useEffect, useState } from 'react';
import { Building2, LogOut, Loader2 } from 'lucide-react';
import { supabase, type Company } from './lib/supabase';
import { AuthProvider, useAuth } from './lib/auth';
import Login from './pages/Login';
import StaffPortal from './pages/StaffPortal';
import ClientPortal from './pages/ClientPortal';

function Shell() {
  const { loading, profile, signOut } = useAuth();
  const [company, setCompany] = useState<Company | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCompany(null);
    if (profile?.role === 'client' && profile.company_id) {
      (async () => {
        const { data } = await supabase
          .from('companies')
          .select('*')
          .eq('id', profile.company_id!)
          .maybeSingle();
        if (!cancelled && data) setCompany(data as Company);
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [profile]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-100">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!profile) return <Login />;

  return (
    <div className="min-h-screen bg-stone-100">
      <header className="bg-white border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
              <Building2 className="w-4 h-4 text-slate-900" />
            </div>
            <div className="leading-tight">
              <p className="font-semibold text-slate-900 text-sm tracking-tight">Northbeam Studio</p>
              <p className="text-[11px] text-slate-500">
                {profile.role === 'staff' ? 'Staff workspace' : 'Client portal'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right leading-tight hidden sm:block">
              <p className="text-sm font-medium text-slate-900">{profile.full_name || profile.email}</p>
              <p className="text-[11px] text-slate-500">
                {profile.role === 'staff' ? 'Agency team' : 'Client'}
              </p>
            </div>
            <button
              onClick={signOut}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-stone-100"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {profile.role === 'staff' ? (
        <StaffPortal />
      ) : company ? (
        <ClientPortal company={company} />
      ) : (
        <div className="p-6 lg:p-10 max-w-3xl mx-auto">
          <div className="rounded-2xl bg-white border border-stone-200 p-8 text-center">
            <p className="font-medium text-slate-900">Account not linked to a company yet</p>
            <p className="text-sm text-slate-500 mt-2">
              Ask your account manager for the invite code, then create your account again
              with that code — or contact the agency to link this account.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

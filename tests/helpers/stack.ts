/**
 * Connection helpers for the test stack.
 *
 * The service-role key is used ONLY here, to create fixtures that the
 * application itself has no privileged path to create (staff accounts, for
 * instance, by design after C-01). It never appears in application code and is
 * never shipped to a browser.
 *
 * Values come from `supabase start` / `supabase status -o env`, with local
 * defaults so `npm test` works after a bare `supabase start`.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env = (...names: string[]) => {
  for (const n of names) {
    const v = process.env[n];
    if (v) return v;
  }
  return undefined;
};

export const SUPABASE_URL =
  env('SUPABASE_URL', 'API_URL') ?? 'http://127.0.0.1:54321';

export const ANON_KEY = env('SUPABASE_ANON_KEY', 'ANON_KEY');
export const SERVICE_ROLE_KEY = env(
  'SUPABASE_SERVICE_ROLE_KEY',
  'SERVICE_ROLE_KEY'
);

if (!ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error(
    'Missing keys. Run `supabase start`, then export the values it prints:\n' +
      '  SUPABASE_ANON_KEY=...  SUPABASE_SERVICE_ROLE_KEY=...\n' +
      'In CI this is done by `supabase status -o env`.'
  );
}

/** Privileged client. Fixtures only — never a stand-in for app behaviour. */
export const admin: SupabaseClient = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

/** A clean, unauthenticated client with the same privileges a browser has. */
export const anonClient = (): SupabaseClient =>
  createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Unique suffix so parallel CI runs and local re-runs never collide. */
export const uniq = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

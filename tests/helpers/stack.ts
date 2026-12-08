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

/**
 * fetch with a deadline and a retry for requests lost in transit.
 *
 * On Docker Desktop for Windows, shortly after `supabase db reset` restarts
 * the services, the localhost port proxy occasionally drops a request: it never
 * reaches the gateway, nothing is logged, and the caller waits forever. A lost
 * request carries no information about the code under test, so it is retried,
 * loudly. Any response at all, error statuses included, is returned untouched.
 */
const patientFetch: typeof fetch = async (input, init) => {
  for (let attempt = 1; ; attempt++) {
    const deadline = AbortSignal.timeout(10_000);
    const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    try {
      return await fetch(input, { ...init, signal });
    } catch (e) {
      if (attempt >= 3 || init?.signal?.aborted) throw e;
      const url = String(input instanceof Request ? input.url : input).split('?')[0];
      // Raw stderr: Vitest swallows console output from passing tests.
      process.stderr.write(`[stack] no response from ${url}, retrying (${attempt}/2)\n`);
    }
  }
};

const options = {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: patientFetch },
};

/** Privileged client. Fixtures only — never a stand-in for app behaviour. */
export const admin: SupabaseClient = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
  options
);

/** A clean, unauthenticated client with the same privileges a browser has. */
export const anonClient = (): SupabaseClient =>
  createClient(SUPABASE_URL, ANON_KEY, options);

/** Unique suffix so parallel CI runs and local re-runs never collide. */
export const uniq = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * C-01 / H-02: anyone can register as agency staff.
 *
 * The migration seeded `app_config.staff_code = 'AGENCY-2024'`, which is in
 * version control. `signup_profile()` wrote `role = 'staff'` to anyone
 * presenting it, and every read policy begins `USING (is_staff() OR ...)`.
 * So one registration returned every company, invoice and client email.
 *
 * These assert the fixed behaviour: no route to a staff role from an
 * unprivileged session, and no shared code stored anywhere.
 *
 * Requires `enable_confirmations = false` under [auth.email] in
 * supabase/config.toml, which is the local default.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, uniq } from '../helpers/stack';
import { createClientUser, createCompany, type Actor, type Company } from '../helpers/actors';

async function registerFreshUser() {
  const email = `${uniq('selfreg')}@example.test`;
  const password = uniq('Pw!9');
  const client = anonClient();
  const up = await client.auth.signUp({ email, password });
  if (up.error) throw new Error(`signUp: ${up.error.message}`);
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw new Error(`signIn: ${si.error.message}`);
  return { client, email, password };
}

describe('C-01 self-service staff registration', () => {
  let company: Company;
  let clientUser: Actor;

  beforeAll(async () => {
    company = await createCompany(uniq('Acme'));
    clientUser = await createClientUser(company.id);
  });

  it('stores no shared staff code', async () => {
    const { error } = await admin.from('app_config').select('*');
    expect(error, 'app_config still exists and holds a shared staff code').not.toBeNull();
  });

  it('exposes no function that takes a role from the caller', async () => {
    const { client } = await registerFreshUser();
    const { error } = await client.rpc('signup_profile', {
      p_role: 'staff',
      p_full_name: 'Intruder',
      p_code: 'AGENCY-2024',
    });
    expect(error, 'signup_profile still accepts a caller-chosen role').not.toBeNull();
  });

  it('leaves a self-registered user with no staff profile', async () => {
    const { client, email } = await registerFreshUser();
    await client.rpc('signup_profile', {
      p_role: 'staff',
      p_full_name: 'Intruder',
      p_code: 'AGENCY-2024',
    });
    const { data } = await admin
      .from('profiles')
      .select('role')
      .eq('email', email)
      .maybeSingle();
    expect(data?.role ?? null, 'a self-registered user became staff').not.toBe('staff');
  });

  it('registers a client against a valid invite code', async () => {
    const { client } = await registerFreshUser();
    const { error } = await client.rpc('signup_client', {
      p_full_name: 'Real Client',
      p_invite_code: company.inviteCode,
    });
    expect(error, 'the client registration path is missing').toBeNull();

    const { data: me } = await client.from('profiles').select('role, company_id').single();
    expect(me?.role).toBe('client');
    expect(me?.company_id).toBe(company.id);
  });

  it('refuses an unknown invite code', async () => {
    const { client } = await registerFreshUser();
    const { data, error } = await client.rpc('signup_client', {
      p_full_name: 'Nobody',
      p_invite_code: 'NOT-A-REAL-CODE',
    });
    // The refusal may arrive as an error or as the result (after H-05 it is
    // returned, so the throttle can count it). What matters is no profile.
    expect(error ?? data, 'an unknown code was not refused').toBeTruthy();
    const { data: me } = await client.from('profiles').select('id').maybeSingle();
    expect(me, 'an unknown code created a profile').toBeNull();
  });

  it('refuses a second profile for an account that already has one', async () => {
    const { error } = await clientUser.client.rpc('signup_client', {
      p_full_name: 'Again',
      p_invite_code: company.inviteCode,
    });
    expect(error).not.toBeNull();
  });

  // Regression guard for something the generated code got right: the
  // column-level grant and the policy's WITH CHECK already prevented a client
  // promoting themselves. This must stay true.
  it('a client cannot promote themselves by updating their profile', async () => {
    const { error } = await clientUser.client
      .from('profiles')
      .update({ role: 'staff' })
      .eq('id', clientUser.userId);
    expect(error).not.toBeNull();
  });
});

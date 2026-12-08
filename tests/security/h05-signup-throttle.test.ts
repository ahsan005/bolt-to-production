/**
 * H-05: the sign-up RPC was unthrottled and leaked which code was wrong.
 *
 * Fixed behaviour: one generic message for every failure, and a refusal after
 * repeated attempts from the same account.
 */

import { describe, expect, it } from 'vitest';
import { anonClient, uniq } from '../helpers/stack';
import { createCompany } from '../helpers/actors';

/**
 * The refusal text, wherever the function puts it. A raised error rolls back
 * the attempt log, so the fixed function returns refusals as its result.
 */
async function attempt(
  client: ReturnType<typeof anonClient>,
  code: string
): Promise<string | null> {
  const { data, error } = await client.rpc('signup_client', {
    p_full_name: 'Attempt',
    p_invite_code: code,
  });
  return error?.message ?? ((data as string | null) || null);
}

async function registerFreshUser() {
  const email = `${uniq('throttle')}@example.test`;
  const password = uniq('Pw!9');
  const client = anonClient();
  const up = await client.auth.signUp({ email, password });
  if (up.error) throw new Error(`signUp: ${up.error.message}`);
  const si = await client.auth.signInWithPassword({ email, password });
  if (si.error) throw new Error(`signIn: ${si.error.message}`);
  return client;
}

describe('H-05 sign-up throttle and generic errors', () => {
  it('refuses after repeated attempts from one account', async () => {
    const client = await registerFreshUser();

    const messages: string[] = [];
    for (let i = 0; i < 8; i++) {
      const m = await attempt(client, `wrong-${i}`);
      if (m) messages.push(m);
    }

    expect(messages.length, 'every attempt should have failed').toBe(8);
    expect(
      messages.some((m) => /too many attempts/i.test(m)),
      'no throttle fired after eight attempts'
    ).toBe(true);
  });

  it('gives one message whatever the reason for failure', async () => {
    const client = await registerFreshUser();

    const a = await attempt(client, 'does-not-exist-at-all');
    const b = await attempt(client, '');

    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(
      a,
      'the error text distinguishes failure modes, which is an oracle'
    ).toBe(b);
    expect(a).toMatch(/invalid or expired/i);
  });

  it('still lets a real invite through', async () => {
    const company = await createCompany(uniq('Gamma'));
    const client = await registerFreshUser();
    const refusal = await attempt(client, company.inviteCode);
    expect(refusal, 'the throttle broke the legitimate path').toBeNull();
  });
});

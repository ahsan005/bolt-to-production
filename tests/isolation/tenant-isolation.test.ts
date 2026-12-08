/**
 * Baseline: tenant isolation at the database layer.
 *
 * This is the regression test for what the generated code got RIGHT. It should
 * pass on the very first commit and stay green through every fix, which is how
 * we show the rescue did not break what was already sound.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { seedTwoTenants, seedWork, type TwoTenants } from '../helpers/actors';

describe('tenant isolation (baseline)', () => {
  let t: TwoTenants;

  beforeAll(async () => {
    t = await seedTwoTenants();
    await seedWork(t.companyA.id);
    await seedWork(t.companyB.id);
  });

  it('a client reads only their own company rows', async () => {
    for (const table of ['projects', 'invoices', 'files'] as const) {
      const { data, error } = await t.clientA.client.from(table).select('company_id');
      expect(error, `${table} should be readable`).toBeNull();
      const foreign = (data ?? []).filter((r) => r.company_id !== t.companyA.id);
      expect(foreign, `${table} leaked other companies' rows`).toHaveLength(0);
    }
  });

  it('a client cannot read another company by asking for it directly', async () => {
    const { data } = await t.clientA.client
      .from('invoices')
      .select('id')
      .eq('company_id', t.companyB.id);
    expect(data ?? []).toHaveLength(0);
  });

  it('a client cannot write into another company', async () => {
    const { error } = await t.clientA.client
      .from('projects')
      .insert({ company_id: t.companyB.id, name: 'intrusion', description: '' });
    expect(error).not.toBeNull();
  });

  it('staff can read across companies', async () => {
    const { data, error } = await t.staff.client.from('invoices').select('company_id');
    expect(error).toBeNull();
    const companies = new Set((data ?? []).map((r) => r.company_id));
    expect(companies.size).toBeGreaterThanOrEqual(2);
  });
});

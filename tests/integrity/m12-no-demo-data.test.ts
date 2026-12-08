/**
 * M-12: the migration ships demo data.
 *
 * A migration changes schema. It must not insert rows, because it runs in every
 * environment including production, and because the invoice and project_update
 * inserts in the original migration carry no conflict guard, so re-running it
 * duplicates them.
 *
 * This asserts a freshly migrated database starts empty. It fails before the
 * fix, because `supabase db reset` leaves Acme Coffee Co. and its two invoices
 * behind.
 *
 * Test fixtures are created by the test helpers, never by a migration, so
 * nothing here depends on seeded demo rows.
 */

import { describe, expect, it } from 'vitest';
import { admin } from '../helpers/stack';

const DEMO_COMPANY = '11111111-1111-1111-1111-111111111111';
const DEMO_PROJECTS = [
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333',
];
const DEMO_INVOICES = ['INV-2026-001', 'INV-2026-002'];

describe('M-12 migrations ship no data', () => {
  it('leaves no demo company behind', async () => {
    const { data, error } = await admin
      .from('companies')
      .select('id, name')
      .eq('id', DEMO_COMPANY);
    expect(error).toBeNull();
    expect(data ?? [], 'the migration inserted a demo company').toHaveLength(0);
  });

  it('leaves no demo projects behind', async () => {
    const { data, error } = await admin
      .from('projects')
      .select('id')
      .in('id', DEMO_PROJECTS);
    expect(error).toBeNull();
    expect(data ?? [], 'the migration inserted demo projects').toHaveLength(0);
  });

  it('leaves no demo invoices behind', async () => {
    const { data, error } = await admin
      .from('invoices')
      .select('id, number')
      .in('number', DEMO_INVOICES);
    expect(error).toBeNull();
    expect(data ?? [], 'the migration inserted demo invoices').toHaveLength(0);
  });

  it('leaves no demo project updates behind', async () => {
    const { data, error } = await admin
      .from('project_updates')
      .select('id')
      .in('project_id', DEMO_PROJECTS);
    expect(error).toBeNull();
    expect(data ?? [], 'the migration inserted demo updates').toHaveLength(0);
  });
});

/*
# M-12: remove demo data shipped by a migration

The initial migration inserted a demo company, two projects, two invoices and
three project updates. Two problems with that:

1. A migration runs in every environment, so demo rows land in production.
2. The `invoices` and `project_updates` inserts carried no conflict guard, so
   re-running the migration duplicated them. A migration that produces a
   different database on the second run is not a migration.

Test fixtures are created by the test helpers instead, so nothing depends on
these rows.

## Changes
- Delete the demo company, its projects, invoices and project updates.
- Deletes cascade from `companies` to projects/invoices/files, and from
  `projects` to project_updates, so the explicit deletes below are belt and
  braces for environments where rows were edited by hand.
- Any client profile linked to the demo company has its `company_id` set to
  null by the existing foreign key. Re-create test accounts after applying.
*/

delete from public.project_updates
where project_id in (
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333'
);

delete from public.invoices
where number in ('INV-2026-001', 'INV-2026-002')
   or company_id = '11111111-1111-1111-1111-111111111111';

delete from public.projects
where id in (
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333'
);

delete from public.companies
where id = '11111111-1111-1111-1111-111111111111';

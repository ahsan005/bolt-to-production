-- ============================================================================
-- Performance baseline seed  --  run manually, NOT a migration
-- ============================================================================
-- Creates two extra tenants and 5,000 invoices so the before/after numbers in
-- AUDIT.md are measured against realistic data volume.
--
-- Run this in the Supabase SQL editor BEFORE applying any fixes. Once the RLS
-- helper functions are wrapped, the "before" measurements cannot be recovered.
--
-- Safe to re-run: every insert is guarded.
-- ============================================================================

-- ---------- Two extra tenants ------------------------------------------------
insert into public.companies (name, invite_code)
values
  ('Beta Logistics', 'BETA-PERF-1'),
  ('Gamma Retail',   'GAMMA-PERF-1')
on conflict (invite_code) do nothing;

-- ---------- 20 projects per tenant ------------------------------------------
insert into public.projects (company_id, name, description, status, due_date)
select
  c.id,
  'Project ' || g,
  'Seeded project for performance measurement.',
  (array['planning','in_progress','review','completed','on_hold'])[1 + (g % 5)],
  current_date + (g % 90)
from public.companies c
cross join generate_series(1, 20) g
where c.invite_code in ('ACME-CLIENT-1', 'BETA-PERF-1', 'GAMMA-PERF-1')
  and not exists (
    select 1 from public.projects p
    where p.company_id = c.id
      and p.name = 'Project ' || g
  );

-- ---------- 5,000 invoices spread across those projects ---------------------
do $$
declare
  proj uuid[];
  comp uuid[];
  n int;
begin
  select array_agg(p.id order by p.id), array_agg(p.company_id order by p.id)
    into proj, comp
  from public.projects p
  join public.companies c on c.id = p.company_id
  where c.invite_code in ('ACME-CLIENT-1', 'BETA-PERF-1', 'GAMMA-PERF-1');

  n := coalesce(array_length(proj, 1), 0);
  if n = 0 then
    raise exception 'No projects found for the seeded tenants - run the projects insert first';
  end if;

  insert into public.invoices
    (company_id, project_id, number, amount, status, issued_date, due_date)
  select
    comp[1 + (g % n)],
    proj[1 + (g % n)],
    'SEED-' || lpad(g::text, 6, '0'),
    round((random() * 9500 + 500)::numeric, 2),
    (array['draft','sent','paid'])[1 + (g % 3)],
    current_date - (g % 365),
    current_date - (g % 365) + 30
  from generate_series(1, 5000) g
  where not exists (
    select 1 from public.invoices i
    where i.number = 'SEED-' || lpad(g::text, 6, '0')
  );
end $$;

-- ---------- Confirm what landed ---------------------------------------------
select 'companies' as table_name, count(*) from public.companies
union all select 'projects',  count(*) from public.projects
union all select 'invoices',  count(*) from public.invoices
union all select 'files',     count(*) from public.files;


-- ============================================================================
-- Measuring with policies applied
-- ============================================================================
-- The SQL editor connects as a superuser, so RLS is BYPASSED and a plain
-- EXPLAIN here tells you nothing about policy cost. To measure what a client
-- actually experiences, impersonate one inside a transaction.
--
-- Get a client's user id first:
--     select id, email, company_id from public.profiles where role = 'client';
--
-- Then, substituting that uuid:
--
--   begin;
--     set local role authenticated;
--     set local request.jwt.claims = '{"sub":"PASTE-CLIENT-UUID","role":"authenticated"}';
--     explain (analyze, buffers, verbose)
--       select * from public.invoices order by created_at desc;
--   rollback;
--
-- Record from the plan:
--   * total execution time
--   * whether auth_company_id() appears as an InitPlan (evaluated once) or as
--     a per-row Filter / SubPlan (evaluated repeatedly)
--   * rows removed by the policy filter
--
-- Run it three times and keep the median; the first run pays cold-cache cost.
-- Repeat the identical block after wrapping the helpers as (SELECT fn()) and
-- the difference between the two plans is finding M-09, with a number on it.
-- ============================================================================

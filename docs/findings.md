# Findings

Audit of the Bolt.new output, 8 December 2026. Candidates came from a static
review; **a finding is not a finding until it has been reproduced against the
running app.** `probe.mjs` at the repo root runs the probes and prints raw
responses suitable for pasting into `AUDIT.md` as evidence.

## The headline

The row-level security is sound. The front door was unlocked.

Every table had RLS enabled with correctly scoped policies, and tenant
isolation at the database layer held up. But the sign-up form offered a
self-service "Agency staff" button, the staff access code was `AGENCY-2024`,
and that code was written into a migration — so it shipped in the repository.
Anyone who read the repo registered as staff and then legitimately read every
client's projects, invoices, files and user emails.

The policies never failed. They were asked the wrong question and answered it
correctly. That only shows up if you hold the schema and the sign-up flow in
mind at the same time, which is what a scanner cannot do.

## What the generated code got right

Report this prominently; it is what makes the rest credible.

| Checked | Result |
| --- | --- |
| RLS coverage | Enabled on all seven tables, each with explicit policies |
| Privileged keys | None in the browser. `.env` holds only the anon key and project URL, and is gitignored |
| Role escalation via profile update | Properly blocked: `GRANT UPDATE (full_name)` is column-scoped and the policy's `WITH CHECK` pins `role` and `company_id` |
| Staff code storage | `app_config` had RLS on with no policies and no grants, so the code was unreadable through the API |
| Helper functions | `SECURITY DEFINER` with `SET search_path = public`, `EXECUTE` revoked from `anon` |
| Storage bucket | Private, folder-per-company policies on select, insert and delete |
| Foreign-key indexes | Present on all four lookup columns |
| N+1 queries | None. Both portals batch reads and fetch updates with a single `.in()` |

## Closed

### C-01 · Critical · Anyone could register as agency staff
Migration seeded `app_config.staff_code = 'AGENCY-2024'`; `Login.tsx` offered an
"Agency staff" role; `signup_profile()` granted it on presentation of that
string; every read policy begins `USING (is_staff() OR ...)`.

**Fixed** in `20261208020000`: `signup_profile` dropped and replaced by
`signup_client`, which takes no role parameter at all. A function that cannot be
asked for a role leaves no branch to re-enable. `app_config` dropped. Staff are
created by an administrator:
`update public.profiles set role = 'staff', company_id = null where email = '...';`

*Principle: privilege is granted by someone who already holds it, not by
presenting a string.*

### H-02 · Staff code could not be rotated, revoked or attributed
One shared row, no expiry, no record of who used it. **Fixed** with C-01 — the
code no longer exists.

### H-04 · Clients could delete the agency's files
`files_delete` used `is_staff() OR company_id = auth_company_id()`, so a client
could remove agency deliverables and invoice PDFs for their whole company.

**Trap:** `uploaded_by` was never set by the upload code, so scoping the policy
to it alone would have locked clients out of their own briefs.

**Fixed** in `20261208030000`: `uploaded_by` defaults to `auth.uid()`, insert
requires non-staff callers to own the row, delete is scoped to the uploader on
both the table and the stored object.

*Principle: read, create and destroy need separate authorisation.*

### H-05 · Unthrottled sign-up with a failure-reason oracle
Three distinguishable errors told an attacker which namespace they were
searching; nothing limited attempts.

**Fixed** in `20261208040000`: `signup_attempts` table (RLS on, no policies, no
grants — reachable only from SECURITY DEFINER code), five attempts per fifteen
minutes, one generic message for every failure. Counting per account is the
limit of what Postgres can see; it slows one account, not a botnet.

**Found while fixing:** the first draft logged each attempt and then raised on a
bad code. An exception rolls back the whole call, log row included, so the
counter never moved and the throttle could never fire. Code review did not catch
it; the test did, on its first run. Refusals are now returned as the function's
result instead of raised, so the attempt commits, and the sign-up form reads the
message from the result.

*Principle: a control that has never been seen to trigger has not been shown to
exist.*

### H-06 · Uploads unvalidated, metadata trusted
No size limit, no type check, and `size_bytes` came from client-supplied
`file.size` then displayed as fact.

**Fixed** in `20261208050000`: bucket caps at 10 MB with a MIME allow-list, and
a trigger reads the true size from `storage.objects`, refusing rows that point
at no object.

**Found while fixing:** the obvious trigger would itself leak data — a client
could insert a row with their own `company_id` but another company's storage
path and learn whether that object exists and how big it is. The trigger now
requires the path's first segment to match the row's company.

*Principle: client-side validation is a UX feature, never a security control.*

### M-11 · Raw database errors shown to users
`setError(error.message)` throughout both portals, leaking constraint names and
policy details while telling a real person nothing.

**Fixed** in `src/lib/errors.ts`: mapped by Postgres code, with our own
deliberately-raised messages passed through. Raw error still goes to console.

### M-12 · Demo data shipped by a migration
Demo company, projects, invoices and updates inserted by the initial migration,
the last two with no conflict guard, so re-running duplicated them.

**Fixed** in `20261208010000`: demo rows deleted. Test fixtures come from
`tests/helpers/` instead.

*Principle: a migration that produces a different database on the second run is
not a migration.*

### M-14 · No tests, no CI, no logging
**Fixed** as a by-product: `tests/` with a real-Postgres harness,
`.github/workflows/ci.yml`, and console logging via `errors.ts`.

## Remaining

### H-03 · High · Clients can read their company's invite code
`companies_select` permits `id = auth_company_id()` — correct — but the client
fetches with `select('*')`, so the payload includes `invite_code`. Any client
reads it from the network tab and passes it to anyone. No expiry, no revocation.

**Probe:** sign in as a client, open the network tab, read `invite_code` from the
`companies` response. Then register a fresh email with it.

**Planned fix:** a row policy cannot restrict columns, so use a column grant
plus a staff-only accessor.

```sql
revoke select (invite_code) on public.companies from authenticated;
grant select (id, name, created_at) on public.companies to authenticated;

create function public.company_invite_code(p_company_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when public.is_staff()
    then (select invite_code from public.companies where id = p_company_id)
    end;
$$;

create function public.rotate_company_invite_code(p_company_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_staff() then raise exception 'Not permitted'; end if;
  c := 'INV-' || upper(substr(md5(gen_random_uuid()::text), 1, 12));
  update public.companies set invite_code = c where id = p_company_id;
  return c;
end $$;
```

**Consequence that must be handled:** once the column is revoked, `select('*')`
on `companies` returns a permission error rather than silently omitting the
column. `src/App.tsx` and `src/pages/StaffPortal.tsx` both need explicit column
lists. StaffPortal displays the code in two places (the company list and the
company detail header) — those need a reveal control calling
`company_invite_code()`, plus a rotate button. That UI work is why this one was
deferred.

*Principle: a row-level policy controls which rows, never which columns.*

### M-07 · Unsanitised filename in the storage key
`${company.id}/briefs/${Date.now()}-${file.name}` — a filename containing a
slash changes the key's shape. **Probably a false positive**: the policy checks
only the first folder segment, which still matches, and the H-06 trigger now
rejects paths outside the company folder. Test it or drop it.

**Fix regardless:** generate the key yourself (`crypto.randomUUID()` plus a
sanitised extension) and keep the original filename in the display-only `name`
column.

### M-08 · `project_id` never checked against `company_id`
No composite foreign key, so an invoice for company A can reference a project of
company B. Nothing leaks on screen today because the UI resolves project names
from the viewer's own list — it is a latent leak that the first server-side join
would expose.

```sql
alter table public.projects add constraint projects_id_company_key unique (id, company_id);
alter table public.invoices drop constraint invoices_project_id_fkey;
alter table public.invoices add constraint invoices_project_same_company
  foreign key (project_id, company_id) references public.projects (id, company_id)
  on delete set null (project_id);
```

`on delete set null (column_list)` needs Postgres 15+. Same pattern on `files`.

### M-09 · Policy helpers re-evaluated per row — **blocked on measurement**
Policies call helpers bare: `company_id = public.auth_company_id()`. Wrapping as
`(SELECT public.auth_company_id())` lets the planner hoist it into an InitPlan,
evaluated once per query instead of potentially once per row.

**Do not fix until the baseline is recorded.** Run `supabase/seed-perf.sql`,
then the impersonation block in its comments:

```sql
begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"CLIENT-UUID","role":"authenticated"}';
  explain (analyze, buffers, verbose) select * from public.invoices order by created_at desc;
rollback;
```

Three runs, keep the median. Record whether the helper appears as an InitPlan or
a per-row filter.

### M-10 · Unbounded queries, totals summed in the browser — **blocked on measurement**
Both portals `select('*')` with no `.limit()`, then reduce over every invoice to
produce two summary numbers.

**Fix:** `.range(0, 24)` with load-more, and a totals function. Use
`security invoker` so RLS still applies inside it — a `security definer`
function here would quietly reintroduce the cross-tenant leak.

```sql
create function public.company_invoice_totals(p_company_id uuid)
returns table (outstanding numeric, paid numeric)
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(amount) filter (where status <> 'paid'), 0),
         coalesce(sum(amount) filter (where status = 'paid'), 0)
  from public.invoices where company_id = p_company_id;
$$;
```

### M-13 · No audit trail on invoice state, no amount constraint
`markPaid` runs a bare `update({status:'paid'})`: no `updated_at`, no actor, no
history. `amount` has no `CHECK (amount >= 0)`; the only guard is a client-side
`parseFloat`.

**Fix:** `invoice_events` table written by a trigger, with no insert grant so it
is append-only from the application's view, plus the check constraint. Clients
should be able to read events for their own invoices — a client who can see when
an invoice was marked paid does not need to ask.

⚠️ `probe.mjs` inserts a mismatched invoice and a negative amount. Run its
cleanup SQL before applying the M-08 and M-13 constraints or they will fail.

### L-15 · Update attribution is dead code
`project_updates.author_id` is never set, and a client could not read a staff
profile anyway.

```sql
alter table public.project_updates alter column author_id set default auth.uid();
create view public.staff_directory as
  select id, full_name from public.profiles where role = 'staff';
grant select on public.staff_directory to authenticated;
```

The view gives clients staff display names without read access to `profiles`,
so emails stay hidden.

## Deliberately out of scope

Worth having ready, because an agency will ask what was left:

- **Soft deletes on files** — would make H-04 recoverable rather than prevented.
- **Per-staff roles** — the portal has one staff tier. Bolt's own notes flag it
  as an open question; a product decision, not a defect.
- **Server-side PDF generation and archival** — invoices render client-side, so
  there is no immutable record of what was sent. A real gap, named not fixed.
- **Dependency and infrastructure review** — not covered, and the report says so.
  Stating scope is what separates an assessment from a claim.

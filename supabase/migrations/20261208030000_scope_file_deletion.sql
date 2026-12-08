/*
# H-04: clients could delete the agency's files

## The problem

`files_delete` was `USING (is_staff() OR company_id = auth_company_id())`, and
the storage policy matched. Upload and delete were given the same condition, so
a client could delete agency deliverables and stored invoice PDFs for their
whole company, not merely their own uploads. No undo, no audit trail.

## The trap

`uploaded_by` was never set by the upload code, so scoping the delete policy to
it alone would have locked clients out of their own briefs too. The column
default fixes that at the database level, where the application cannot forget.

## Changes
- `uploaded_by` defaults to `auth.uid()`.
- Backfill is not attempted: existing rows keep a null `uploaded_by` and are
  therefore staff-only to delete, which is the safe direction.
- Insert requires non-staff callers to own the row they create.
- Delete is scoped to the uploader, or staff.
- The storage delete policy is scoped to the object owner, or staff.
*/

alter table public.files
  alter column uploaded_by set default auth.uid();

-- A client may only create a file row attributed to themselves.
drop policy if exists "files_insert" on public.files;
create policy "files_insert" on public.files for insert
to authenticated
with check (
  (public.is_staff() or company_id = public.auth_company_id())
  and (public.is_staff() or uploaded_by = auth.uid())
);

-- A client may only delete what they uploaded.
drop policy if exists "files_delete" on public.files;
create policy "files_delete" on public.files for delete
to authenticated
using (public.is_staff() or uploaded_by = auth.uid());

-- Same rule for the stored object itself.
drop policy if exists "portal_files_delete" on storage.objects;
create policy "portal_files_delete" on storage.objects for delete
to authenticated
using (
  bucket_id = 'portal-files'
  and (public.is_staff() or owner = auth.uid())
);

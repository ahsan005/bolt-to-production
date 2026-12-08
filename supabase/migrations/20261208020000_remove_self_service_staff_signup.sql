/*
# C-01 / H-02: remove self-service staff registration

## The problem

`app_config` held `staff_code = 'AGENCY-2024'`, inserted by a migration and
therefore committed to version control. `signup_profile(p_role, ...)` wrote
`role = 'staff'` for any caller presenting that string, and every read policy
begins `USING (public.is_staff() OR ...)`. One registration returned every
company, project, invoice and client email in the system.

`signup_profile` was written with the right instinct — the code check lives in
a SECURITY DEFINER function precisely so the role could not be chosen from the
browser. The gap is that a secret in a repository is not a secret.

## The approach

Delete the role parameter rather than guard it. A function named
`signup_client` that accepts no role cannot be asked to create staff, and
leaves no branch for anyone to re-enable later.

Staff accounts are created by an administrator. There is deliberately no
in-app path to privilege:

    update public.profiles set role = 'staff', company_id = null
    where email = 'person@agency.com';

## Changes
- Drop `signup_profile(text, text, text)`.
- Add `signup_client(p_full_name text, p_invite_code text)`, client-only, with
  an explicit guard against creating a second profile.
- Drop `app_config`, so no shared staff code is stored anywhere.
*/

-- ---------------------------------------------------------------------------
-- Remove the function that accepted a caller-chosen role
-- ---------------------------------------------------------------------------
drop function if exists public.signup_profile(text, text, text);

-- ---------------------------------------------------------------------------
-- Client-only registration
-- ---------------------------------------------------------------------------
create or replace function public.signup_client(
  p_full_name text,
  p_invite_code text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  -- Previously this was prevented only incidentally, by the primary key.
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Profile already exists';
  end if;

  select id into cid
  from public.companies
  where invite_code = p_invite_code;

  if cid is null then
    raise exception 'Invalid company invite code';
  end if;

  insert into public.profiles (id, email, full_name, role, company_id)
  values (auth.uid(), auth.email(), p_full_name, 'client', cid);
end;
$$;

revoke execute on function public.signup_client(text, text) from public, anon;
grant execute on function public.signup_client(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Remove the shared staff code entirely
-- ---------------------------------------------------------------------------
drop table if exists public.app_config;

/*
# H-05: the sign-up function was unthrottled and said which code was wrong

## The problem

`signup_profile` was granted to `authenticated` with no rate limit, and raised
three distinguishable errors — `Invalid staff access code`, `Invalid company
invite code`, `Invalid role`. The different messages told an attacker which
namespace they were searching, and nothing slowed them down. That is what
turned a weak committed secret into a guessable one.

## Changes
- `signup_attempts`: an attempt log, RLS on and no policies or grants, so it is
  reachable only from SECURITY DEFINER code.
- `signup_client` now records every attempt, refuses after 5 in 15 minutes, and
  returns one generic message whatever the reason. Failures come back as the
  function's result rather than as an error; see below.

## The trap: an exception erases its own evidence

The first draft of this fix logged the attempt and then raised on a bad code.
An exception rolls back the whole call, including the log row, so the counter
never moved and the throttle could never fire. The test caught it on first run.

Postgres cannot commit part of a function and then raise. So the failures
worth counting, a wrong code and the throttle itself, are returned as a value
instead of raised: the call completes, the attempt row commits, and the client
reads the message from the result. The function returns null on success.
`Not signed in` and `Profile already exists` still raise; they are not guesses
at a code and need no counting.

## The honest limit

Counting per `auth.uid()` is all Postgres can see here. It slows one account,
not a botnet rotating accounts. The real defence is that after C-01 there is no
staff code to guess at all; this is defence in depth for the client codes.

The generic message is worse for a confused real client, and that is the right
trade: the person who legitimately has a code is not the one making fifty
attempts.
*/

create table if not exists public.signup_attempts (
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);

create index if not exists signup_attempts_user_time_idx
  on public.signup_attempts (user_id, attempted_at desc);

alter table public.signup_attempts enable row level security;
-- Deliberately no policies and no grants: not reachable through the API.

-- The return type changes from void to text, which CREATE OR REPLACE cannot do.
drop function if exists public.signup_client(text, text);

create function public.signup_client(
  p_full_name text,
  p_invite_code text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
  recent int;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  insert into public.signup_attempts (user_id) values (auth.uid());

  select count(*) into recent
  from public.signup_attempts
  where user_id = auth.uid()
    and attempted_at > now() - interval '15 minutes';

  -- Returned, not raised: raising would roll back the attempt just logged.
  if recent > 5 then
    return 'Too many attempts, try again later';
  end if;

  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'Profile already exists';
  end if;

  select id into cid
  from public.companies
  where invite_code = p_invite_code;

  -- One message for every failure mode: no oracle.
  if cid is null then
    return 'Invalid or expired invite code';
  end if;

  insert into public.profiles (id, email, full_name, role, company_id)
  values (auth.uid(), auth.email(), p_full_name, 'client', cid);
  return null;
end;
$$;

revoke execute on function public.signup_client(text, text) from public, anon;
grant execute on function public.signup_client(text, text) to authenticated;

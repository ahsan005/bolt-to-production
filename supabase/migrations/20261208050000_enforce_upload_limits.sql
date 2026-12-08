/*
# H-06: uploads were entirely unvalidated

## The problem

Neither upload path checked anything: no accept filter, no MIME check, no size
limit, in the client or server-side. The storage policy only verified the first
folder segment. And `files.size_bytes` came from the client-supplied
`file.size`, then got displayed to users as fact.

Three separate problems: unbounded size is a cost and availability issue; an
unrestricted type means an .html or .svg served from your own domain can run
script in a user's session; and trusted client metadata means the figures in
your own interface are whatever the client said.

## Changes
- Bucket enforces a 10 MB cap and an allow-list of MIME types. This is the only
  layer that actually enforces, because the browser is not under our control.
- A trigger reads the real size from `storage.objects`, so `size_bytes` can no
  longer be asserted by the caller, and a row pointing at no object is refused.
- The trigger also requires the stored path to sit inside the row's own company
  folder. Without that check the trigger itself would leak the existence and
  size of another company's objects to anyone willing to guess a path.
*/

update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array[
      'application/pdf',
      'image/png',
      'image/jpeg',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
where id = 'portal-files';

create or replace function public.files_set_size()
returns trigger
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  s bigint;
begin
  -- Keep the trigger from becoming a probe for other companies' objects.
  if split_part(new.storage_path, '/', 1) is distinct from new.company_id::text then
    raise exception 'Storage path must sit inside the company folder';
  end if;

  select (metadata->>'size')::bigint into s
  from storage.objects
  where bucket_id = 'portal-files'
    and name = new.storage_path;

  if s is null then
    raise exception 'No stored object at that path';
  end if;

  new.size_bytes := s;
  return new;
end;
$$;

drop trigger if exists files_set_size on public.files;
create trigger files_set_size
before insert on public.files
for each row execute function public.files_set_size();

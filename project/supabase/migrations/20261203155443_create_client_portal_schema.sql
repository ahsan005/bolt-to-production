/*
# Create marketing agency client portal schema

1. New Tables
- `profiles` - one per signed-in user. `role` is 'staff' (agency side) or 'client' (customer side). Clients are linked to exactly one `company_id`.
- `companies` - client companies. Each has an `invite_code` that staff share with the client so the client can sign up and be linked to the company.
- `app_config` - private key/value store holding the staff sign-up access code. Not exposed to any client role.
- `projects` - a marketing project for a company, with a status (planning, in_progress, review, completed, on_hold).
- `invoices` - an invoice for a company (optionally tied to a project), with amount, status (draft, sent, paid) and an optional stored file for download.
- `project_updates` - progress updates posted by staff on a project.
- `files` - metadata for documents (briefs, deliverables, invoice PDFs) stored in a private storage bucket.

2. Security
- RLS enabled on every table.
- Helper SECURITY DEFINER functions: `is_staff()` and `auth_company_id()` and `signup_profile(...)` which validates access/invite codes server-side at sign-up.
- Staff see everything. Clients can only select rows belonging to their own company.
- Clients can upload file records into their own company; only staff can create/modify projects, invoices, updates, and companies.
- Storage bucket `portal-files` (private) with folder-per-company policies.

3. Grants
- SELECT on `profiles` to authenticated. CRUD grants to `authenticated` on the tables each role uses per the policies above. `app_config` stays private.
*/

-- ---------------- Profiles ----------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'client' CHECK (role IN ('staff', 'client')),
  company_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------- Companies ----------------
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  invite_code text NOT NULL UNIQUE DEFAULT 'INV-' || upper(substr(md5(random()::text), 1, 8)),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_fk FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE SET NULL;

-- ---------------- Private config (staff sign-up code) ----------------
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO public.app_config (key, value)
VALUES ('staff_code', 'AGENCY-2024')
ON CONFLICT (key) DO NOTHING;

-- ---------------- Projects ----------------
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'in_progress', 'review', 'completed', 'on_hold')),
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------- Invoices ----------------
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  number text NOT NULL,
  amount numeric(12, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('draft', 'sent', 'paid')),
  issued_date date NOT NULL DEFAULT current_date,
  due_date date,
  file_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------- Project updates ----------------
CREATE TABLE IF NOT EXISTS public.project_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------- Files ----------------
CREATE TABLE IF NOT EXISTS public.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  name text NOT NULL,
  storage_path text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS projects_company_idx ON public.projects (company_id);
CREATE INDEX IF NOT EXISTS invoices_company_idx ON public.invoices (company_id);
CREATE INDEX IF NOT EXISTS project_updates_project_idx ON public.project_updates (project_id);
CREATE INDEX IF NOT EXISTS files_company_idx ON public.files (company_id);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

-- ---------------- Helper functions ----------------
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'staff'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT company_id FROM public.profiles WHERE id = auth.uid();
$$;

-- Server-side sign-up gate: validates the staff access code or a company invite
-- code before creating the profile, so role/company cannot be chosen freely.
CREATE OR REPLACE FUNCTION public.signup_profile(p_role text, p_full_name text, p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cid uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  IF p_role = 'staff' THEN
    IF p_code IS DISTINCT FROM (SELECT value FROM public.app_config WHERE key = 'staff_code') THEN
      RAISE EXCEPTION 'Invalid staff access code';
    END IF;
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (auth.uid(), auth.email(), p_full_name, 'staff');
  ELSIF p_role = 'client' THEN
    SELECT id INTO cid FROM public.companies WHERE invite_code = p_code;
    IF cid IS NULL THEN
      RAISE EXCEPTION 'Invalid company invite code';
    END IF;
    INSERT INTO public.profiles (id, email, full_name, role, company_id)
    VALUES (auth.uid(), auth.email(), p_full_name, 'client', cid);
  ELSE
    RAISE EXCEPTION 'Invalid role';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_staff() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.auth_company_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_company_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.signup_profile(text, text, text) TO authenticated;

-- ---------------- Profiles policies ----------------
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
TO authenticated
USING (auth.uid() = id OR public.is_staff());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()) AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid()));

GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

-- ---------------- Companies policies ----------------
DROP POLICY IF EXISTS "companies_select" ON public.companies;
CREATE POLICY "companies_select" ON public.companies FOR SELECT
TO authenticated
USING (public.is_staff() OR id = public.auth_company_id());

DROP POLICY IF EXISTS "companies_staff_insert" ON public.companies;
CREATE POLICY "companies_staff_insert" ON public.companies FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "companies_staff_update" ON public.companies;
CREATE POLICY "companies_staff_update" ON public.companies FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "companies_staff_delete" ON public.companies;
CREATE POLICY "companies_staff_delete" ON public.companies FOR DELETE
TO authenticated
USING (public.is_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;

-- ---------------- Projects policies ----------------
DROP POLICY IF EXISTS "projects_select" ON public.projects;
CREATE POLICY "projects_select" ON public.projects FOR SELECT
TO authenticated
USING (public.is_staff() OR company_id = public.auth_company_id());

DROP POLICY IF EXISTS "projects_staff_insert" ON public.projects;
CREATE POLICY "projects_staff_insert" ON public.projects FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "projects_staff_update" ON public.projects;
CREATE POLICY "projects_staff_update" ON public.projects FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "projects_staff_delete" ON public.projects;
CREATE POLICY "projects_staff_delete" ON public.projects FOR DELETE
TO authenticated
USING (public.is_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;

-- ---------------- Invoices policies ----------------
DROP POLICY IF EXISTS "invoices_select" ON public.invoices;
CREATE POLICY "invoices_select" ON public.invoices FOR SELECT
TO authenticated
USING (public.is_staff() OR company_id = public.auth_company_id());

DROP POLICY IF EXISTS "invoices_staff_insert" ON public.invoices;
CREATE POLICY "invoices_staff_insert" ON public.invoices FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "invoices_staff_update" ON public.invoices;
CREATE POLICY "invoices_staff_update" ON public.invoices FOR UPDATE
TO authenticated
USING (public.is_staff())
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "invoices_staff_delete" ON public.invoices;
CREATE POLICY "invoices_staff_delete" ON public.invoices FOR DELETE
TO authenticated
USING (public.is_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;

-- ---------------- Project updates policies ----------------
DROP POLICY IF EXISTS "updates_select" ON public.project_updates;
CREATE POLICY "updates_select" ON public.project_updates FOR SELECT
TO authenticated
USING (
  public.is_staff()
  OR EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = project_id AND p.company_id = public.auth_company_id()
  )
);

DROP POLICY IF EXISTS "updates_staff_insert" ON public.project_updates;
CREATE POLICY "updates_staff_insert" ON public.project_updates FOR INSERT
TO authenticated
WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "updates_staff_delete" ON public.project_updates;
CREATE POLICY "updates_staff_delete" ON public.project_updates FOR DELETE
TO authenticated
USING (public.is_staff());

GRANT SELECT, INSERT, DELETE ON public.project_updates TO authenticated;

-- ---------------- Files policies ----------------
DROP POLICY IF EXISTS "files_select" ON public.files;
CREATE POLICY "files_select" ON public.files FOR SELECT
TO authenticated
USING (public.is_staff() OR company_id = public.auth_company_id());

-- Clients may add file records to their own company (briefs they upload).
DROP POLICY IF EXISTS "files_insert" ON public.files;
CREATE POLICY "files_insert" ON public.files FOR INSERT
TO authenticated
WITH CHECK (public.is_staff() OR company_id = public.auth_company_id());

DROP POLICY IF EXISTS "files_delete" ON public.files;
CREATE POLICY "files_delete" ON public.files FOR DELETE
TO authenticated
USING (public.is_staff() OR company_id = public.auth_company_id());

GRANT SELECT, INSERT, DELETE ON public.files TO authenticated;

-- ---------------- Storage bucket ----------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('portal-files', 'portal-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "portal_files_select" ON storage.objects;
CREATE POLICY "portal_files_select" ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'portal-files'
  AND (
    public.is_staff()
    OR ((storage.foldername(name))[1] = public.auth_company_id()::text)
  )
);

DROP POLICY IF EXISTS "portal_files_insert" ON storage.objects;
CREATE POLICY "portal_files_insert" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'portal-files'
  AND (
    public.is_staff()
    OR ((storage.foldername(name))[1] = public.auth_company_id()::text)
  )
);

DROP POLICY IF EXISTS "portal_files_delete" ON storage.objects;
CREATE POLICY "portal_files_delete" ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'portal-files'
  AND (
    public.is_staff()
    OR ((storage.foldername(name))[1] = public.auth_company_id()::text)
  )
);

-- ---------------- Demo seed data ----------------
INSERT INTO public.companies (id, name, invite_code)
VALUES ('11111111-1111-1111-1111-111111111111', 'Acme Coffee Co.', 'ACME-CLIENT-1')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.projects (id, company_id, name, description, status, due_date)
VALUES
  ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Spring Campaign Launch', 'Multi-channel campaign: social, email and paid search for the spring product launch.', 'in_progress', current_date + 30),
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Website Redesign', 'Full redesign of acmecoffee.com with a new brand system.', 'review', current_date + 60)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.invoices (company_id, project_id, number, amount, status, issued_date, due_date)
VALUES
  ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'INV-2026-001', 4800.00, 'sent', current_date - 10, current_date + 20),
  ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333', 'INV-2026-002', 7500.00, 'paid', current_date - 40, current_date - 10);

INSERT INTO public.project_updates (project_id, body)
VALUES
  ('22222222-2222-2222-2222-222222222222', 'Creative concepts approved. Moving into production on all video assets this week.'),
  ('22222222-2222-2222-2222-222222222222', 'Email sequence drafted — 5 emails ready for your review.'),
  ('33333333-3333-3333-3333-333333333333', 'Homepage and product page designs are in review. Feedback round closes Friday.');

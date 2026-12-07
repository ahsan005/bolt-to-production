import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: 'staff' | 'client';
  company_id: string | null;
  created_at: string;
};

export type Company = {
  id: string;
  name: string;
  invite_code: string;
  created_at: string;
};

export type Project = {
  id: string;
  company_id: string;
  name: string;
  description: string;
  status: 'planning' | 'in_progress' | 'review' | 'completed' | 'on_hold';
  due_date: string | null;
  created_at: string;
};

export type Invoice = {
  id: string;
  company_id: string;
  project_id: string | null;
  number: string;
  amount: number;
  status: 'draft' | 'sent' | 'paid';
  issued_date: string;
  due_date: string | null;
  file_path: string | null;
  created_at: string;
};

export type ProjectUpdate = {
  id: string;
  project_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
};

export type PortalFile = {
  id: string;
  company_id: string;
  project_id: string | null;
  name: string;
  storage_path: string;
  size_bytes: number;
  uploaded_by: string | null;
  created_at: string;
};

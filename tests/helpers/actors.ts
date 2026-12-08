/**
 * The cast every security test needs: one staff account and two client
 * accounts in different companies.
 *
 * Fixtures are created with the admin client, not through the application's
 * own sign-up flow. That is deliberate: after C-01 there is no in-app path to
 * a staff account, which is the point of the fix.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, anonClient, uniq } from './stack';

export type Actor = {
  client: SupabaseClient;
  userId: string;
  email: string;
  password: string;
  companyId: string | null;
};

export type Company = { id: string; name: string; inviteCode: string };

async function createUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`createUser(${email}): ${error.message}`);
  return data.user!.id;
}

async function signIn(email: string, password: string) {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`signIn(${email}): ${error.message}`);
  return client;
}

export async function createCompany(name = uniq('Company')): Promise<Company> {
  const inviteCode = uniq('INV').toUpperCase();
  const { data, error } = await admin
    .from('companies')
    .insert({ name, invite_code: inviteCode })
    .select('id, name, invite_code')
    .single();
  if (error) throw new Error(`createCompany: ${error.message}`);
  return { id: data.id, name: data.name, inviteCode: data.invite_code };
}

export async function createStaff(): Promise<Actor> {
  const email = `${uniq('staff')}@example.test`;
  const password = uniq('Pw!9');
  const userId = await createUser(email, password);
  const { error } = await admin
    .from('profiles')
    .insert({ id: userId, email, full_name: 'Test Staff', role: 'staff' });
  if (error) throw new Error(`createStaff profile: ${error.message}`);
  return { client: await signIn(email, password), userId, email, password, companyId: null };
}

export async function createClientUser(companyId: string): Promise<Actor> {
  const email = `${uniq('client')}@example.test`;
  const password = uniq('Pw!9');
  const userId = await createUser(email, password);
  const { error } = await admin.from('profiles').insert({
    id: userId,
    email,
    full_name: 'Test Client',
    role: 'client',
    company_id: companyId,
  });
  if (error) throw new Error(`createClientUser profile: ${error.message}`);
  return { client: await signIn(email, password), userId, email, password, companyId };
}

export type TwoTenants = {
  staff: Actor;
  clientA: Actor;
  clientB: Actor;
  companyA: Company;
  companyB: Company;
};

/** Two tenants, each with one client user, plus a staff account. */
export async function seedTwoTenants(): Promise<TwoTenants> {
  const companyA = await createCompany(uniq('Acme'));
  const companyB = await createCompany(uniq('Beta'));
  const [staff, clientA, clientB] = await Promise.all([
    createStaff(),
    createClientUser(companyA.id),
    createClientUser(companyB.id),
  ]);
  return { staff, clientA, clientB, companyA, companyB };
}

/** A project and an invoice belonging to a company, created as staff would. */
export async function seedWork(companyId: string) {
  const { data: project, error: pErr } = await admin
    .from('projects')
    .insert({ company_id: companyId, name: uniq('Project'), description: 'fixture' })
    .select('id')
    .single();
  if (pErr) throw new Error(`seedWork project: ${pErr.message}`);

  const { data: invoice, error: iErr } = await admin
    .from('invoices')
    .insert({
      company_id: companyId,
      project_id: project.id,
      number: uniq('INV'),
      amount: 1234.56,
      status: 'sent',
    })
    .select('id')
    .single();
  if (iErr) throw new Error(`seedWork invoice: ${iErr.message}`);

  return { projectId: project.id as string, invoiceId: invoice.id as string };
}

/**
 * Put a real object in the bucket. Needed because the H-06 trigger reads the
 * true size from storage and refuses a `files` row with no object behind it.
 * Uploading through the given client sets storage's `owner` to that user,
 * which the delete policy relies on.
 */
export async function uploadObject(
  client: SupabaseClient,
  path: string,
  bytes = 512,
  contentType = 'application/pdf'
) {
  const body = new Blob([new Uint8Array(bytes)], { type: contentType });
  const { error } = await client.storage
    .from('portal-files')
    .upload(path, body, { contentType, upsert: true });
  if (error) throw new Error(`uploadObject(${path}): ${error.message}`);
  return path;
}

/** A path inside a company's folder, which the storage policies require. */
export const objectPath = (companyId: string, folder: string, ext = '.pdf') =>
  `${companyId}/${folder}/${uniq('obj')}${ext}`;

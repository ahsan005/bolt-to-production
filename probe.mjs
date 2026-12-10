#!/usr/bin/env node
/**
 * probe.mjs - verification probes for the client portal audit.
 *
 * Confirms or kills each candidate finding against the RUNNING app, and prints
 * the raw request/response so the output can be pasted into AUDIT.md as
 * evidence. A finding is not a finding until it appears here.
 *
 * This script WRITES DATA and CREATES AN ACCOUNT. Run it only against a
 * throwaway Supabase project. It refuses to run without --confirm.
 *
 * Setup:
 *   Two client accounts in different companies, plus one staff account.
 *
 *   export SUPABASE_URL=...            # from .env
 *   export SUPABASE_ANON_KEY=...       # from .env
 *   export CLIENT_A_EMAIL=...  CLIENT_A_PASSWORD=...   # Acme Coffee Co.
 *   export CLIENT_B_EMAIL=...  CLIENT_B_PASSWORD=...   # Beta Logistics
 *   export STAFF_EMAIL=...     STAFF_PASSWORD=...
 *   export STAFF_CODE=AGENCY-2024
 *
 *   node probe.mjs --confirm
 */

import { createClient } from '@supabase/supabase-js';

const need = (k) => {
  const v = process.env[k];
  if (!v) {
    console.error(`Missing env var: ${k}`);
    process.exit(1);
  }
  return v;
};

if (!process.argv.includes('--confirm')) {
  console.error(
    'This script writes data and creates an account. Re-run with --confirm\n' +
      'against a throwaway Supabase project only.'
  );
  process.exit(1);
}

const URL = need('SUPABASE_URL');
const ANON = need('SUPABASE_ANON_KEY');
const STAFF_CODE = process.env.STAFF_CODE ?? 'AGENCY-2024';

const fresh = () => createClient(URL, ANON, { auth: { persistSession: false } });

async function session(email, password) {
  const db = fresh();
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  const { data } = await db.auth.getUser();
  const { data: profile } = await db
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();
  return { db, user: data.user, profile };
}

const results = [];
function record(id, title, verdict, evidence) {
  results.push({ id, title, verdict });
  const mark =
    verdict === 'CONFIRMED' ? '[CONFIRMED]' : verdict === 'CLEAN' ? '[CLEAN]' : '[NOT REPRODUCED]';
  console.log(`\n${mark} ${id} - ${title}`);
  for (const line of evidence) console.log(`    ${line}`);
}

// ---------------------------------------------------------------------------

async function probeTenantIsolation(a) {
  const cid = a.profile.company_id;
  const out = [];
  let leaked = 0;
  for (const table of ['projects', 'invoices', 'files']) {
    const { data, error } = await a.db.from(table).select('company_id');
    if (error) {
      out.push(`${table}: error ${error.message}`);
      continue;
    }
    const foreign = (data ?? []).filter((r) => r.company_id !== cid).length;
    leaked += foreign;
    out.push(`${table}: ${data.length} rows returned, ${foreign} belonging to another company`);
  }
  record(
    'RLS-BASE',
    'Tenant isolation at the database layer',
    leaked === 0 ? 'CLEAN' : 'CONFIRMED',
    out
  );
}

async function probeInviteCodeExposure(a) {
  const { data, error } = await a.db.from('companies').select('*');
  if (error) return record('H-03', 'Client can read company invite code', 'NOT REPRODUCED', [error.message]);
  const row = (data ?? [])[0] ?? {};
  const exposed = Object.prototype.hasOwnProperty.call(row, 'invite_code') && row.invite_code;
  record('H-03', 'Client can read company invite code', exposed ? 'CONFIRMED' : 'NOT REPRODUCED', [
    `rows returned: ${data?.length ?? 0}`,
    `keys in payload: ${Object.keys(row).join(', ')}`,
    exposed ? `invite_code read as a client: ${row.invite_code}` : 'invite_code absent from payload',
  ]);
}

async function probeStaffSelfSignup() {
  const email = `probe-staff-${Date.now()}@example.com`;
  const password = `Pw-${Math.random().toString(36).slice(2)}!9`;
  const db = fresh();

  const up = await db.auth.signUp({ email, password, options: { data: { full_name: 'Probe Staff' } } });
  if (up.error) return record('C-01', 'Anyone can register as agency staff', 'NOT REPRODUCED', [
    `signUp refused: ${up.error.message}`,
  ]);

  const si = await db.auth.signInWithPassword({ email, password });
  if (si.error) return record('C-01', 'Anyone can register as agency staff', 'NOT REPRODUCED', [
    `sign-in after signUp refused: ${si.error.message} (email confirmation may be on)`,
  ]);

  const rpc = await db.rpc('signup_profile', {
    p_role: 'staff',
    p_full_name: 'Probe Staff',
    p_code: STAFF_CODE,
  });
  if (rpc.error) return record('C-01', 'Anyone can register as agency staff', 'NOT REPRODUCED', [
    `signup_profile refused: ${rpc.error.message}`,
  ]);

  const companies = await db.from('companies').select('id, name, invite_code');
  const invoices = await db.from('invoices').select('id, company_id, amount');
  const profiles = await db.from('profiles').select('id, email, role, company_id');
  const total = (invoices.data ?? []).reduce((s, i) => s + Number(i.amount), 0);

  record('C-01', 'Anyone can register as agency staff', 'CONFIRMED', [
    `registered ${email} as role=staff using code "${STAFF_CODE}"`,
    `companies visible: ${companies.data?.length ?? 0} -> ${(companies.data ?? []).map((c) => c.name).join(', ')}`,
    `invoices visible: ${invoices.data?.length ?? 0}, total value ${total.toFixed(2)}`,
    `profiles visible: ${profiles.data?.length ?? 0} (client names and emails)`,
    `invite codes read: ${(companies.data ?? []).map((c) => c.invite_code).join(', ')}`,
  ]);
  return email;
}

async function probeClientDeletesFile(a) {
  const { data } = await a.db.from('files').select('*').limit(5);
  const target = (data ?? []).find((f) => f.uploaded_by !== a.user.id) ?? (data ?? [])[0];
  if (!target)
    return record('H-04', 'Client can delete agency files', 'NOT REPRODUCED', [
      'no file rows present - upload one as staff first, then re-run',
    ]);

  const del = await a.db.from('files').delete().eq('id', target.id).select();
  const removed = (del.data ?? []).length > 0;
  record('H-04', 'Client can delete agency files', removed ? 'CONFIRMED' : 'NOT REPRODUCED', [
    `target file: ${target.name} (uploaded_by ${target.uploaded_by ?? 'null'})`,
    removed
      ? 'delete succeeded - a client removed a file row for their whole company'
      : `delete refused: ${del.error?.message ?? 'no rows affected'}`,
  ]);
}

async function probeSignupOracle(a) {
  const messages = new Set();
  const t0 = Date.now();
  const attempts = 50;
  for (let i = 0; i < attempts; i++) {
    const r = await a.db.rpc('signup_profile', {
      p_role: i % 2 ? 'staff' : 'client',
      p_full_name: 'x',
      p_code: `wrong-${i}`,
    });
    if (r.error) messages.add(r.error.message);
  }
  const ms = Date.now() - t0;
  record('H-05', 'Sign-up RPC is unthrottled and leaks which code was wrong', messages.size > 1 ? 'CONFIRMED' : 'NOT REPRODUCED', [
    `${attempts} wrong-code attempts in ${ms}ms (${(ms / attempts).toFixed(0)}ms each), no lockout observed`,
    `distinct error messages: ${[...messages].map((m) => `"${m}"`).join(' | ')}`,
  ]);
}

async function probeProjectCompanyMismatch(staff, a, b) {
  const { data: bProjects } = await staff.db
    .from('projects')
    .select('id, company_id')
    .eq('company_id', b.profile.company_id)
    .limit(1);
  const foreign = (bProjects ?? [])[0];
  if (!foreign)
    return record('M-08', 'project_id not validated against company_id', 'NOT REPRODUCED', [
      'no project found for company B',
    ]);

  const number = `PROBE-MISMATCH-${Date.now()}`;
  const ins = await staff.db
    .from('invoices')
    .insert({
      company_id: a.profile.company_id,
      project_id: foreign.id,
      number,
      amount: 1,
      status: 'draft',
    })
    .select();
  const accepted = (ins.data ?? []).length > 0;
  record('M-08', 'project_id not validated against company_id', accepted ? 'CONFIRMED' : 'NOT REPRODUCED', [
    `invoice for company ${a.profile.company_id} referencing project ${foreign.id} of company ${foreign.company_id}`,
    accepted ? `accepted, invoice ${number}` : `refused: ${ins.error?.message}`,
  ]);
}

async function probeNegativeAmount(staff, a) {
  const number = `PROBE-NEG-${Date.now()}`;
  const ins = await staff.db
    .from('invoices')
    .insert({ company_id: a.profile.company_id, number, amount: -4200, status: 'sent' })
    .select();
  const accepted = (ins.data ?? []).length > 0;
  record('M-13', 'No database guard on invoice amount', accepted ? 'CONFIRMED' : 'NOT REPRODUCED', [
    accepted
      ? `invoice ${number} stored with amount -4200 - client-side parseFloat check bypassed`
      : `refused: ${ins.error?.message}`,
  ]);
}

async function probeRawErrorLeak(staff, a) {
  const ins = await staff.db
    .from('invoices')
    .insert({ company_id: a.profile.company_id, number: null, amount: 1, status: 'sent' })
    .select();
  record('M-11', 'Raw database errors reach the user interface', ins.error ? 'CONFIRMED' : 'NOT REPRODUCED', [
    'the string below is what setError() renders verbatim in the portal:',
    `"${ins.error?.message ?? '(no error)'}"`,
    ins.error?.details ? `details: ${ins.error.details}` : '',
  ].filter(Boolean));
}

async function probeFalseSizeBytes(a) {
  const ins = await a.db
    .from('files')
    .insert({
      company_id: a.profile.company_id,
      name: 'probe-false-size.pdf',
      storage_path: `${a.profile.company_id}/briefs/probe-false-size.pdf`,
      size_bytes: 1,
    })
    .select();
  const accepted = (ins.data ?? []).length > 0;
  record('H-06', 'File metadata is client-supplied and unvalidated', accepted ? 'CONFIRMED' : 'NOT REPRODUCED', [
    accepted
      ? 'client inserted a files row with size_bytes=1 and a storage_path pointing at no real object'
      : `refused: ${ins.error?.message}`,
  ]);
}

// ---------------------------------------------------------------------------

async function main() {
  console.log(`Probing ${URL}\n${'='.repeat(60)}`);

  const a = await session(need('CLIENT_A_EMAIL'), need('CLIENT_A_PASSWORD'));
  const b = await session(need('CLIENT_B_EMAIL'), need('CLIENT_B_PASSWORD'));
  const staff = await session(need('STAFF_EMAIL'), need('STAFF_PASSWORD'));

  if (a.profile?.company_id === b.profile?.company_id)
    throw new Error('CLIENT_A and CLIENT_B are in the same company - the isolation probes need two');
  if (staff.profile?.role !== 'staff') throw new Error('STAFF_EMAIL is not a staff account');

  await probeTenantIsolation(a);
  await probeInviteCodeExposure(a);
  const createdStaff = await probeStaffSelfSignup();
  await probeClientDeletesFile(a);
  await probeSignupOracle(a);
  await probeProjectCompanyMismatch(staff, a, b);
  await probeNegativeAmount(staff, a);
  await probeRawErrorLeak(staff, a);
  await probeFalseSizeBytes(a);

  console.log(`\n${'='.repeat(60)}\nSummary`);
  for (const r of results) console.log(`  ${r.verdict.padEnd(16)} ${r.id}  ${r.title}`);

  console.log('\nCleanup SQL:');
  console.log("  delete from public.invoices where number like 'PROBE-%';");
  console.log("  delete from public.files where name = 'probe-false-size.pdf';");
  if (createdStaff) console.log(`  -- then delete the auth user ${createdStaff} in the dashboard`);
}

main().catch((e) => {
  console.error(`\nAborted: ${e.message}`);
  process.exit(1);
});

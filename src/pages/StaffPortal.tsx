import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CircleDollarSign,
  ClipboardList,
  FileText,
  FolderKanban,
  Loader2,
  MessageSquarePlus,
  Plus,
  Send,
  Upload,
} from 'lucide-react';
import { supabase, type Company, type Invoice, type Project, type ProjectUpdate, type PortalFile } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { generateInvoicePdf } from '../lib/invoice-pdf';
import { checkUpload, toUserMessage, UPLOAD_ACCEPT } from '../lib/errors';
import {
  Field,
  Modal,
  ModalButtons,
  StatusBadge,
  formatDate,
  formatBytes,
  formatMoney,
  inputCls,
} from '../components/ui';

type NewProject = { name: string; description: string; status: string; due_date: string };
type NewInvoice = { number: string; amount: string; status: string; due_date: string; project_id: string };
type CompanyDetail = {
  company: Company;
  projects: Project[];
  invoices: Invoice[];
  files: PortalFile[];
  updates: (ProjectUpdate & { project_name?: string })[];
};

export default function StaffPortal() {
  const { profile } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<CompanyDetail | null>(null);

  const loadCompanies = useCallback(async () => {
    const { data, error } = await supabase.from('companies').select('*').order('name');
    if (error) setError(toUserMessage(error));
    else setCompanies((data ?? []) as Company[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openCompany = async (company: Company) => {
    const cid = company.id;
    const [projectsRes, invoicesRes, filesRes] = await Promise.all([
      supabase.from('projects').select('*').eq('company_id', cid).order('created_at', { ascending: false }),
      supabase.from('invoices').select('*').eq('company_id', cid).order('created_at', { ascending: false }),
      supabase.from('files').select('*').eq('company_id', cid).order('created_at', { ascending: false }),
    ]);
    const projects = (projectsRes.data ?? []) as Project[];
    const updatesRes = projects.length
      ? await supabase
          .from('project_updates')
          .select('*')
          .in('project_id', projects.map((p) => p.id))
          .order('created_at', { ascending: false })
      : { data: [] as ProjectUpdate[] };
    setDetail({
      company,
      projects,
      invoices: (invoicesRes.data ?? []) as Invoice[],
      files: (filesRes.data ?? []) as PortalFile[],
      updates: (updatesRes.data ?? []) as (ProjectUpdate & { project_name?: string })[],
    });
  };

  const createCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await supabase
      .from('companies')
      .insert({ name: newCompanyName.trim() })
      .select()
      .single();
    setBusy(false);
    if (error) {
      setError(toUserMessage(error));
      return;
    }
    setShowNewCompany(false);
    setNewCompanyName('');
    loadCompanies();
    if (data) openCompany(data as Company);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Clients</h1>
          <p className="text-sm text-slate-500 mt-1">
            Welcome back, {profile?.full_name || profile?.email}
          </p>
        </div>
        <button
          onClick={() => setShowNewCompany(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" /> New client
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {companies.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <Building2 className="w-10 h-10 text-stone-300 mx-auto mb-3" />
          <p className="font-medium text-slate-700">No client companies yet</p>
          <p className="text-sm text-slate-500 mt-1">
            Create your first client to add projects and invoices.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {companies.map((c) => (
            <button
              key={c.id}
              onClick={() => openCompany(c)}
              className="text-left bg-white rounded-2xl border border-stone-200 p-6 hover:border-slate-400 hover:shadow-sm transition-all group"
            >
              <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center mb-4">
                <Building2 className="w-5 h-5 text-emerald-700" />
              </div>
              <p className="font-semibold text-slate-900 group-hover:text-slate-700">{c.name}</p>
              <p className="text-xs text-slate-500 mt-1">Invite code: {c.invite_code}</p>
              <p className="text-xs text-slate-400 mt-3">Opened {formatDate(c.created_at)}</p>
            </button>
          ))}
        </div>
      )}

      {showNewCompany && (
        <Modal title="New client company" onClose={() => setShowNewCompany(false)}>
          <form onSubmit={createCompany} className="space-y-4">
            <Field label="Company name">
              <input
                type="text"
                required
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                placeholder="Acme Coffee Co."
                className={inputCls}
              />
            </Field>
            <ModalButtons busy={busy} label="Create client" onClose={() => setShowNewCompany(false)} />
          </form>
        </Modal>
      )}

      {detail && (
        <CompanyDrawer
          detail={detail}
          onClose={() => setDetail(null)}
          onChanged={() => {
            loadCompanies();
            openCompany(detail.company);
          }}
        />
      )}
    </div>
  );
}

function CompanyDrawer({
  detail,
  onClose,
  onChanged,
}: {
  detail: CompanyDetail;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outstanding = detail.invoices
    .filter((i) => i.status !== 'paid')
    .reduce((sum, i) => sum + Number(i.amount), 0);
  const paid = detail.invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + Number(i.amount), 0);

  const markPaid = async (invoice: Invoice) => {
    setError(null);
    const { error } = await supabase.from('invoices').update({ status: 'paid' }).eq('id', invoice.id);
    if (error) setError(toUserMessage(error));
    else onChanged();
  };

  const downloadInvoice = async (invoice: Invoice) => {
    if (!invoice.file_path) return;
    const { data, error } = await supabase.storage
      .from('portal-files')
      .download(invoice.file_path);
    if (error || !data) {
      setError('Could not download the invoice file.');
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = invoice.file_path.split('/').pop() ?? 'invoice';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPdf = (invoice: Invoice) => {
    const project = detail.projects.find((p) => p.id === invoice.project_id);
    generateInvoicePdf({ invoice, company: detail.company, projectName: project?.name ?? null });
  };

  const uploadInvoiceFile = async (invoice: Invoice, file: File) => {
    setError(null);
    const problem = checkUpload(file);
    if (problem) {
      setError(problem);
      return;
    }
    const path = `${invoice.company_id}/invoices/${invoice.id}-${file.name}`;
    const up = await supabase.storage.from('portal-files').upload(path, file, { upsert: true });
    if (up.error) {
      setError(toUserMessage(up.error));
      return;
    }
    const { error: dbError } = await supabase.from('invoices').update({ file_path: path }).eq('id', invoice.id);
    if (dbError) setError(toUserMessage(dbError));
    else onChanged();
  };

  return (
    <div className="fixed inset-0 z-40 bg-stone-100 overflow-y-auto">
      <div className="max-w-5xl mx-auto p-6 lg:p-10">
        <button
          onClick={onClose}
          className="text-sm text-slate-500 hover:text-slate-800 mb-6 flex items-center gap-1"
        >
          ← All clients
        </button>

        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{detail.company.name}</h1>
            <p className="text-sm text-slate-500 mt-1">
              Share this invite code with the client so they can sign up:
              <span className="ml-1.5 font-mono bg-stone-200/70 rounded px-1.5 py-0.5 text-slate-800">
                {detail.company.invite_code}
              </span>
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setShowNewProject(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
            >
              <Plus className="w-4 h-4" /> New project
            </button>
            <button
              onClick={() => setShowNewInvoice(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-slate-800 text-sm font-medium"
            >
              <Plus className="w-4 h-4" /> New invoice
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Summary */}
        <div className="grid gap-4 sm:grid-cols-3 mb-10">
          <div className="bg-white rounded-2xl border border-stone-200 p-5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <FolderKanban className="w-4 h-4" /> Active projects
            </div>
            <p className="text-2xl font-semibold text-slate-900">
              {detail.projects.filter((p) => p.status !== 'completed').length}
              <span className="text-sm text-slate-400 font-normal"> / {detail.projects.length}</span>
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-stone-200 p-5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <CircleDollarSign className="w-4 h-4" /> Outstanding
            </div>
            <p className="text-2xl font-semibold text-slate-900">{formatMoney(outstanding)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-stone-200 p-5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <ClipboardList className="w-4 h-4" /> Paid to date
            </div>
            <p className="text-2xl font-semibold text-slate-900">{formatMoney(paid)}</p>
          </div>
        </div>

        {/* Projects */}
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">Projects</h2>
          {detail.projects.length === 0 ? (
            <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
              No projects yet for this client.
            </p>
          ) : (
            <div className="space-y-4">
              {detail.projects.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-stone-200 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{p.name}</p>
                      <p className="text-sm text-slate-500 mt-1 max-w-xl">{p.description}</p>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                  {p.due_date && (
                    <p className="text-xs text-slate-400 mt-3">Due {formatDate(p.due_date)}</p>
                  )}
                  <UpdatesSection
                    project={p}
                    updates={detail.updates.filter((u) => u.project_id === p.id)}
                    onChanged={onChanged}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Invoices */}
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">Invoices</h2>
          {detail.invoices.length === 0 ? (
            <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
              No invoices yet for this client.
            </p>
          ) : (
            <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
              {detail.invoices.map((inv) => (
                <div key={inv.id} className="p-5 flex flex-wrap items-center gap-4">
                  <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4 text-slate-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900 text-sm">{inv.number}</p>
                    <p className="text-xs text-slate-500">
                      Issued {formatDate(inv.issued_date)}
                      {inv.due_date ? ` · Due ${formatDate(inv.due_date)}` : ''}
                    </p>
                  </div>
                  <p className="font-semibold text-slate-900 text-sm">{formatMoney(Number(inv.amount))}</p>
                  <StatusBadge status={inv.status} />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => downloadPdf(inv)}
                      className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
                    >
                      PDF
                    </button>
                    {inv.file_path && (
                      <button
                        onClick={() => downloadInvoice(inv)}
                        className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
                      >
                        Download
                      </button>
                    )}
                    <label className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50 cursor-pointer flex items-center gap-1">
                      <Upload className="w-3 h-3" /> PDF
                      <input
                        type="file"
                        accept={UPLOAD_ACCEPT}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadInvoiceFile(inv, f);
                        }}
                      />
                    </label>
                    {inv.status !== 'paid' && (
                      <button
                        onClick={() => markPaid(inv)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                      >
                        Mark paid
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Files */}
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">
            Files from client
          </h2>
          {detail.files.length === 0 ? (
            <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
              The client hasn't uploaded any briefs yet.
            </p>
          ) : (
            <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
              {detail.files.map((f) => (
                <FileRow key={f.id} file={f} onChanged={onChanged} />
              ))}
            </div>
          )}
        </section>

        {showNewProject && (
          <NewProjectModal
            companyId={detail.company.id}
            onClose={() => setShowNewProject(false)}
            onDone={() => {
              setShowNewProject(false);
              onChanged();
            }}
          />
        )}
        {showNewInvoice && (
          <NewInvoiceModal
            companyId={detail.company.id}
            projects={detail.projects}
            onClose={() => setShowNewInvoice(false)}
            onDone={() => {
              setShowNewInvoice(false);
              onChanged();
            }}
          />
        )}
      </div>
    </div>
  );
}

function UpdatesSection({
  project,
  updates,
  onChanged,
}: {
  project: Project;
  updates: ProjectUpdate[];
  onChanged: () => void;
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useAuth();

  if (profile?.role !== 'staff') return null;

  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from('project_updates')
      .insert({ project_id: project.id, body: body.trim() });
    setBusy(false);
    if (error) setError(toUserMessage(error));
    else {
      setBody('');
      onChanged();
    }
  };

  return (
    <div className="mt-5 border-t border-stone-100 pt-5">
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-3">
        Progress updates
      </p>
      {updates.length > 0 && (
        <ul className="space-y-2.5 mb-4">
          {updates.map((u) => (
            <li key={u.id} className="flex gap-3 text-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
              <div>
                <p className="text-slate-700">{u.body}</p>
                <p className="text-xs text-slate-400 mt-0.5">{formatDate(u.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={post} className="flex gap-2">
        <input
          type="text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Post a progress update for the client..."
          className={inputCls + ' flex-1'}
        />
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className="px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </div>
  );
}

function FileRow({ file, onChanged }: { file: PortalFile; onChanged: () => void }) {
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setError(null);
    const { data, error } = await supabase.storage.from('portal-files').download(file.storage_path);
    if (error || !data) {
      setError('Download failed');
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    setError(null);
    const del = await supabase.storage.from('portal-files').remove([file.storage_path]);
    if (del.error) {
      setError(toUserMessage(del.error));
      return;
    }
    const { error } = await supabase.from('files').delete().eq('id', file.id);
    if (error) setError(toUserMessage(error));
    else onChanged();
  };

  return (
    <div className="p-5 flex flex-wrap items-center gap-4">
      <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4 text-slate-500" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-slate-900 text-sm truncate">{file.name}</p>
        <p className="text-xs text-slate-500">
          {formatBytes(Number(file.size_bytes))} · Uploaded {formatDate(file.created_at)}
        </p>
      </div>
      <button
        onClick={download}
        className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
      >
        Download
      </button>
      <button
        onClick={remove}
        className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50"
      >
        Remove
      </button>
      {error && <p className="text-xs text-red-600 w-full">{error}</p>}
    </div>
  );
}

function NewProjectModal({
  companyId,
  onClose,
  onDone,
}: {
  companyId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState<NewProject>({ name: '', description: '', status: 'planning', due_date: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('projects').insert({
      company_id: companyId,
      name: form.name.trim(),
      description: form.description.trim(),
      status: form.status,
      due_date: form.due_date || null,
    });
    setBusy(false);
    if (error) setError(toUserMessage(error));
    else onDone();
  };

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Project name">
          <input
            type="text"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Spring Campaign Launch"
            className={inputCls}
          />
        </Field>
        <Field label="Description">
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            placeholder="What is this project about?"
            className={inputCls}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Status">
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className={inputCls}
            >
              <option value="planning">Planning</option>
              <option value="in_progress">In progress</option>
              <option value="review">In review</option>
              <option value="completed">Completed</option>
              <option value="on_hold">On hold</option>
            </select>
          </Field>
          <Field label="Due date">
            <input
              type="date"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              className={inputCls}
            />
          </Field>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <ModalButtons busy={busy} label="Create project" onClose={onClose} />
      </form>
    </Modal>
  );
}

function NewInvoiceModal({
  companyId,
  projects,
  onClose,
  onDone,
}: {
  companyId: string;
  projects: Project[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState<NewInvoice>({
    number: '',
    amount: '',
    status: 'sent',
    due_date: '',
    project_id: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount < 0) {
      setBusy(false);
      setError('Enter a valid amount.');
      return;
    }
    const { error } = await supabase.from('invoices').insert({
      company_id: companyId,
      project_id: form.project_id || null,
      number: form.number.trim(),
      amount,
      status: form.status,
      due_date: form.due_date || null,
    });
    setBusy(false);
    if (error) setError(toUserMessage(error));
    else onDone();
  };

  return (
    <Modal title="New invoice" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Invoice number">
            <input
              type="text"
              required
              value={form.number}
              onChange={(e) => setForm({ ...form, number: e.target.value })}
              placeholder="INV-2026-003"
              className={inputCls}
            />
          </Field>
          <Field label="Amount (USD)">
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="1500.00"
              className={inputCls}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Status">
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className={inputCls}
            >
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="paid">Paid</option>
            </select>
          </Field>
          <Field label="Due date">
            <input
              type="date"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              className={inputCls}
            />
          </Field>
        </div>
        <Field label="Project (optional)">
          <select
            value={form.project_id}
            onChange={(e) => setForm({ ...form, project_id: e.target.value })}
            className={inputCls}
          >
            <option value="">No specific project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <MessageSquarePlus className="w-3.5 h-3.5" />
          You can attach the invoice PDF after creating it.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <ModalButtons busy={busy} label="Create invoice" onClose={onClose} />
      </form>
    </Modal>
  );
}

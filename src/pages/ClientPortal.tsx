import { useCallback, useEffect, useState } from 'react';
import {
  CircleDollarSign,
  Download,
  FileText,
  FolderKanban,
  Loader2,
  Upload,
} from 'lucide-react';
import { supabase, type Company, type Invoice, type Project, type ProjectUpdate, type PortalFile } from '../lib/supabase';
import { generateInvoicePdf } from '../lib/invoice-pdf';
import { checkUpload, firstUserMessage, toUserMessage, UPLOAD_ACCEPT } from '../lib/errors';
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

export default function ClientPortal({ company }: { company: Company }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [files, setFiles] = useState<PortalFile[]>([]);
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showUpload, setShowUpload] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const [projectsRes, invoicesRes, filesRes] = await Promise.all([
      supabase.from('projects').select('*').eq('company_id', company.id).order('created_at', { ascending: false }),
      supabase.from('invoices').select('*').eq('company_id', company.id).order('created_at', { ascending: false }),
      supabase.from('files').select('*').eq('company_id', company.id).order('created_at', { ascending: false }),
    ]);
    if (projectsRes.error || invoicesRes.error || filesRes.error) {
      setError(firstUserMessage(projectsRes.error, invoicesRes.error, filesRes.error));
      setLoading(false);
      return;
    }
    const projs = (projectsRes.data ?? []) as Project[];
    setProjects(projs);
    setInvoices((invoicesRes.data ?? []) as Invoice[]);
    setFiles((filesRes.data ?? []) as PortalFile[]);

    if (projs.length) {
      const { data: upd } = await supabase
        .from('project_updates')
        .select('*')
        .in('project_id', projs.map((p) => p.id))
        .order('created_at', { ascending: false });
      setUpdates((upd ?? []) as ProjectUpdate[]);
    } else {
      setUpdates([]);
    }
    setLoading(false);
  }, [company.id]);

  useEffect(() => {
    load();
  }, [load]);

  const download = async (path: string, name: string) => {
    setError(null);
    const { data, error } = await supabase.storage.from('portal-files').download(path);
    if (error || !data) {
      setError('Could not download the file.');
      return;
    }
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const uploadBrief = async (file: File, projectId: string) => {
    const problem = checkUpload(file);
    if (problem) {
      setError(problem);
      return;
    }
    setUploading(true);
    setError(null);
    const path = `${company.id}/briefs/${Date.now()}-${file.name}`;
    const up = await supabase.storage.from('portal-files').upload(path, file);
    if (up.error) {
      setError(toUserMessage(up.error));
      setUploading(false);
      return;
    }
    const { error: dbError } = await supabase.from('files').insert({
      company_id: company.id,
      project_id: projectId || null,
      name: file.name,
      storage_path: path,
      size_bytes: file.size,
    });
    setUploading(false);
    if (dbError) {
      setError(toUserMessage(dbError));
      return;
    }
    setShowUpload(false);
    load();
  };

  const outstanding = invoices
    .filter((i) => i.status !== 'paid')
    .reduce((sum, i) => sum + Number(i.amount), 0);
  const activeProjects = projects.filter((p) => p.status !== 'completed').length;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-10 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{company.name}</h1>
        <p className="text-sm text-slate-500 mt-1">Your projects, invoices and shared files</p>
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
            {activeProjects}
            <span className="text-sm text-slate-400 font-normal"> / {projects.length}</span>
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-stone-200 p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
            <CircleDollarSign className="w-4 h-4" /> Outstanding balance
          </div>
          <p className="text-2xl font-semibold text-slate-900">{formatMoney(outstanding)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-stone-200 p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
            <FileText className="w-4 h-4" /> Shared files
          </div>
          <p className="text-2xl font-semibold text-slate-900">{files.length}</p>
        </div>
      </div>

      {/* Projects */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">Projects</h2>
        {projects.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
            No projects yet. Your agency will add them here.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {projects.map((p) => (
              <div key={p.id} className="bg-white rounded-2xl border border-stone-200 p-6">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-slate-900">{p.name}</p>
                  <StatusBadge status={p.status} />
                </div>
                <p className="text-sm text-slate-500 mt-2">{p.description}</p>
                {p.due_date && (
                  <p className="text-xs text-slate-400 mt-3">Due {formatDate(p.due_date)}</p>
                )}
                <UpdatesList projectId={p.id} updates={updates} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Invoices */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-4">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
            No invoices yet.
          </p>
        ) : (
          <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
            {invoices.map((inv) => (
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
                <button
                  onClick={() =>
                    generateInvoicePdf({
                      invoice: inv,
                      company,
                      projectName: projects.find((p) => p.id === inv.project_id)?.name ?? null,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                {inv.file_path && (
                  <button
                    onClick={() => download(inv.file_path!, `${inv.number}.pdf`)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Files */}
      <section className="mb-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">Briefs & files</h2>
          <button
            onClick={() => setShowUpload(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium"
          >
            <Upload className="w-4 h-4" /> Upload brief
          </button>
        </div>
        {files.length === 0 ? (
          <p className="text-sm text-slate-500 bg-white border border-stone-200 rounded-2xl p-6">
            No files yet. Upload a brief to get your project started.
          </p>
        ) : (
          <div className="bg-white rounded-2xl border border-stone-200 divide-y divide-stone-100">
            {files.map((f) => (
              <div key={f.id} className="p-5 flex flex-wrap items-center gap-4">
                <div className="w-9 h-9 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4 text-slate-500" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900 text-sm truncate">{f.name}</p>
                  <p className="text-xs text-slate-500">
                    {formatBytes(Number(f.size_bytes))} · Uploaded {formatDate(f.created_at)}
                  </p>
                </div>
                <button
                  onClick={() => download(f.storage_path, f.name)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-medium text-slate-700 hover:bg-stone-50"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {showUpload && (
        <UploadBriefModal
          projects={projects}
          busy={uploading}
          onClose={() => setShowUpload(false)}
          onSubmit={uploadBrief}
        />
      )}
    </div>
  );
}

function UpdatesList({ projectId, updates }: { projectId: string; updates: ProjectUpdate[] }) {
  const list = updates.filter((u) => u.project_id === projectId);
  if (list.length === 0) return null;
  return (
    <div className="mt-4 border-t border-stone-100 pt-4">
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2.5">
        Latest updates
      </p>
      <ul className="space-y-2.5">
        {list.slice(0, 3).map((u) => (
          <li key={u.id} className="flex gap-3 text-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
            <div>
              <p className="text-slate-700">{u.body}</p>
              <p className="text-xs text-slate-400 mt-0.5">{formatDate(u.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UploadBriefModal({
  projects,
  busy,
  onClose,
  onSubmit,
}: {
  projects: Project[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (file: File, projectId: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [projectId, setProjectId] = useState('');

  return (
    <Modal title="Upload a brief" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file) onSubmit(file, projectId);
        }}
        className="space-y-4"
      >
        <Field label="Document">
          <input
            type="file"
            accept={UPLOAD_ACCEPT}
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-slate-600 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border file:border-stone-300 file:text-sm file:font-medium file:text-slate-700 file:bg-white hover:file:bg-stone-50 file:cursor-pointer"
          />
        </Field>
        {projects.length > 0 && (
          <Field label="Related project (optional)">
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputCls}>
              <option value="">General — not tied to a project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <ModalButtons busy={busy} label="Upload" onClose={onClose} />
      </form>
    </Modal>
  );
}

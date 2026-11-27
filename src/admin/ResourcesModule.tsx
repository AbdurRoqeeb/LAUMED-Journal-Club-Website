import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Badge, Button, Card, Field, PageHeader, inputClass } from './ui';
import { confirmDialog, notify } from './dialogs';
import BoardModule from './BoardModule';

type Status = 'draft' | 'published' | 'archived';

const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);

const Alert = ({ text }: { text: string }) => (
  <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
    {text}
  </div>
);

/* ---------- Resources ---------- */

interface Resource {
  id: string;
  title: string;
  description: string | null;
  url: string;
  category: string | null;
  organization: string | null;
  sort_order: number;
  status: Status;
}

interface ResForm {
  id?: string;
  title: string;
  description: string;
  url: string;
  category: string;
  organization: string;
  sort_order: string;
  status: Status;
}

const EMPTY_RES: ResForm = {
  title: '',
  description: '',
  url: '',
  category: '',
  organization: '',
  sort_order: '0',
  status: 'draft',
};

function Resources() {
  const [rows, setRows] = useState<Resource[]>([]);
  const [form, setForm] = useState<ResForm | null>(null);
  const [error, setErrorState] = useState<string | null>(null);
  const setError = (e: string | null) => {
    setErrorState(e);
    if (e) notify(e, 'error');
  };
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('resources')
      .select('id, title, description, url, category, organization, sort_order, status')      .order('sort_order')
      .order('title');
    if (err) setError(err.message);
    else setRows((data as Resource[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof ResForm>(k: K, v: ResForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    if (!form) return;
    const title = form.title.trim();
    const url = form.url.trim();
    const order = Number(form.sort_order);
    if (!title) return setError('Please enter a title.');
    if (!isHttpUrl(url)) return setError('The link must start with http:// or https://');
    if (!Number.isInteger(order)) return setError('Order must be a whole number.');

    setSaving(true);
    setError(null);
    const payload = {
      title,
      url,
      description: form.description.trim() || null,
      category: form.category.trim() || null,
      organization: form.organization.trim() || null,
      sort_order: order,
      status: form.status,
    };
    const { error: err } = form.id
      ? await supabase.from('resources').update(payload).eq('id', form.id)
      : await supabase.from('resources').insert(payload);
    setSaving(false);
    if (err) return setError(err.message);
    setForm(null);
    notify('Resource saved.');
    load();
  };

  const remove = async (r: Resource) => {
    if (!await confirmDialog(`Delete "${r.title}"?`)) return;
    const { error: err } = await supabase.from('resources').delete().eq('id', r.id);
    if (err) setError(err.message);
    else load();
  };

  const toggle = async (r: Resource) => {
    const { error: err } = await supabase
      .from('resources')
      .update({ status: r.status === 'published' ? 'draft' : 'published' })
      .eq('id', r.id);
    if (err) setError(err.message);
    else load();
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        {!form && (
          <Button
            onClick={() => {
              setError(null);
              setForm({ ...EMPTY_RES });
            }}
          >
            New resource
          </Button>
        )}
      </div>
      {error && <Alert text={error} />}

      {form ? (
        <Card className="space-y-5">
          <h3 className="font-serif text-xl font-bold text-white">
            {form.id ? 'Edit resource' : 'New resource'}
          </h3>
          <Field label="Title">
            <input className={inputClass} value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Link">
            <input
              className={inputClass}
              value={form.url}
              onChange={(e) => set('url', e.target.value)}
              placeholder="https://"
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={3}
              className={inputClass}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Organization" hint="Who publishes it, e.g. CASP or Cochrane.">
              <input
                className={inputClass}
                value={form.organization}
                onChange={(e) => set('organization', e.target.value)}
              />
            </Field>
            <Field label="Category" hint="For grouping, e.g. Reporting guidelines.">
              <input className={inputClass} value={form.category} onChange={(e) => set('category', e.target.value)} />
            </Field>
            <Field label="Order" hint="Lower numbers come first.">
              <input
                inputMode="numeric"
                className={inputClass}
                value={form.sort_order}
                onChange={(e) => set('sort_order', e.target.value)}
              />
            </Field>
            <Field label="Status">
              <select
                className={inputClass}
                value={form.status}
                onChange={(e) => set('status', e.target.value as Status)}
              >
                <option value="draft">Draft (hidden)</option>
                <option value="published">Published</option>
                <option value="archived">Archived (hidden)</option>
              </select>
            </Field>
          </div>
          <div className="flex gap-3 border-t border-line pt-5">
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save resource'}
            </Button>
            <Button variant="secondary" onClick={() => setForm(null)} disabled={saving}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : loading ? (
        <p className="text-sm text-cream/70">Loading resources…</p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-cream/80">No resources yet.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Card className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-white">{r.title}</h3>
                    <Badge tone={r.status === 'published' ? 'green' : 'amber'}>{r.status}</Badge>
                    {r.category && <Badge>{r.category}</Badge>}
                  </div>
                  <p className="mt-1 truncate text-sm text-cream/60">{r.url}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => toggle(r)}>
                    {r.status === 'published' ? 'Unpublish' : 'Publish'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setError(null);
                      setForm({
                        id: r.id,
                        title: r.title,
                        description: r.description ?? '',
                        url: r.url,
                        category: r.category ?? '',
                        organization: r.organization ?? '',
                        sort_order: String(r.sort_order),
                        status: r.status,
                      });
                    }}
                  >
                    Edit
                  </Button>
                  <Button variant="danger" onClick={() => remove(r)}>
                    Delete
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ResourcesModule() {
  const [tab, setTab] = useState<'resources' | 'board'>('resources');

  return (
    <div>
      <PageHeader
        title="Resources & editorial board"
        subtitle="Useful links for members, and the people behind the journal."
      />
      <div className="mb-6 flex gap-2">
        {(
          [
            ['resources', 'Resources'],
            ['board', 'Editorial board'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              tab === id ? 'bg-brand text-white' : 'border border-line text-cream/80 hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'resources' ? <Resources /> : <BoardModule />}
    </div>
  );
}
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Badge, Button, Card, Field, PageHeader, inputClass } from './ui';
import { confirmDialog, notify } from './dialogs';
import { slugify } from './util';
import ImageUpload from './ImageUpload';

type Status = 'draft' | 'published' | 'archived';

interface Issue {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  volume: number | null;
  number: number | null;
  published_on: string | null;
  cover_url: string | null;
  page_count: number | null;
  is_free: boolean;
  file_url: string | null;
  status: Status;
}

interface FormState {
  id?: string;
  title: string;
  slug: string;
  tagline: string;
  volume: string;
  number: string;
  published_on: string;
  page_count: string;
  cover_url: string;
  is_free: boolean;
  file_url: string;
  status: Status;
}

const EMPTY: FormState = {
  title: '', slug: '', tagline: '', volume: '', number: '', published_on: '',
  page_count: '', cover_url: '', is_free: false, file_url: '', status: 'draft',
};

const COLUMNS = 'id, slug, title, tagline, volume, number, published_on, cover_url, page_count, is_free, file_url, status';
const isSafeLink = (s: string) => /^(https?:\/\/\S+|\/(?!\/)\S*)$/i.test(s);
const toInt = (s: string) => (s.trim() === '' ? null : Number(s));
const tone = (s: Status) => (s === 'published' ? 'green' : s === 'draft' ? 'amber' : 'gray');

export default function IssuesModule() {
  const [rows, setRows] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('journal_issues')
      .select(COLUMNS)
      .order('published_on', { ascending: false, nullsFirst: true });
    if (error) notify(error.message, 'error');
    else setRows((data as Issue[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const edit = (i: Issue) =>
    setForm({
      id: i.id,
      title: i.title,
      slug: i.slug,
      tagline: i.tagline ?? '',
      volume: i.volume === null ? '' : String(i.volume),
      number: i.number === null ? '' : String(i.number),
      published_on: i.published_on ?? '',
      page_count: i.page_count === null ? '' : String(i.page_count),
      cover_url: i.cover_url ?? '',
      is_free: i.is_free,
      file_url: i.file_url ?? '',
      status: i.status,
    });

  const save = async () => {
    if (!form) return;
    const title = form.title.trim();
    const slug = form.slug.trim() || slugify(title);
    if (!title || !slug) return notify('Please enter a title.', 'error');
    const volume = toInt(form.volume);
    const number = toInt(form.number);
    const pages = toInt(form.page_count);
    for (const n of [volume, number, pages]) {
      if (n !== null && (!Number.isInteger(n) || n < 0)) {
        return notify('Volume, number and pages must be whole numbers, or left blank.', 'error');
      }
    }
    const cover = form.cover_url.trim();
    const file = form.file_url.trim();
    if (cover && !isSafeLink(cover)) return notify('The cover link must start with http:// or https://', 'error');
    if (file && !isSafeLink(file)) return notify('The PDF link must start with http:// or https://', 'error');

    setSaving(true);
    const payload = {
      title,
      slug,
      tagline: form.tagline.trim() || null,
      volume,
      number,
      published_on: form.published_on || null,
      page_count: pages,
      cover_url: cover || null,
      is_free: form.is_free,
      file_url: form.is_free ? file || null : null, // paid issues never get a public file
      status: form.status,
    };
    const { error } = form.id
      ? await supabase.from('journal_issues').update(payload).eq('id', form.id)
      : await supabase.from('journal_issues').insert(payload);
    setSaving(false);
    if (error) {
      return notify(
        error.code === '23505' ? 'Another issue already uses this URL name. Change it and try again.' : error.message,
        'error'
      );
    }
    setForm(null);
    notify('Issue saved.');
    load();
  };

  const toggle = async (i: Issue) => {
    const next: Status = i.status === 'published' ? 'draft' : 'published';
    const { error } = await supabase.from('journal_issues').update({ status: next }).eq('id', i.id);
    if (error) notify(error.message, 'error');
    else load();
  };

  const remove = async (i: Issue) => {
    if (!(await confirmDialog(`Delete "${i.title}"? This cannot be undone.`))) return;
    const { error } = await supabase.from('journal_issues').delete().eq('id', i.id);
    if (error) notify(error.message, 'error');
    else load();
  };

  return (
    <div>
      <PageHeader
        title="Journal issues"
        subtitle="Add a new issue as a draft and finish it when the cover and details are ready. It only appears on the website once published."
        action={!form && <Button onClick={() => setForm({ ...EMPTY })}>New issue</Button>}
      />

      {form ? (
        <Card className="space-y-5">
          <h3 className="font-serif text-xl font-bold text-white">{form.id ? 'Edit issue' : 'New issue'}</h3>
          <Field label="Title">
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => {
                const title = e.target.value;
                setForm((f) => (f ? { ...f, title, slug: f.id ? f.slug : slugify(title) } : f));
              }}
            />
          </Field>
          <Field label="Tagline (optional)">
            <input className={inputClass} value={form.tagline} onChange={(e) => set('tagline', e.target.value)} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-4">
            <Field label="Volume">
              <input inputMode="numeric" className={inputClass} value={form.volume} onChange={(e) => set('volume', e.target.value)} />
            </Field>
            <Field label="Number">
              <input inputMode="numeric" className={inputClass} value={form.number} onChange={(e) => set('number', e.target.value)} />
            </Field>
            <Field label="Date">
              <input type="date" className={inputClass} value={form.published_on} onChange={(e) => set('published_on', e.target.value)} />
            </Field>
            <Field label="Pages">
              <input inputMode="numeric" className={inputClass} value={form.page_count} onChange={(e) => set('page_count', e.target.value)} />
            </Field>
          </div>
          <Field label="Cover" hint="Optional for now. The issue shows without a cover until you add one.">
            <ImageUpload folder="covers" value={form.cover_url} onChange={(url) => set('cover_url', url)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_free} onChange={(e) => set('is_free', e.target.checked)} />
            Free to download (leave unticked for a paid issue)
          </label>
          {form.is_free ? (
            <Field label="PDF link" hint="A link to the free PDF.">
              <input className={inputClass} value={form.file_url} onChange={(e) => set('file_url', e.target.value)} placeholder="https://" />
            </Field>
          ) : (
            <p className="rounded-lg border border-line bg-black/20 px-4 py-3 text-xs text-cream/70">
              Paid issue: the website shows a <strong>Buy journal</strong> button that goes to the booking page. The PDF is
              uploaded on the digital product under Book pre-orders, never here.
            </p>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="URL name" hint="Letters, numbers and dashes.">
              <input className={inputClass} value={form.slug} onChange={(e) => set('slug', slugify(e.target.value))} />
            </Field>
            <Field label="Status">
              <select className={inputClass} value={form.status} onChange={(e) => set('status', e.target.value as Status)}>
                <option value="draft">Draft (hidden)</option>
                <option value="published">Published</option>
                <option value="archived">Archived (hidden)</option>
              </select>
            </Field>
          </div>
          <div className="flex gap-3 border-t border-line pt-5">
            <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save issue'}</Button>
            <Button variant="secondary" onClick={() => setForm(null)} disabled={saving}>Cancel</Button>
          </div>
        </Card>
      ) : loading ? (
        <p className="text-sm text-cream/70">Loading issues…</p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-cream/80">
            No issues added here yet. The two earlier issues are built into the website and still show on the Journal page.
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((i) => (
            <li key={i.id}>
              <Card className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-lg font-bold text-white">{i.title}</h3>
                    <Badge tone={tone(i.status)}>{i.status}</Badge>
                    <Badge>{i.is_free ? 'free' : 'paid'}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-cream/70">
                    {i.volume !== null || i.number !== null ? `Vol ${i.volume ?? '?'}, No ${i.number ?? '?'}` : 'No volume yet'}
                    {i.published_on ? ` · ${i.published_on}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => toggle(i)}>{i.status === 'published' ? 'Unpublish' : 'Publish'}</Button>
                  <Button variant="secondary" onClick={() => edit(i)}>Edit</Button>
                  <Button variant="danger" onClick={() => remove(i)}>Delete</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
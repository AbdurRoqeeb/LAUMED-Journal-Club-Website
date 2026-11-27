import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Badge, Button, Card, Field, inputClass } from './ui';
import { confirmDialog, notify } from './dialogs';
import ImageUpload from './ImageUpload';

type Section = 'executive' | 'consultant';
type Details = Record<string, unknown>;

interface Member {
  id: string;
  name: string;
  role: string;
  bio: string | null;
  photo_url: string | null;
  sort_order: number;
  is_active: boolean;
  section: Section;
  details: Details | null;
}

interface FormState {
  id?: string;
  name: string;
  role: string;
  section: Section;
  subtitle: string;
  bio: string;
  photo_url: string;
  sort_order: string;
  is_active: boolean;
  details: Details;
}

const EMPTY: FormState = {
  name: '',
  role: '',
  section: 'executive',
  subtitle: '',
  bio: '',
  photo_url: '',
  sort_order: '0',
  is_active: true,
  details: {},
};

const SECTIONS: { id: Section; label: string; subtitleLabel: string }[] = [
  { id: 'executive', label: 'Executive team', subtitleLabel: 'Academic level' },
  { id: 'consultant', label: 'Consultants', subtitleLabel: 'Department' },
];
const SUBTITLE_KEY: Record<Section, string> = { executive: 'academicLevel', consultant: 'department' };

const isSafeLink = (s: string) => /^(https?:\/\/\S+|\/(?!\/)\S*)$/i.test(s);

export default function BoardModule() {
  const [rows, setRows] = useState<Member[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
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
      .from('editorial_board')
      .select('id, name, role, bio, photo_url, sort_order, is_active, section, details')
      .order('section')
      .order('sort_order')
      .order('name');
    if (err) setError(err.message);
    else setRows((data as Member[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));

  const edit = (m: Member) => {
    setError(null);
    const d = m.details ?? {};
    const sub = d[SUBTITLE_KEY[m.section]];
    setForm({
      id: m.id,
      name: m.name,
      role: m.role,
      section: m.section,
      subtitle: typeof sub === 'string' ? sub : '',
      bio: m.bio ?? '',
      photo_url: m.photo_url ?? '',
      sort_order: String(m.sort_order),
      is_active: m.is_active,
      details: d,
    });
  };

  const save = async () => {
    if (!form) return;
    const name = form.name.trim();
    const role = form.role.trim();
    const photo = form.photo_url.trim();
    const order = Number(form.sort_order);
    if (!name) return setError('Please enter a name.');
    if (form.section === 'executive' && !role) return setError('Please enter a role.');
    if (photo && !isSafeLink(photo)) return setError('The photo link must start with http:// or https://');
    if (!Number.isInteger(order)) return setError('Order must be a whole number.');

    // Keep every detail this form does not edit
    const details: Details = { ...form.details };
    const sub = form.subtitle.trim();
    if (sub) details[SUBTITLE_KEY[form.section]] = sub;
    else delete details[SUBTITLE_KEY[form.section]];

    setSaving(true);
    setError(null);
    const payload = {
      name,
      role,
      section: form.section,
      bio: form.bio.trim() || null,
      photo_url: photo || null,
      sort_order: order,
      is_active: form.is_active,
      details,
    };
    const { error: err } = form.id
      ? await supabase.from('editorial_board').update(payload).eq('id', form.id)
      : await supabase.from('editorial_board').insert(payload);
    setSaving(false);
    if (err) return setError(err.message);
    setForm(null);
    notify('Saved.');
    load();
  };

  const remove = async (m: Member) => {
    if (!await confirmDialog(`Remove ${m.name} from the website?`)) return;
    const { error: err } = await supabase.from('editorial_board').delete().eq('id', m.id);
    if (err) setError(err.message);
    else load();
  };

  const current = form ? SECTIONS.find((s) => s.id === form.section)! : SECTIONS[0];

  return (
    <div>
      <div className="mb-4 flex justify-end">
        {!form && (
          <Button
            onClick={() => {
              setError(null);
              setForm({ ...EMPTY });
            }}
          >
            New person
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {form ? (
        <Card className="space-y-5">
          <h3 className="font-serif text-xl font-bold text-white">
            {form.id ? 'Edit person' : 'New person'}
          </h3>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name">
              <input className={inputClass} value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="Section">
              <select
                className={inputClass}
                value={form.section}
                onChange={(e) => set('section', e.target.value as Section)}
              >
                {SECTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={form.section === 'consultant' ? 'Title' : 'Role'}>
              <input
                className={inputClass}
                value={form.role}
                onChange={(e) => set('role', e.target.value)}
                placeholder={form.section === 'consultant' ? 'Consultant Cardiologist' : 'Editor-in-Chief'}
              />
            </Field>
            <Field label={current.subtitleLabel}>
              <input
                className={inputClass}
                value={form.subtitle}
                onChange={(e) => set('subtitle', e.target.value)}
              />
            </Field>
          </div>

          <Field label="Bio (optional)">
            <textarea rows={3} className={inputClass} value={form.bio} onChange={(e) => set('bio', e.target.value)} />
          </Field>

          <Field label="Photo" hint="Without a photo, the website shows their initials.">
            <ImageUpload folder="board" value={form.photo_url} onChange={(url) => set('photo_url', url)} />
          </Field>

          <div className="flex flex-wrap items-center gap-6">
            <Field label="Order" hint="Lower numbers come first within a section.">
              <input
                inputMode="numeric"
                className={`${inputClass} w-28`}
                value={form.sort_order}
                onChange={(e) => set('sort_order', e.target.value)}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => set('is_active', e.target.checked)}
              />
              Show on the website
            </label>
          </div>

          <div className="flex gap-3 border-t border-line pt-5">
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button variant="secondary" onClick={() => setForm(null)} disabled={saving}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : loading ? (
        <p className="text-sm text-cream/70">Loading…</p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-cream/80">No one yet.</p>
        </Card>
      ) : (
        <div className="space-y-8">
          {SECTIONS.map((s) => {
            const list = rows.filter((r) => r.section === s.id);
            return (
              <div key={s.id}>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-brand">
                  {s.label} ({list.length})
                </h3>
                {list.length === 0 ? (
                  <Card>
                    <p className="text-sm text-cream/80">No one in this section yet.</p>
                  </Card>
                ) : (
                  <ul className="space-y-3">
                    {list.map((m) => (
                      <li key={m.id}>
                        <Card className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex min-w-0 items-center gap-3">
                            {m.photo_url && isSafeLink(m.photo_url) && (
                              <img src={m.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover" />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="font-serif text-lg font-bold text-white">{m.name}</h4>
                                <Badge tone={m.is_active ? 'green' : 'gray'}>
                                  {m.is_active ? 'shown' : 'hidden'}
                                </Badge>
                              </div>
                              <p className="text-sm text-cream/70">{m.role || 'No title'}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button variant="secondary" onClick={() => edit(m)}>
                              Edit
                            </Button>
                            <Button variant="danger" onClick={() => remove(m)}>
                              Remove
                            </Button>
                          </div>
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
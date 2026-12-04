import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Button, Card, Field, PageHeader, inputClass } from './ui';
import { clearDraft, loadDraft, saveDraft } from './drafts';

interface Settings {
  bankName: string;
  accountName: string;
  accountNumber: string;
  whatsapp: string;
  instructions: string;
}

const EMPTY: Settings = { bankName: '', accountName: '', accountNumber: '', whatsapp: '', instructions: '' };

const same = (a: Settings, b: Settings) => (Object.keys(EMPTY) as (keyof Settings)[]).every((k) => a[k] === b[k]);

export default function PaymentSettings({ canEdit }: { canEdit: boolean }) {
  const [form, setForm] = useState<Settings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<Settings>(EMPTY);
  const [restored, setRestored] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'booking')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setMsg({ ok: false, text: error.message });
        else {
          const base: Settings = { ...EMPTY, ...((data?.value ?? {}) as Partial<Settings>) };
          setSaved(base);
          const d = canEdit ? loadDraft<Partial<Settings>>('payment') : null;
          const draft = d ? { ...EMPTY, ...d } : null;
          if (draft && !same(draft, base)) {
            setForm(draft);
            setRestored(true);
          } else setForm(base);
        }
        setLoading(false);
      });
  }, []);

const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Keep a draft while the form differs from what is saved; drop it when they match
  useEffect(() => {
    if (loading || !canEdit) return;
    if (same(form, saved)) clearDraft('payment');
    else saveDraft('payment', form);
  }, [form, saved, loading, canEdit]);

  const discard = () => {
    setForm(saved);
    clearDraft('payment');
    setRestored(false);
  };
  const save = async () => {
    const account = form.accountNumber.replace(/\s/g, '');
    const digits = form.whatsapp.replace(/\D/g, '');
    // 08012345678 becomes 2348012345678, the form wa.me links need
    const whatsapp = digits.startsWith('0') && digits.length === 11 ? `234${digits.slice(1)}` : digits;

    if (!form.bankName.trim() || !form.accountName.trim()) {
      return setMsg({ ok: false, text: 'Enter the bank name and the account name.' });
    }
    if (!/^\d{10}$/.test(account)) {
      return setMsg({ ok: false, text: 'The account number must be 10 digits.' });
    }
    if (whatsapp.length < 11 || whatsapp.length > 15) {
      return setMsg({
        ok: false,
        text: 'Enter the WhatsApp number with its country code, for example 08012345678 or +2348012345678.',
      });
    }

    setSaving(true);
    setMsg(null);
    const value = {
      bankName: form.bankName.trim(),
      accountName: form.accountName.trim(),
      accountNumber: account,
      whatsapp,
      instructions: form.instructions.trim().slice(0, 500),
    };
    const { error } = await supabase.from('site_settings').upsert({ key: 'booking', value });
    setSaving(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setForm(value);
    setSaved(value);
    setRestored(false);
    setMsg({ ok: true, text: 'Saved. The booking page now shows these details.' });
  };

  return (
    <div>
      <PageHeader
        title="Payment settings"
        subtitle="Where buyers send their money, and the WhatsApp number that receives receipts."
      />
      {!canEdit && (
        <p className="mb-4 rounded-lg border border-line bg-black/20 px-4 py-3 text-sm text-cream/80">
          Only a super admin can change these details.
        </p>
      )}
      {loading ? (
        <p className="text-sm text-cream/70">Loading…</p>
      ) : (
        <Card className="space-y-5">
          {restored && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              <span>Restored your unsaved draft. Nothing is live until you press Save.</span>
              <Button variant="secondary" onClick={discard}>
                Discard draft
              </Button>
            </div>
          )}
          <p className="text-xs text-amber-200">
            These details are shown on the public booking page. Buyers are told to put their order code in the
            transfer narration.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Bank name">
              <input className={inputClass} disabled={!canEdit} value={form.bankName} onChange={(e) => set('bankName', e.target.value)} />
            </Field>
            <Field label="Account name">
              <input className={inputClass} disabled={!canEdit} value={form.accountName} onChange={(e) => set('accountName', e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Account number" hint="10 digits.">
              <input
                inputMode="numeric"
                className={inputClass}
                disabled={!canEdit}
                value={form.accountNumber}
                onChange={(e) => set('accountNumber', e.target.value)}
              />
            </Field>
            <Field label="WhatsApp number for receipts" hint="Use a club number if you can.">
              <input
                inputMode="tel"
                className={inputClass}
                disabled={!canEdit}
                value={form.whatsapp}
                onChange={(e) => set('whatsapp', e.target.value)}
                placeholder="08012345678"
              />
            </Field>
          </div>
          <Field label="Extra instructions (optional)" hint="Shown under the payment details, 500 characters at most.">
            <textarea
              rows={3}
              className={inputClass}
              disabled={!canEdit}
              value={form.instructions}
              onChange={(e) => set('instructions', e.target.value)}
            />
          </Field>
          {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</p>}
          {canEdit && (
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save payment details'}
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
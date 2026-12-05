import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Button } from './ui';
import { formatDateTime } from './util';

interface FileRow {
  id: string;
  r2_key: string;
  created_at: string;
}

export default function ProductFile({ productId }: { productId: string }) {
  const [files, setFiles] = useState<FileRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('protected_files')
      .select('id, r2_key, created_at')
      .eq('product_id', productId)
      .order('created_at', { ascending: false });
    if (error) setMsg({ ok: false, text: error.message });
    else setFiles((data as FileRow[]) ?? []);
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (file: File | undefined) => {
    if (!file) return setMsg({ ok: false, text: 'The phone did not hand over a file. Save the PDF into Downloads on the phone, then choose it from there (not from WhatsApp or Drive).' });
    setMsg(null);
    if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      return setMsg({ ok: false, text: 'Please choose a PDF file.' });
    }
    if (file.size > 40 * 1024 * 1024) return setMsg({ ok: false, text: 'That file is over 40 MB.' });

    setBusy(true); setMsg({ ok: true, text: 'Uploading ' + file.name + ' (' + (file.size / 1048576).toFixed(1) + ' MB)…' });
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch('/api/upload-private', {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
        body: file,
      });
      const data = (await res.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!res.ok || !data.key) throw new Error(data.error || 'Upload failed. Please try again.');
      const { error } = await supabase.from('protected_files').insert({ product_id: productId, r2_key: data.key });
      if (error) throw new Error(error.message);
      setMsg({ ok: true, text: 'Uploaded. Buyers with a confirmed payment will get this file.' });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Upload failed.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const latest = files[0];

  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-cream/70">
        {latest
          ? `Download file uploaded ${formatDateTime(latest.created_at)}`
          : 'No file yet: buyers cannot download until you upload the PDF.'}
      </p>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        className="sr-only"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : latest ? 'Replace PDF' : 'Upload PDF'}
      </Button>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</p>}
    </div>
  );
}
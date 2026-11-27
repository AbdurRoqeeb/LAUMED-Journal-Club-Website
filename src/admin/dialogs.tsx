import { useEffect, useRef, useState } from 'react';
import { inputClass } from './ui';

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}

type Pending =
  | { type: 'confirm'; message: string; resolve: (ok: boolean) => void }
  | { type: 'prompt'; message: string; value: string; resolve: (value: string | null) => void };

// Screens call these functions directly. <DialogHost /> (mounted once) shows them.
// Without it, they fall back to the browser's own dialogs so nothing ever hangs.
const noToast = () => {};
const nativeDialog = (d: Pending) => {
  if (d.type === 'confirm') d.resolve(window.confirm(d.message));
  else d.resolve(window.prompt(d.message, d.value));
};
let showToast: (kind: ToastKind, text: string) => void = noToast;
let showDialog: (d: Pending) => void = nativeDialog;

export const notify = (text: string, kind: ToastKind = 'success') => showToast(kind, text);
export const confirmDialog = (message: string) =>
  new Promise<boolean>((resolve) => showDialog({ type: 'confirm', message, resolve }));
export const promptDialog = (message: string, value = '') =>
  new Promise<string | null>((resolve) => showDialog({ type: 'prompt', message, value, resolve }));

const TOAST_STYLE: Record<ToastKind, string> = {
  success: 'border-emerald-500/50 text-emerald-100',
  error: 'border-red-500/60 text-red-100',
  info: 'border-line text-cream',
};

export function DialogHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dialog, setDialog] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const current = useRef<Pending | null>(null);
  const nextId = useRef(1);
  const okButton = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);

  const finish = (confirmed: boolean, text?: string) => {
    const d = current.current;
    if (!d) return;
    current.current = null;
    setDialog(null);
    if (d.type === 'confirm') d.resolve(confirmed);
    else d.resolve(confirmed ? (text ?? '') : null);
  };

  useEffect(() => {
    showToast = (kind, text) => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, kind, text }]);
      window.setTimeout(
        () => setToasts((list) => list.filter((t) => t.id !== id)),
        kind === 'error' ? 9000 : 4500
      );
    };
    showDialog = (d) => {
      if (current.current) finish(false); // a new dialog replaces an open one
      current.current = d;
      setValue(d.type === 'prompt' ? d.value : '');
      setDialog(d);
    };
    return () => {
      showToast = noToast;
      showDialog = nativeDialog;
    };
  }, []);

  useEffect(() => {
    if (!dialog) return;
    (dialog.type === 'prompt' ? field.current : okButton.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog]);

  const careful = dialog?.type === 'confirm' && /delete|remove|cancel|refund|permanently/i.test(dialog.message);
  const permanent = dialog?.type === 'confirm' && /delete|remove|permanently/i.test(dialog.message);

  return (
    <>
      {dialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => finish(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-ink-800 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="dialog-title" className="font-serif text-lg font-bold text-white">
              {dialog.type === 'prompt' ? 'Enter details' : careful ? 'Are you sure?' : 'Please confirm'}
            </h3>
            <p className="whitespace-pre-line text-sm text-cream/90">{dialog.message}</p>
            {permanent && <p className="text-xs text-red-300">This cannot be undone.</p>}
            {dialog.type === 'prompt' && (
              <input
                ref={field}
                className={inputClass}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && finish(true, value)}
              />
            )}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => finish(false)}
                className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-cream hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                ref={okButton}
                onClick={() => finish(true, value)}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
                  careful ? 'bg-red-600 hover:bg-red-500' : 'bg-brand hover:bg-orange-500'
                }`}
              >
                {dialog.type === 'prompt' ? 'Save' : permanent ? 'Yes, delete' : careful ? 'Yes, continue' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,22rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border bg-ink-800 px-4 py-3 text-sm shadow-xl ${TOAST_STYLE[t.kind]}`}
          >
            <span>{t.text}</span>
            <button
              aria-label="Dismiss"
              onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))}
              className="text-cream/60 hover:text-white"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
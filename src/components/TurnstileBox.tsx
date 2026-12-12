import { useEffect, useRef, useState } from 'react';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
const CLUB_EMAIL = 'laumedjc@gmail.com';

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId?: string) => void;
}
const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

function loadTurnstile(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (api()) return resolve();
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('spam check failed to load')));
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.dataset.turnstile = '1';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('spam check failed to load'));
    document.head.appendChild(s);
  });
}

export function TurnstileBox({ onToken, resetKey }: { onToken: (t: string) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        const t = api();
        if (cancelled || !box.current || !t || widget.current) return;
        widget.current = t.render(box.current, {
          sitekey: SITE_KEY,
          theme: 'dark',
          callback: (tok: string) => onToken(tok),
          'expired-callback': () => onToken(''),
          'error-callback': () => onToken(''),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [onToken]);

  useEffect(() => {
    const t = api();
    if (resetKey > 0 && widget.current && t) t.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return <p className="text-xs text-red-300">Applications are not available right now.</p>;
  return (
    <div>
      <div ref={box} />
      {failed && (
        <p className="text-xs text-red-300">
          The spam check could not load. Please refresh the page, or email {CLUB_EMAIL}.
        </p>
      )}
    </div>
  );
}
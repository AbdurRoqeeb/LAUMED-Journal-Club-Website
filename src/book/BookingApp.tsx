import { useCallback, useEffect, useRef, useState } from 'react';
import { publicClient } from '../lib/content';

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
const CLUB_EMAIL = 'laumedjc@gmail.com';

const INPUT =
  'w-full px-3.5 py-2.5 bg-[#080402] border border-[#ea580c]/30 rounded-xl text-sm text-white placeholder:text-[#8c7e72] focus:outline-none focus:border-[#ea580c]';
const LABEL = 'text-xs font-medium text-[#faf5ee]';

interface Product {
  id: string;
  name: string;
  description: string | null;
  format: 'printed' | 'digital';
  price_kobo: number;
  stock: number | null;
  available_from: string | null;
  available_until: string | null;
}

interface Settings {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  whatsapp?: string;
  instructions?: string;
}

interface StatusRow {
  order_ref: string;
  product_name: string;
  product_format: 'printed' | 'digital';
  quantity: number;
  amount_kobo: number;
  status: 'pending' | 'paid' | 'fulfilled' | 'cancelled' | 'refunded';
  created_at: string;
  can_download: boolean;
}

interface Done {
  orderRef: string;
  name: string;
  email: string;
  product: Product;
  quantity: number;
}

const naira = (kobo: number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(kobo / 100);

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-NG', { dateStyle: 'medium' });

// The last order is remembered on this device only, so a buyer who leaves the page can come
// back for the order code and payment details. The email is deliberately not stored.
interface Saved {
  orderRef: string;
  name: string;
  productName: string;
  format: 'printed' | 'digital';
  priceKobo: number;
  quantity: number;
}
const SAVED_KEY = 'laumed-last-order';
function readSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    if (v && typeof v.orderRef === 'string' && typeof v.productName === 'string' && typeof v.priceKobo === 'number' && typeof v.quantity === 'number') {
      return v as Saved;
    }
  } catch {
    /* storage can be unavailable */
  }
  return null;
}
function writeSaved(s: Saved) {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(s));
  } catch {
    /* remembering the order is a convenience only */
  }
}
// The email link opens /book/?ref=LJC-XXXXXXXX so the buyer does not retype the code.
function refFromUrl(): string {
  try {
    const v = (new URLSearchParams(window.location.search).get('ref') ?? '').trim();
    return /^LJC-[0-9A-Fa-f]{8}$/.test(v) ? v.toUpperCase() : '';
  } catch {
    return '';
  }
}
function clearSaved() {
  try {
    window.localStorage.removeItem(SAVED_KEY);
  } catch {
    /* ignore */
  }
}

const TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com',
  'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahooo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com',
};

function emailProblem(e: string): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return 'Please enter a valid email address.';
  const at = e.lastIndexOf('@');
  const domain = e.slice(at + 1).toLowerCase();
  if (TYPOS[domain]) return `Did you mean ${e.slice(0, at)}@${TYPOS[domain]}? Please check your email address.`;
  return null;
}

function availability(p: Product): { open: boolean; note: string } {
  const now = Date.now();
  if (p.stock !== null && p.stock <= 0) return { open: false, note: 'Sold out' };
  if (p.available_from && new Date(p.available_from).getTime() > now) {
    return { open: false, note: `Opens ${fmtDate(p.available_from)}` };
  }
  if (p.available_until && new Date(p.available_until).getTime() < now) {
    return { open: false, note: 'Pre-orders closed' };
  }
  if (p.stock !== null && p.stock <= 20) return { open: true, note: `Only ${p.stock} left` };
  return { open: true, note: '' };
}

/* ---------- Cloudflare Turnstile spam check ---------- */

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

function loadTurnstile(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve();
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

function TurnstileBox({ onToken, resetKey }: { onToken: (t: string) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile || widget.current) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: SITE_KEY,
          theme: 'dark',
          callback: (t: string) => onToken(t),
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
    if (resetKey > 0 && widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return <p className="text-xs text-red-300">Booking is not available right now.</p>;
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

/* ---------- Order tracking and download ---------- */

function Tracker({ initialRef = '', initialEmail = '' }: { initialRef?: string; initialEmail?: string }) {
  const [code, setCode] = useState(initialRef);
  const [email, setEmail] = useState(initialEmail);
  const [row, setRow] = useState<StatusRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const check = useCallback(async () => {
    setError(null);
    setRow(null);
    if (!publicClient) return setError('This page is not available right now.');
    if (!code.trim() || !email.trim()) return setError('Enter your order code and the email you used.');
    setLoading(true);
    const { data, error: err } = await publicClient.rpc('get_order_status', {
      p_order_ref: code.trim(),
      p_email: email.trim(),
    });
    setLoading(false);
    if (err) return setError('We could not check that right now. Please try again.');
    const first = Array.isArray(data) ? (data[0] as StatusRow | undefined) : undefined;
    if (!first) return setError('No order found for that code and email. Check both and try again.');
    setRow(first);
  }, [code, email]);

  return (
    <section id="check-order" className="initial-card space-y-4 p-6">
      <h2 className="font-serif text-xl font-bold text-white">Check an order</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={INPUT} name="order-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Order code (LJC-...)" value={code} onChange={(e) => setCode(e.target.value)} />
        <input className={INPUT} type="email" autoFocus={!!initialRef && !initialEmail} placeholder="Email you used" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button onClick={check} disabled={loading} className="btn-flame px-6 py-2.5 text-sm disabled:opacity-60">
        {loading ? 'Checking…' : 'Check status'}
      </button>
      {error && <p className="text-sm text-red-300">{error}</p>}

      {row && (
        <div className="space-y-3 rounded-xl border border-[#ea580c]/30 bg-[#140a05] p-4 text-sm">
          <div className="font-mono text-[#ea580c]">{row.order_ref}</div>
          <div className="text-white">
            {row.product_name}
            {row.product_format === 'printed' ? ` × ${row.quantity}` : ''} · {naira(row.amount_kobo)}
          </div>
          {row.status === 'pending' && (
            <p className="text-[#d6cebe]">
              We have not confirmed your payment yet. If you have paid, send your receipt on WhatsApp with this code.
            </p>
          )}
          {(row.status === 'paid' || row.status === 'fulfilled') && row.product_format === 'printed' && (
            <p className="text-emerald-300">
              {row.status === 'fulfilled'
                ? 'Collected. Thank you!'
                : 'Payment confirmed. Collect your copy at the launch event.'}
            </p>
          )}
          {(row.status === 'paid' || row.status === 'fulfilled') && row.product_format === 'digital' && (
            <>
              <p className="text-emerald-300">Payment confirmed.</p>
              {row.can_download ? (
                <form method="post" action="/api/download">
                  <input type="hidden" name="ref" value={row.order_ref} />
                  <input type="hidden" name="email" value={email.trim()} />
                  <button type="submit" className="btn-flame px-6 py-2.5 text-sm">
                    Download your eCopy
                  </button>
                </form>
              ) : (
                <p className="text-[#d6cebe]">
                  Your download is not available yet, or the download limit was reached. Email {CLUB_EMAIL} with
                  your order code.
                </p>
              )}
            </>
          )}
          {(row.status === 'cancelled' || row.status === 'refunded') && (
            <p className="text-[#d6cebe]">This order is {row.status}. Email {CLUB_EMAIL} if you have questions.</p>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- The page ---------- */

export default function BookingApp() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [loadError, setLoadError] = useState(false);

  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [email2, setEmail2] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(readSaved);
  const [urlRef] = useState(refFromUrl);
  const [showForm, setShowForm] = useState(false);
  // Opened from the download email: show the order check first, not the order form.
  const fromEmail = !!urlRef && !showForm && !done;
  const [codeCopied, setCodeCopied] = useState(false);

  useEffect(() => {
    if (!urlRef) return;
    const t = window.setTimeout(() => document.getElementById('check-order')?.scrollIntoView({ behavior: 'smooth' }), 600);
    return () => window.clearTimeout(t);
  }, [urlRef]);
  const reopenSaved = () => {
    if (!saved) return;
    setDone({
      orderRef: saved.orderRef,
      name: saved.name,
      email: '',
      quantity: saved.quantity,
      product: {
        id: '',
        name: saved.productName,
        description: null,
        format: saved.format,
        price_kobo: saved.priceKobo,
        stock: null,
        available_from: null,
        available_until: null,
      },
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const forgetSaved = () => {
    clearSaved();
    setSaved(null);
  };

  useEffect(() => {
    if (!publicClient) {
      setLoadError(true);
      return;
    }
    publicClient
      .from('products')
      .select('id, name, description, format, price_kobo, stock, available_from, available_until')
      .order('price_kobo')
      .then(({ data, error: err }) => {
        if (err) setLoadError(true);
        else setProducts((data as Product[]) ?? []);
      });
    publicClient
      .from('site_settings')
      .select('value')
      .eq('key', 'booking')
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) setSettings(data.value as Settings);
      });
  }, []);

  useEffect(() => {
    if (products && !productId) {
      const firstOpen = products.find((p) => availability(p).open);
      if (firstOpen) setProductId(firstOpen.id);
    }
  }, [products, productId]);

  const product = products?.find((p) => p.id === productId);
  const maxQty = product && product.stock !== null ? Math.max(1, Math.min(10, product.stock)) : 10;

  const resetCheck = () => {
    setToken('');
    setResetKey((k) => k + 1);
  };

  const submit = async () => {
    setError(null);
    if (!product) return setError('Choose what you would like to order.');
    if (name.trim().length < 2) return setError('Please enter your full name.');
    const em = email.trim();
    const problem = emailProblem(em);
    if (problem) return setError(problem);
    if (em.toLowerCase() !== email2.trim().toLowerCase()) return setError('The two email addresses do not match.');
    if (phone.replace(/\D/g, '').length < 7) return setError('Please enter a valid phone number.');
    if (!consent) return setError('Please tick the box to accept how we use your details.');
    if (!token) return setError('Please complete the spam check below.');

    const qty = product.format === 'digital' ? 1 : quantity;
    setSubmitting(true);
    try {
      const res = await fetch('/api/order', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          productId: product.id,
          buyerName: name.trim(),
          email: em,
          phone: phone.trim(),
          quantity: qty,
          deliveryMethod: product.format === 'digital' ? 'digital' : 'pickup',
          consent: true,
          turnstileToken: token,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { orderRef?: string; error?: string };
      if (!res.ok || !data.orderRef) {
        setError(data.error || 'We could not place your order. Please try again.');
        resetCheck();
        return;
      }
      setDone({ orderRef: data.orderRef, name: name.trim(), email: em, product, quantity: qty });
      const mine: Saved = {
        orderRef: data.orderRef,
        name: name.trim(),
        productName: product.name,
        format: product.format,
        priceKobo: product.price_kobo,
        quantity: qty,
      };
      writeSaved(mine);
      setSaved(mine);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Network problem. Please check your connection and try again.');
      resetCheck();
    } finally {
      setSubmitting(false);
    }
  };

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(settings.accountNumber || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* copying is a convenience only */
    }
  };

  const copyCode = async () => {
    if (!done) return;
    try {
      await navigator.clipboard.writeText(done.orderRef);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      /* the code is selectable, so copying by hand still works */
    }
  };

  const bookAnother = () => {
    setDone(null);
    setError(null);
    setConsent(false);
    resetCheck();
  };

  const wa = settings.whatsapp
    ? `https://wa.me/${settings.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
        done ? `Hello, I have paid for order ${done.orderRef} (${done.name}). My receipt is attached.` : 'Hello'
      )}`
    : '';

  const anyOpen = !!products?.some((p) => availability(p).open);

  return (
    <div className="min-h-screen bg-[#080402] font-sans text-[#faf5ee]">
      <header className="border-b border-[#ea580c]/20 bg-[#0d0704]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
          <a href="/" className="flex items-center gap-3">
            <img src="/assets/brand/laumed-logo.jpg" alt="" className="h-10 w-10 rounded-lg object-cover" />
            <span className="font-serif text-lg font-bold text-white">LAUMED Journal Club</span>
          </a>
          <a href="/" className="text-sm text-[#fb923c] hover:underline">
            ← Back to website
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:px-6">
        <div className="space-y-2">
          <span className="font-mono text-xs font-semibold uppercase tracking-widest text-[#ea580c]">Pre-order</span>
          <h1 className="font-serif text-3xl font-bold text-white sm:text-4xl">Book the LAUMED Journal</h1>
          <p className="text-sm text-[#d6cebe]">
            Reserve your copy, pay by bank transfer, then send your receipt on WhatsApp. No account needed.
          </p>
        </div>

        {fromEmail && (
        <>
          <Tracker key={urlRef} initialRef={urlRef} initialEmail="" />
          <button type="button" onClick={() => setShowForm(true)} className="text-sm text-[#fb923c] hover:underline">
            Place a new order instead
          </button>
        </>
      )}

      {!done && saved && !urlRef && (
          <section className="initial-card space-y-3 p-6">
            <div className="font-mono text-xs uppercase tracking-wider text-[#fb923c]">Your last order on this device</div>
            <div className="font-mono text-xl font-bold text-[#ea580c]">{saved.orderRef}</div>
            <div className="text-sm text-white">
              {saved.productName} · {naira(saved.priceKobo * saved.quantity)}
            </div>
            <p className="text-xs text-[#a89f91]">
              Already paid? Use Check an order below with this code and your email.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={reopenSaved} className="btn-flame px-5 py-2 text-sm">
                View code and payment details
              </button>
              <button type="button" onClick={forgetSaved} className="text-sm text-[#fb923c] hover:underline">
                Remove from this device
              </button>
            </div>
          </section>
        )}

        {fromEmail ? null : done ? (
          <section className="initial-card space-y-5 p-6">
            <div className="space-y-1">
              <h2 className="font-serif text-2xl font-bold text-white">Order received, {done.name.split(' ')[0]}!</h2>
              <p className="text-sm text-[#d6cebe]">Your order code. Keep it, you need it to check your order. Tap the code to copy it.{codeCopied ? ' Copied!' : ''}</p>
            </div>
            <div role="button" tabIndex={0} title="Tap to copy" onClick={copyCode} onKeyDown={(e) => e.key === 'Enter' && copyCode()} className="cursor-pointer select-all rounded-xl border border-[#ea580c]/40 bg-[#140a05] p-4 text-center font-mono text-2xl font-bold tracking-wider text-[#ea580c]">
              {done.orderRef}
            </div>
            <div className="space-y-1 text-sm">
              <div className="text-white">
                {done.product.name}
                {done.product.format === 'printed' ? ` × ${done.quantity}` : ''}
              </div>
              <div className="text-lg font-semibold text-white">Amount to pay: {naira(done.product.price_kobo * done.quantity)}</div>
            </div>

            <div className="space-y-2 rounded-xl border border-[#ea580c]/30 p-4 text-sm">
              <div className="font-mono text-xs uppercase tracking-wider text-[#fb923c]">Step 1: pay by bank transfer</div>
              {settings.accountNumber ? (
                <>
                  <div>Bank: <span className="text-white">{settings.bankName}</span></div>
                  <div>Account name: <span className="text-white">{settings.accountName}</span></div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Account number: <span className="font-mono text-lg font-bold text-white">{settings.accountNumber}</span>
                    </span>
                    <button onClick={copyNumber} className="rounded-lg border border-[#ea580c]/40 px-3 py-1 text-xs text-[#fb923c]">
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div>
                    Put this in the transfer narration: <span className="font-mono text-white">{done.orderRef}</span>
                  </div>
                  {settings.instructions && <p className="text-[#d6cebe]">{settings.instructions}</p>}
                </>
              ) : (
                <p className="text-[#d6cebe]">
                  The club will send you the payment details. Email {CLUB_EMAIL} if you do not hear from us.
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-[#ea580c]/30 p-4 text-sm">
              <div className="font-mono text-xs uppercase tracking-wider text-[#fb923c]">Step 2: send your receipt</div>
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-flame inline-flex px-6 py-2.5 text-sm">
                  Send receipt on WhatsApp
                </a>
              ) : (
                <p className="text-[#d6cebe]">Email your receipt to {CLUB_EMAIL} with your order code.</p>
              )}
              <p className="text-xs text-[#a89f91]">
                An admin confirms your payment, then you can check your order below.
                {done.product.format === 'printed'
                  ? ' Hardcopies are collected at the launch event.'
                  : ' Your eCopy download appears there once payment is confirmed.'}
              </p>
            </div>

            <button onClick={bookAnother} className="text-sm text-[#fb923c] hover:underline">
              Place another order
            </button>
          </section>
        ) : loadError ? (
          <section className="initial-card p-6 text-sm text-[#d6cebe]">
            Booking is not available right now. Please try again later or email {CLUB_EMAIL}.
          </section>
        ) : products === null ? (
          <section className="initial-card p-6 text-sm text-[#d6cebe]">Loading…</section>
        ) : products.length === 0 || !anyOpen ? (
          <section className="initial-card space-y-2 p-6 text-sm text-[#d6cebe]">
            <p className="font-serif text-lg font-bold text-white">Pre-orders are not open yet</p>
            <p>Check back soon, or email {CLUB_EMAIL} and we will tell you when they open.</p>
          </section>
        ) : (
          <section className="initial-card space-y-6 p-6">
            <fieldset className="space-y-3">
              <legend className={`${LABEL} mb-2`}>What would you like?</legend>
              {products.map((p) => {
                const a = availability(p);
                return (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                      productId === p.id ? 'border-[#ea580c] bg-[#1e0e06]' : 'border-[#ea580c]/25'
                    } ${a.open ? '' : 'cursor-not-allowed opacity-50'}`}
                  >
                    <input
                      type="radio"
                      name="product"
                      className="mt-1"
                      checked={productId === p.id}
                      disabled={!a.open}
                      onChange={() => setProductId(p.id)}
                    />
                    <span className="space-y-0.5 text-sm">
                      <span className="block font-semibold text-white">
                        {p.name} · {naira(p.price_kobo)}
                      </span>
                      <span className="block text-xs text-[#fb923c]">
                        {p.format === 'printed' ? 'Hardcopy, collected at the launch event' : 'eCopy, downloaded after payment is confirmed'}
                        {a.note ? ` · ${a.note}` : ''}
                      </span>
                      {p.description && <span className="block text-xs text-[#d6cebe]">{p.description}</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>

            {product?.format === 'printed' && (
              <div className="space-y-1">
                <label className={LABEL} htmlFor="qty">Number of copies</label>
                <select id="qty" className={INPUT} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
                  {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label className={LABEL} htmlFor="name">Full name</label>
              <input id="name" className={INPUT} value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label className={LABEL} htmlFor="email">Email address</label>
                <input id="email" type="email" className={INPUT} value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className={LABEL} htmlFor="email2">Confirm email address</label>
                <input id="email2" type="email" className={INPUT} value={email2} autoComplete="off" onChange={(e) => setEmail2(e.target.value)} />
              </div>
            </div>
            <p className="-mt-3 text-xs text-[#a89f91]">
              Type it carefully: your order and eCopy download are tied to this address.
            </p>
            <div className="space-y-1">
              <label className={LABEL} htmlFor="phone">Phone / WhatsApp number</label>
              <input id="phone" type="tel" className={INPUT} value={phone} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
            </div>

            <label className="flex items-start gap-2 text-xs text-[#d6cebe]">
              <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                I agree that LAUMED Journal Club may use my name, email and phone number to process this order and
                contact me about it.
              </span>
            </label>

            <TurnstileBox onToken={setToken} resetKey={resetKey} />

            {error && (
              <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </p>
            )}

            <button onClick={submit} disabled={submitting} className="btn-flame w-full py-3 text-sm disabled:opacity-60">
              {submitting ? 'Placing your order…' : 'Place order'}
            </button>
          </section>
        )}

        {!fromEmail && <Tracker key={urlRef || done?.orderRef || 'none'} initialRef={urlRef || done?.orderRef || ''} initialEmail={urlRef ? '' : (done?.email ?? '')} />}
      </main>
    </div>
  );
}
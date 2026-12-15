import { handleMembership } from './membership.js';
import { handleSendDownload } from './email.js';;

// Handles image/PDF uploads from the admin panel and serves public files from R2.
// Everything else (the website itself) is served directly from static assets.

const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_PDF = 25 * 1024 * 1024;
const FOLDERS = ['events', 'covers', 'board', 'issues', 'misc'];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

// Decide the file type from its first bytes, never from what the browser claims
function sniff(buf) {
  const b = new Uint8Array(buf, 0, Math.min(12, buf.byteLength));
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg', image: true };
  if (b[0] === 0x89 && at(1, 'PNG')) return { type: 'image/png', ext: 'png', image: true };
  if (at(0, 'RIFF') && at(8, 'WEBP')) return { type: 'image/webp', ext: 'webp', image: true };
  if (at(0, '%PDF-')) return { type: 'application/pdf', ext: 'pdf', image: false };
  return null;
}

// The caller must be signed in to Supabase and be an editor or super admin.
// Both checks use the caller's own token, so no secret key is needed here.
async function requireEditor(request, env) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const headers = { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}` };

  const userRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers });
  if (!userRes.ok) return null;
  const user = await userRes.json();
  if (!user || !user.id) return null;

  const profRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/admin_profiles?select=role&user_id=eq.${encodeURIComponent(user.id)}`,
    { headers }
  );
  if (!profRes.ok) return null;
  const rows = await profRes.json();
  const role = rows && rows[0] && rows[0].role;
  return role === 'super_admin' || role === 'editor' ? { id: user.id, role } : null;
}

async function handleUpload(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'Server is not configured' }, 500);

  const editor = await requireEditor(request, env);
  if (!editor) return json({ error: 'Not allowed' }, 403);

  const folder = new URL(request.url).searchParams.get('folder') || 'misc';
  if (!FOLDERS.includes(folder)) return json({ error: 'Unknown folder' }, 400);

  const declared = Number(request.headers.get('content-length') || 0);
  if (!declared || declared > MAX_PDF) return json({ error: 'The file is empty or too large' }, 413);

  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_PDF) return json({ error: 'The file is empty or too large' }, 413);

  const kind = sniff(body);
  if (!kind) return json({ error: 'Only JPG, PNG, WebP and PDF files are allowed' }, 415);
  if (kind.image && body.byteLength > MAX_IMAGE) return json({ error: 'Images must be under 5 MB' }, 413);

  const key = `${folder}/${crypto.randomUUID()}.${kind.ext}`;
  await env.PUBLIC_FILES.put(key, body, {
    httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return json({ url: `/files/${key}` });
}

async function handleFile(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }
  let key;
  try {
    key = decodeURIComponent(new URL(request.url).pathname.slice('/files/'.length));
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!/^[a-z0-9-]+\/[A-Za-z0-9._-]+\.(webp|jpg|jpeg|png|pdf)$/.test(key) || key.includes('..')) {
    return new Response('Not found', { status: 404 });
  }

  const object = await env.PUBLIC_FILES.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('x-content-type-options', 'nosniff');
  if (!headers.get('cache-control')) headers.set('cache-control', 'public, max-age=86400');
  if (object.range) {
    const end = object.range.end !== undefined ? object.range.end : object.size - 1;
    headers.set('content-range', `bytes ${object.range.offset || 0}-${end}/${object.size}`);
  }
  const status = object.body ? (request.headers.get('range') !== null ? 206 : 200) : 304;
  return new Response(object.body, { headers, status });
}

const MAX_PRIVATE_PDF = 40 * 1024 * 1024;

const DOMAIN_TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com',
  'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahooo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com',
};

// Returns a message for the buyer, or null when the address looks fine
async function checkEmail(email) {
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  const bad = 'Please enter a valid email address';

  if (!local || local.length > 64 || !/^[A-Za-z0-9._%+'-]+$/.test(local)) return bad;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return bad;
  if (domain.length > 253 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return bad;
  if (DOMAIN_TYPOS[domain]) return `Did you mean ${local}@${DOMAIN_TYPOS[domain]}? Please check your email address.`;

  // Does the domain exist and accept mail? If the lookup fails, let the order through.
  try {
    for (const type of ['MX', 'A']) {
      const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, {
        headers: { accept: 'application/dns-json' },
      });
      if (!res.ok) return null;
      const dns = await res.json();
      if (dns.Status === 3) return 'That email domain does not exist. Please check your email address.';
      if (Array.isArray(dns.Answer) && dns.Answer.length > 0) return null;
    }
    return 'That email domain cannot receive mail. Please check your email address.';
  } catch {
    return null;
  }
}

// The new sb_secret_ keys go on the apikey header only. Old service_role keys (eyJ...) need Authorization too.
async function rpc(env, fn, args) {
  const headers = { apikey: env.SUPABASE_SECRET_KEY, 'content-type': 'application/json' };
  if (env.SUPABASE_SECRET_KEY.startsWith('eyJ')) headers.authorization = `Bearer ${env.SUPABASE_SECRET_KEY}`;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { ok: res.ok, data };
}

// Only messages we wrote ourselves are shown to buyers, never raw database errors
const FRIENDLY = [
  'Consent is required',
  'This product is not available',
  'Pre-orders have',
  'Not enough copies',
  'Printed copies',
  'Quantity must',
  'This item can only',
];

async function handleOrder(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.TURNSTILE_SECRET) {
    return json({ error: 'Server is not configured' }, 500);
  }
  if (Number(request.headers.get('content-length') || 0) > 10000) return json({ error: 'Request too large' }, 413);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }

  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const productId = str(body.productId, 40);
  const name = str(body.buyerName, 120);
  const email = str(body.email, 200);
  const phone = str(body.phone, 30);
  const address = str(body.deliveryAddress, 500);
  const method = str(body.deliveryMethod, 10);
  const qty = Number(body.quantity);

  if (!/^[0-9a-f-]{36}$/i.test(productId)) return json({ error: 'Unknown product' }, 400);
  if (name.length < 2) return json({ error: 'Please enter your full name' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Please enter a valid email address' }, 400);
  const emailProblem = await checkEmail(email);
  if (emailProblem) return json({ error: emailProblem }, 400);
  if (phone.length < 7) return json({ error: 'Please enter a valid phone number' }, 400);
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) return json({ error: 'Quantity must be between 1 and 20' }, 400);
  if (!['pickup', 'delivery', 'digital'].includes(method)) return json({ error: 'Choose how you will receive it' }, 400);
  if (body.consent !== true) return json({ error: 'Please accept the data consent' }, 400);

  // Spam check, after validation so a typo does not use up the one-time token
  const token = typeof body.turnstileToken === 'string' ? body.turnstileToken : '';
  if (!token) return json({ error: 'Please complete the spam check' }, 400);
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) form.append('remoteip', ip);
  const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const verdict = await verify.json().catch(() => ({}));
  if (!verdict.success) { console.log('turnstile failed', JSON.stringify(verdict['error-codes'] || [])); return json({ error: 'Spam check failed. Please try again.' }, 400); }

  const { ok, data } = await rpc(env, 'place_order', {
    p_product_id: productId,
    p_buyer_name: name,
    p_email: email,
    p_phone: phone,
    p_quantity: qty,
    p_delivery_method: method,
    p_delivery_address: address || null,
    p_consent: true,
  });
  if (!ok) {
    const msg = data && typeof data.message === 'string' ? data.message : '';
    const known = FRIENDLY.some((m) => msg.startsWith(m));
    return json({ error: known ? msg : 'We could not place your order. Please check the form and try again.' }, 400);
  }
  return json({ orderRef: data });
}

// POST form fields: ref, email. The email is kept out of the address bar on purpose.
async function handleDownload(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return json({ error: 'Server is not configured' }, 500);

  let ref = '';
  let email = '';
  try {
    const form = await request.formData();
    ref = String(form.get('ref') || '').trim().slice(0, 30);
    email = String(form.get('email') || '').trim().slice(0, 200);
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  if (!ref || !email) return json({ error: 'Missing order code or email' }, 400);

  const { ok, data } = await rpc(env, 'claim_download', { p_order_ref: ref, p_email: email });
  const row = ok && Array.isArray(data) ? data[0] : null;
  if (!row) return json({ error: 'No download is available for this order yet' }, 404);

  const object = await env.PRIVATE_FILES.get(row.r2_key);
  if (!object) return json({ error: 'The file is not available. Please contact the club.' }, 404);

  const filename = String(row.filename || 'download.pdf').replace(/[^A-Za-z0-9._-]/g, '-');
  const headers = new Headers({
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename="${filename}"`,
    'content-length': String(object.size),
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  });
  return new Response(object.body, { headers });
}

// Editors upload the paid journal here. It goes to the private bucket and is never served publicly.
async function handleUploadPrivate(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return json({ error: 'Server is not configured' }, 500);

  const editor = await requireEditor(request, env);
  if (!editor) return json({ error: 'Not allowed' }, 403);

  const declared = Number(request.headers.get('content-length') || 0);
  if (!declared || declared > MAX_PRIVATE_PDF) return json({ error: 'The file is empty or too large (40 MB maximum)' }, 413);

  const body = await request.arrayBuffer();
  const kind = sniff(body);
  if (!kind || kind.type !== 'application/pdf') return json({ error: 'Only PDF files are allowed here' }, 415);

  const key = `journal/${crypto.randomUUID()}.pdf`;
  await env.PRIVATE_FILES.put(key, body, { httpMetadata: { contentType: 'application/pdf' } });
  return json({ key });
}

const ADMIN_ROLES = ['super_admin', 'editor', 'moderator'];

// 14 characters with upper case, lower case and digits. Shown once to the super admin, never stored.
function tempPassword() {
  const pick = (set, n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => set[b % set.length]);
  const chars = [...pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 5), ...pick('abcdefghijkmnpqrstuvwxyz', 5), ...pick('23456789', 4)];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function secretHeaders(env) {
  const h = { apikey: env.SUPABASE_SECRET_KEY, 'content-type': 'application/json' };
  if (env.SUPABASE_SECRET_KEY.startsWith('eyJ')) h.authorization = `Bearer ${env.SUPABASE_SECRET_KEY}`;
  return h;
}

// Super admins create an officer login and give it a role in one step.
async function handleAdminCreate(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SECRET_KEY) {
    return json({ error: 'Server is not configured' }, 500);
  }
  const caller = await requireEditor(request, env);
  if (!caller || caller.role !== 'super_admin') return json({ error: 'Not allowed' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
  const role = typeof body.role === 'string' ? body.role : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Please enter a valid email address' }, 400);
  if (fullName.length < 2) return json({ error: 'Please enter their full name' }, 400);
  if (!ADMIN_ROLES.includes(role)) return json({ error: 'Choose a role' }, 400);

  const password = tempPassword();
  let reused = false;
  const create = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: secretHeaders(env),
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const created = await create.json().catch(() => ({}));
  if (!create.ok || !created.id) {
    const note = String(created.msg || created.message || '');
    const exists = created.error_code === 'email_exists' || created.error_code === 'user_already_exists' || /already/i.test(note);
    if (!exists) return json({ error: `Could not create the login. ${note}`.trim() }, 400);
    // The email already has a login (for example someone whose access was removed): give it a role again with a fresh password
    const found = await rpc(env, 'admin_user_id_by_email', { p_email: email });
    if (!found.ok || typeof found.data !== 'string') return json({ error: 'Could not find that login.' }, 400);
    const already = await fetch(`${env.SUPABASE_URL}/rest/v1/admin_profiles?select=user_id&user_id=eq.${found.data}`, { headers: secretHeaders(env) });
    const alreadyRows = already.ok ? await already.json().catch(() => []) : [];
    if (Array.isArray(alreadyRows) && alreadyRows.length > 0) return json({ error: 'That person already has admin access.' }, 400);
    const reset = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${found.data}`, { method: 'PUT', headers: secretHeaders(env), body: JSON.stringify({ password }) });
    if (!reset.ok) return json({ error: 'Could not reset their password.' }, 500);
    created.id = found.data;
    reused = true;
  }

  const profile = await fetch(`${env.SUPABASE_URL}/rest/v1/admin_profiles`, {
    method: 'POST',
    headers: { ...secretHeaders(env), prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: created.id, full_name: fullName, role }),
  });
  if (!profile.ok) {
    if (!reused) await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${created.id}`, { method: 'DELETE', headers: secretHeaders(env) });
    return json({ error: 'Could not set the role, so nothing was created.' }, 500);
  }
  return json({ email, fullName, role, password, existing: reused });
}

const PAGE_PATHS = ['/journal-club', '/journal', '/journal-abstracts', '/events', '/membership', '/about', '/resources', '/contact'];

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/upload') return handleUpload(request, env);
    if (pathname === '/api/upload-private') return handleUploadPrivate(request, env);
    if (pathname === '/api/order') return handleOrder(request, env);
    if (pathname === '/api/membership') return handleMembership(request, env, { json, rpc, checkEmail });
    if (pathname === '/api/send-download') return handleSendDownload(request, env, { json, requireEditor, secretHeaders });
    if (pathname === '/api/admin-create') return handleAdminCreate(request, env);
    if (pathname === '/api/download') return handleDownload(request, env);
    if (pathname.startsWith('/files/')) return handleFile(request, env);
        if (PAGE_PATHS.includes(pathname.replace(/\/+$/, ''))) {
      const url = new URL(request.url);
      url.pathname = '/';
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
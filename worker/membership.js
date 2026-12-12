// Public membership applications.
// Order of checks: the club's open/closed switch, then the details, then the spam check,
// then the database function submit_membership (callable only with the secret key).

const FRIENDLY = ['Applications are not open', 'You have already applied', 'Consent is required'];

// Fails closed: if the switch cannot be read, applications are treated as closed.
async function isOpen(env) {
  if (!env.SUPABASE_ANON_KEY) return false;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/site_settings?select=value&key=eq.membership`, {
      headers: { apikey: env.SUPABASE_ANON_KEY },
    });
    if (!res.ok) return false;
    const rows = await res.json();
    return !!(rows && rows[0] && rows[0].value && rows[0].value.open === true);
  } catch {
    return false;
  }
}

export async function handleMembership(request, env, { json, rpc, checkEmail }) {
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
  if (!body || typeof body !== 'object') return json({ error: 'Invalid request' }, 400);

  if (!(await isOpen(env))) return json({ error: 'Applications are not open right now' }, 403);

  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const name = str(body.fullName, 120);
  const matric = str(body.matricNumber, 40);
  const email = str(body.email, 200);
  const phone = str(body.phone, 30);
  const level = str(body.level, 60);
  const department = str(body.department, 100);
  const reason = str(body.reason, 1000);

  if (name.length < 2) return json({ error: 'Please enter your full name' }, 400);
  if (matric.length < 3) return json({ error: 'Please enter your matric number' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Please enter a valid email address' }, 400);
  const emailProblem = await checkEmail(email);
  if (emailProblem) return json({ error: emailProblem }, 400);
  if (phone.replace(/\D/g, '').length < 7) return json({ error: 'Please enter a valid phone number' }, 400);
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
  if (!verdict.success) {
    console.log('turnstile failed', JSON.stringify(verdict['error-codes'] || []));
    return json({ error: 'Spam check failed. Please try again.' }, 400);
  }

  const { ok, data } = await rpc(env, 'submit_membership', {
    p_full_name: name,
    p_matric: matric,
    p_email: email,
    p_phone: phone,
    p_level: level,
    p_department: department,
    p_reason: reason,
    p_consent: true,
  });
  if (!ok) {
    const msg = data && typeof data.message === 'string' ? data.message : '';
    const known = FRIENDLY.some((m) => msg.startsWith(m));
    return json({ error: known ? msg : 'We could not submit your application. Please check the form and try again.' }, 400);
  }
  return json({ ok: true });
}
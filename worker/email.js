// Emails a buyer their download instructions once an admin has confirmed payment.
// Best effort: Mark paid never depends on this. Needs the RESEND_API_KEY secret.

const FROM = 'LAUMED Journal Club <journal@laumedjc.org>';
const REPLY_TO = 'laumedjc@gmail.com';
const SITE = 'https://laumedjc.org';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildEmail(order, productName) {
  const first = esc(String(order.buyer_name || '').trim().split(/\s+/)[0] || 'there');
  const name = esc(productName);
const ref = esc(order.order_ref);
  const link = `${SITE}/book/?ref=${encodeURIComponent(order.order_ref)}`;
    const subject = 'Your LAUMED Journal eCopy is ready to download';
  const text =
    `Hello ${String(order.buyer_name || '').trim().split(/\s+/)[0] || 'there'},\n\n` +
    `Your payment has been confirmed. Your copy of ${productName} is ready.\n\n` +
    `Your order code: ${order.order_ref}\n\n` +
    `To download it:\n` +
    `1. Open ${link}\n` +
    `2. Your order code is already filled in under "Check an order". Enter this email address.\n` +
    `3. Press "Download your eCopy".\n\n` +
    `You can download up to 10 times. If anything goes wrong, reply to this email.\n\n` +
    `LAUMED Journal Club, LAUTECH`;
  const html =
    `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#222;line-height:1.5">` +
    `<h2 style="margin:0 0 12px">Your eCopy is ready</h2>` +
    `<p>Hello ${first},</p>` +
    `<p>Your payment has been confirmed. Your copy of <strong>${name}</strong> is ready.</p>` +
    `<p style="margin:16px 0;padding:12px;background:#f6f1ea;border-radius:8px;font-family:monospace;font-size:18px;text-align:center">${ref}</p>` +
    `<ol><li>Open <a href="${link}">${SITE}/book/</a></li>` +
    `<li>Your order code is already filled in under <em>Check an order</em>. Enter this email address.</li>` +
    `<li>Press <em>Download your eCopy</em>.</li></ol>` +
    `<p style="font-size:13px;color:#555">You can download up to 10 times. If anything goes wrong, just reply to this email.</p>` +
    `<p style="font-size:13px;color:#555">LAUMED Journal Club, LAUTECH</p></div>`;
  return { subject, text, html };
}

export async function handleSendDownload(request, env, { json, requireEditor, secretHeaders }) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SECRET_KEY) {
    return json({ error: 'Server is not configured' }, 500);
  }
  const editor = await requireEditor(request, env);
  if (!editor) return json({ error: 'Not allowed' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  const orderId = typeof body.orderId === 'string' ? body.orderId : '';
  const force = body.force === true;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return json({ error: 'Unknown order' }, 400);

  // Without a key the feature is simply off. Nothing else is affected.
  if (!env.RESEND_API_KEY) return json({ sent: false, reason: 'not-configured' });

  const res = await fetch(
    `${env.SUPABASE_URL}/rest/v1/orders?select=id,order_ref,email,buyer_name,status,download_emailed_at,products(name,format)&id=eq.${orderId}`,
    { headers: secretHeaders(env) }
  );
  const rows = res.ok ? await res.json().catch(() => []) : [];
  const order = Array.isArray(rows) ? rows[0] : null;
  if (!order) return json({ error: 'Order not found' }, 404);

  const product = order.products;
  if (!product || product.format !== 'digital') return json({ sent: false, reason: 'not-digital' });
  if (order.status !== 'paid' && order.status !== 'fulfilled') return json({ sent: false, reason: 'not-paid' });
  if (order.download_emailed_at && !force) return json({ sent: false, reason: 'already-sent' });

  const mail = buildEmail(order, product.name);
  const headers = { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  if (!force) headers['Idempotency-Key'] = `download-${order.id}`;

  let sendRes;
  try {
    sendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: FROM,
        to: [order.email],
        reply_to: REPLY_TO,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      }),
    });
  } catch {
    return json({ sent: false, reason: 'network' });
  }
  if (!sendRes.ok) {
    const detail = (await sendRes.text().catch(() => '')).slice(0, 300);
    console.log('resend failed', sendRes.status, detail);
    return json({ sent: false, reason: 'send-failed' });
  }

  await fetch(`${env.SUPABASE_URL}/rest/v1/orders?id=eq.${order.id}`, {
    method: 'PATCH',
    headers: { ...secretHeaders(env), prefer: 'return=minimal' },
    body: JSON.stringify({ download_emailed_at: new Date().toISOString() }),
  });
  return json({ sent: true });
}
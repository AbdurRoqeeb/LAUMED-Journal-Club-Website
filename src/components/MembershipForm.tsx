import React, { useCallback, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { FormsPaused } from './FormsPaused';
import { TurnstileBox } from './TurnstileBox';
import { useMembershipOpen } from '../lib/membership';

const INPUT =
  'w-full px-3.5 py-2.5 bg-[#080402] border border-[#ea580c]/30 rounded-xl text-sm text-white placeholder:text-[#8c7e72] focus:outline-none focus:border-[#ea580c]';
const LABEL = 'text-xs font-medium text-[#faf5ee]';

const LEVELS = [
  '300L MB;BS',
  '400L MB;BS',
  '500L MB;BS',
  '600L MB;BS',
  'Allied Health Sciences',
  'House Officer / Resident',
];

export const MembershipForm: React.FC = () => {
  const open = useMembershipOpen();
  const [fullName, setFullName] = useState('');
  const [matric, setMatric] = useState('');
  const [level, setLevel] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneName, setDoneName] = useState<string | null>(null);
  const onToken = useCallback((t: string) => setToken(t), []);

  if (open === null) return <p className="text-center text-xs text-[#d6cebe]">Loading…</p>;
  if (!open) return <FormsPaused topic="membership" />;

  if (doneName) {
    return (
      <div className="text-center py-6 space-y-4">
        <div className="w-14 h-14 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h4 className="text-xl font-serif font-bold text-white">Application received, {doneName.split(' ')[0]}!</h4>
        <p className="text-xs text-[#d6cebe] max-w-md mx-auto">
          The executives will review it. We will contact you by WhatsApp or email.
        </p>
        <button
          type="button"
          className="btn-flame px-6 py-2.5 text-xs"
          onClick={() => {
            setDoneName(null);
            setFullName(''); setMatric(''); setLevel(''); setDepartment('');
            setEmail(''); setPhone(''); setReason(''); setConsent(false);
            setToken('');
          }}
        >
          Submit another application
        </button>
      </div>
    );
  }

  const resetCheck = () => {
    setToken('');
    setResetKey((k) => k + 1);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) return setError('Please enter your full name.');
    if (matric.trim().length < 3) return setError('Please enter your matric number.');
    if (!level) return setError('Please choose your level.');
    if (!department.trim()) return setError('Please enter your department.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Please enter a valid email address.');
    if (phone.replace(/\D/g, '').length < 7) return setError('Please enter a valid phone number.');
    if (!consent) return setError('Please tick the box to accept how we use your details.');
    if (!token) return setError('Please complete the spam check below.');

    setSubmitting(true);
    try {
      const res = await fetch('/api/membership', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          matricNumber: matric.trim(),
          level,
          department: department.trim(),
          email: email.trim(),
          phone: phone.trim(),
          reason: reason.trim(),
          consent: true,
          turnstileToken: token,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'We could not submit your application. Please try again.');
        resetCheck();
        return;
      }
      setDoneName(fullName.trim());
    } catch {
      setError('Network problem. Please check your connection and try again.');
      resetCheck();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1">
        <label className={LABEL} htmlFor="m-name">Full name <span className="text-[#ea580c]">*</span></label>
        <input id="m-name" className={INPUT} value={fullName} autoComplete="name" onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className={LABEL} htmlFor="m-matric">Matric number <span className="text-[#ea580c]">*</span></label>
          <input id="m-matric" className={INPUT} value={matric} onChange={(e) => setMatric(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className={LABEL} htmlFor="m-level">Level <span className="text-[#ea580c]">*</span></label>
          <select id="m-level" className={INPUT} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">Select your level</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <label className={LABEL} htmlFor="m-dept">Department <span className="text-[#ea580c]">*</span></label>
        <input id="m-dept" className={INPUT} value={department} onChange={(e) => setDepartment(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className={LABEL} htmlFor="m-email">Email address <span className="text-[#ea580c]">*</span></label>
          <input id="m-email" type="email" className={INPUT} value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className={LABEL} htmlFor="m-phone">Phone / WhatsApp <span className="text-[#ea580c]">*</span></label>
          <input id="m-phone" type="tel" className={INPUT} value={phone} autoComplete="tel" onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1">
        <label className={LABEL} htmlFor="m-reason">Why do you want to join? (optional)</label>
        <textarea id="m-reason" rows={3} maxLength={1000} className={INPUT} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <label className="flex items-start gap-2 text-xs text-[#d6cebe]">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          I agree that LAUMED Journal Club may use these details to process my application and contact me about it.
        </span>
      </label>
      <TurnstileBox onToken={onToken} resetKey={resetKey} />
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting} className="btn-flame w-full py-3 disabled:opacity-60">
        {submitting ? 'Submitting…' : 'Submit membership application'}
      </button>
    </form>
  );
};
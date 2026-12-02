import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Badge, Button, Card, Field, PageHeader, inputClass } from './ui';
import { confirmDialog, notify } from './dialogs';
import { formatDateTime } from './util';

type Role = 'super_admin' | 'editor' | 'moderator';

interface AdminRow {
  user_id: string;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
  last_sign_in_at: string | null;
}

interface Created {
  email: string;
  fullName: string;
  role: Role;
  password: string;
  existing?: boolean;
}

const ROLES: Role[] = ['editor', 'moderator', 'super_admin'];

const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super admin',
  editor: 'Editor',
  moderator: 'Moderator',
};

const ROLE_HELP: Record<Role, string> = {
  super_admin: 'Everything, including the bank details and admin accounts. Keep this to one or two people.',
  editor: 'Events, resources, products and orders (can mark orders paid).',
  moderator: 'Membership applications, contact messages and feedback only.',
};

const ROLE_TONE: Record<Role, 'green' | 'amber' | 'gray'> = {
  super_admin: 'amber',
  editor: 'green',
  moderator: 'gray',
};

export default function AdminAccounts({ currentUserId }: { currentUserId: string }) {
  const [rows, setRows] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('list_admins');
    if (error) notify(error.message, 'error');
    else setRows((data as AdminRow[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    if (busy) return;
    if (
      role === 'super_admin' &&
      !(await confirmDialog(
        `Make ${fullName.trim() || 'this person'} a super admin? They will be able to change the bank details and manage admin accounts.`
      ))
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) {
        notify('Please sign in again.', 'error');
        return;
      }
      const res = await fetch('/api/admin-create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, fullName, role }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Created> & { error?: string };
      if (!res.ok || !data.password) {
        notify(data.error || 'Could not create the login.', 'error');
        return;
      }
      setCreated(data as Created);
      setEmail('');
      setFullName('');
      setRole('editor');
      load();
    } catch {
      notify('Network problem. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(created?.password ?? '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* copying is a convenience only */
    }
  };

  const changeRole = async (r: AdminRow, next: Role) => {
    if (next === r.role) return;
    if (
      next === 'super_admin' &&
      !(await confirmDialog(
        `Make ${r.full_name} a super admin? They will be able to change the bank details and manage admin accounts.`
      ))
    ) {
      return;
    }
    if (r.role === 'super_admin' && !(await confirmDialog(`Take away super admin rights from ${r.full_name}?`))) {
      return;
    }
    const { error } = await supabase.from('admin_profiles').update({ role: next }).eq('user_id', r.user_id);
    if (error) notify(error.message, 'error');
    else notify(`${r.full_name} is now ${ROLE_LABEL[next]}.`);
    load();
  };

  const removeAccess = async (r: AdminRow) => {
    if (
      !(await confirmDialog(
        `Cancel admin access for ${r.full_name} (${r.email})? They will no longer be able to use the control room.`
      ))
    ) {
      return;
    }
    const { error } = await supabase.from('admin_profiles').delete().eq('user_id', r.user_id);
    if (error) notify(error.message, 'error');
    else notify(`${r.full_name} no longer has admin access.`);
    load();
  };

  return (
    <div>
      <PageHeader title="Admin accounts" subtitle="Who can use this control room, and what each person can do." />

      <Card className="mb-5 space-y-2 text-sm text-cream/80">
        {ROLES.map((x) => (
          <p key={x}>
            <span className="font-semibold text-white">{ROLE_LABEL[x]}:</span> {ROLE_HELP[x]}
          </p>
        ))}
      </Card>

      {created && (
        <div className="mb-5 space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
          <h3 className="font-serif text-lg font-bold text-white">{created.existing ? 'Access restored for' : 'Login created for'} {created.fullName}</h3>
          <p className="text-sm text-cream/80">
            Email: <span className="text-white">{created.email}</span> · Role: {ROLE_LABEL[created.role]}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-black/40 px-3 py-2 font-mono text-lg font-bold text-white">
              {created.password}
            </code>
            <Button variant="secondary" onClick={copyPassword}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="text-xs text-amber-200">
            This temporary password is shown once and is not stored anywhere. Send it to {created.fullName} privately,
            not in a group chat. They sign in at /admin/ and press Change password.
          </p>
          <Button variant="secondary" onClick={() => setCreated(null)}>
            Done, I have sent it
          </Button>
        </div>
      )}

      <Card className="mb-6 space-y-4">
        <h3 className="font-serif text-lg font-bold text-white">Add an admin</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email">
            <input
              type="email"
              className={inputClass}
              value={email}
              autoComplete="off"
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Full name">
            <input
              className={inputClass}
              value={fullName}
              autoComplete="off"
              onChange={(e) => setFullName(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Role" hint={ROLE_HELP[role]}>
          <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((x) => (
              <option key={x} value={x}>
                {ROLE_LABEL[x]}
              </option>
            ))}
          </select>
        </Field>
        <Button onClick={add} disabled={busy || !email.trim() || fullName.trim().length < 2}>
          {busy ? 'Creating…' : 'Create login'}
        </Button>
      </Card>

      {loading ? (
        <p className="text-sm text-cream/70">Loading admins…</p>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-sm text-cream/80">No admins found.</p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const me = r.user_id === currentUserId;
            return (
              <li key={r.user_id}>
                <Card className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-bold text-white">{r.full_name}</h3>
                      <Badge tone={ROLE_TONE[r.role]}>{ROLE_LABEL[r.role]}</Badge>
                      {me && <Badge>You</Badge>}
                    </div>
                    <p className="text-sm text-cream/70">{r.email}</p>
                    <p className="text-xs text-cream/50">
                      Added {formatDateTime(r.created_at)} ·{' '}
                      {r.last_sign_in_at ? `Last sign-in ${formatDateTime(r.last_sign_in_at)}` : 'Never signed in'}
                    </p>
                  </div>
                  {me ? (
                    <p className="text-xs text-cream/50">Another super admin changes your role.</p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className={`${inputClass} max-w-[11rem]`}
                        value={r.role}
                        onChange={(e) => changeRole(r, e.target.value as Role)}
                      >
                        {ROLES.map((x) => (
                          <option key={x} value={x}>
                            {ROLE_LABEL[x]}
                          </option>
                        ))}
                      </select>
                      <Button variant="danger" onClick={() => removeAccess(r)}>
                        Remove access
                      </Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
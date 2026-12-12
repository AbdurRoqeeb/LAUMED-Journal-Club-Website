import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Badge, Button, Card } from './ui';
import { confirmDialog, notify } from './dialogs';

export default function MembershipSwitch() {
  const [open, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'membership')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) notify(error.message, 'error');
        else setOpen(data?.value?.open === true);
      });
  }, []);

  const flip = async () => {
    if (open === null) return;
    const next = !open;
    const ok = await confirmDialog(
      next
        ? 'Open membership applications to the public now?'
        : 'Close membership applications? The form will show a "not open" notice.'
    );
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.from('site_settings').upsert({ key: 'membership', value: { open: next } });
    setBusy(false);
    if (error) return notify(error.message, 'error');
    setOpen(next);
    notify(next ? 'Applications are now open.' : 'Applications are now closed.');
  };

  return (
    <Card className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <div className="flex items-center gap-2">
          <h3 className="font-serif text-lg font-bold text-white">Public applications</h3>
          {open !== null && <Badge tone={open ? 'green' : 'gray'}>{open ? 'open' : 'closed'}</Badge>}
        </div>
        <p className="mt-1 text-sm text-cream/70">
          Controls the Join Club form on the website. Takes effect straight away.
        </p>
      </div>
      <Button variant={open ? 'secondary' : 'primary'} onClick={flip} disabled={busy || open === null}>
        {open ? 'Close applications' : 'Open applications'}
      </Button>
    </Card>
  );
}
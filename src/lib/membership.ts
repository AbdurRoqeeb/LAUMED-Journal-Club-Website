import { useEffect, useState } from 'react';
import { publicClient } from './content';

// null while loading. Anything unexpected counts as closed.
export function useMembershipOpen(): boolean | null {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (!publicClient) {
      setOpen(false);
      return;
    }
    let cancelled = false;
    publicClient
      .from('site_settings')
      .select('value')
      .eq('key', 'membership')
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setOpen(!error && data?.value?.open === true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return open;
}
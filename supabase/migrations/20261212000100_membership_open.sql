-- Membership applications: an open/closed switch, and the Worker as the only way in.

insert into public.site_settings (key, value)
values ('membership', '{"open": false}'::jsonb)
on conflict (key) do nothing;

-- Anyone holding the public key could insert rows directly and skip the spam check.
drop policy if exists "anyone can apply" on public.membership_applications;

create or replace function public.submit_membership(
  p_full_name text,
  p_matric text,
  p_email text,
  p_phone text,
  p_level text,
  p_department text,
  p_reason text,
  p_consent boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open boolean;
begin
  select coalesce((value ->> 'open')::boolean, false) into v_open
  from public.site_settings
  where key = 'membership';

  if not coalesce(v_open, false) then
    raise exception 'Applications are not open right now';
  end if;
  if not coalesce(p_consent, false) then
    raise exception 'Consent is required to apply';
  end if;
  if exists (
    select 1 from public.membership_applications a
    where a.status in ('pending', 'approved')
      and (lower(a.email) = lower(trim(p_email))
           or lower(a.matric_number) = lower(trim(p_matric)))
  ) then
    raise exception 'You have already applied';
  end if;

  insert into public.membership_applications
    (full_name, matric_number, email, phone, level, department, reason, consent)
  values
    (trim(p_full_name), trim(p_matric), trim(p_email), trim(p_phone),
     nullif(trim(p_level), ''), nullif(trim(p_department), ''), nullif(trim(p_reason), ''), true);

  return true;
end;
$$;

revoke all on function public.submit_membership(text, text, text, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.submit_membership(text, text, text, text, text, text, text, boolean)
  to service_role;
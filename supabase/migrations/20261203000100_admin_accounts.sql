-- Admin accounts:
-- 1. list officers with their emails (super admins only)
-- 2. never let the club end up with no super admin

create or replace function public.list_admins()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  return query
  select p.user_id, u.email::text, p.full_name, p.role::text, p.created_at, u.last_sign_in_at
  from public.admin_profiles p
  join auth.users u on u.id = p.user_id
  order by p.created_at;
end;
$$;

revoke all on function public.list_admins() from public, anon;
grant execute on function public.list_admins() to authenticated;

create or replace function public.keep_one_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role::text = 'super_admin'
     and (tg_op = 'DELETE' or new.role::text <> 'super_admin')
     and not exists (
       select 1 from public.admin_profiles p
       where p.role::text = 'super_admin' and p.user_id <> old.user_id
     ) then
    raise exception 'The club must keep at least one super admin';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists keep_one_super_admin on public.admin_profiles;
create trigger keep_one_super_admin
before update of role or delete on public.admin_profiles
for each row execute function public.keep_one_super_admin();
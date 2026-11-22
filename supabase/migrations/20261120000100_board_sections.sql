alter table public.editorial_board
  add column section text not null default 'executive'
    check (section in ('executive', 'consultant')),
  add column details jsonb not null default '{}'::jsonb,
  add column legacy_key text unique;
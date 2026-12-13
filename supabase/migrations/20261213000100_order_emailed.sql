-- Remembers when the download email went out, so a repeated Mark paid does not send it twice.
alter table public.orders add column if not exists download_emailed_at timestamptz;
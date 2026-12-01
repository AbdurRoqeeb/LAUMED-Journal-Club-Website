-- Booking backend:
-- 1. delivery follows the product (digital = download, printed = collect or deliver)
-- 2. orders are placed only through the Worker, after a spam check
-- 3. digital downloads are released by order code + email, at most 10 times

alter table public.orders add column if not exists downloads int not null default 0;

create or replace function public.place_order(
  p_product_id uuid,
  p_buyer_name text,
  p_email text,
  p_phone text,
  p_quantity int,
  p_delivery_method public.delivery_method,
  p_delivery_address text,
  p_consent boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.products%rowtype;
  v_ref text;
  v_method public.delivery_method;
  v_qty int;
begin
  if not coalesce(p_consent, false) then
    raise exception 'Consent is required to place an order';
  end if;

  -- Lock the product so two buyers cannot take the last copy at the same time
  select * into p from public.products where id = p_product_id for update;
  if not found or not p.is_active then
    raise exception 'This product is not available';
  end if;
  if p.available_from is not null and now() < p.available_from then
    raise exception 'Pre-orders have not opened yet';
  end if;
  if p.available_until is not null and now() > p.available_until then
    raise exception 'Pre-orders have closed';
  end if;

  if p.format = 'digital' then
    v_method := 'digital';
    v_qty := 1;
  else
    if p_delivery_method = 'digital' then
      raise exception 'Printed copies cannot be delivered digitally';
    end if;
    v_method := p_delivery_method;
    v_qty := p_quantity;
  end if;

  if v_qty < 1 or v_qty > 20 then
    raise exception 'Quantity must be between 1 and 20';
  end if;
  if p.stock is not null and p.stock < v_qty then
    raise exception 'Not enough copies available';
  end if;
  if p.requires_product_id is not null and not exists (
    select 1 from public.orders o
    where o.product_id = p.requires_product_id
      and lower(o.email) = lower(trim(p_email))
      and o.status in ('paid', 'fulfilled')
  ) then
    raise exception 'This item can only be ordered by buyers of the required companion product';
  end if;

  insert into public.orders (
    product_id, buyer_name, email, phone, quantity,
    delivery_method, delivery_address, amount_kobo, consent
  )
  values (
    p.id, trim(p_buyer_name), trim(p_email), trim(p_phone), v_qty,
    v_method,
    case when v_method = 'delivery' then nullif(trim(p_delivery_address), '') else null end,
    p.price_kobo * v_qty, true
  )
  returning order_ref into v_ref;

  if p.stock is not null then
    update public.products set stock = stock - v_qty where id = p.id;
  end if;

  return v_ref;
end;
$$;

-- Only the Worker (which verifies the spam check first) may place orders
revoke all on function public.place_order(uuid, text, text, text, int, public.delivery_method, text, boolean)
  from public, anon, authenticated;
grant execute on function public.place_order(uuid, text, text, text, int, public.delivery_method, text, boolean)
  to service_role;

-- Order tracking: a buyer checks with the code plus the email used
drop function if exists public.get_order_status(text, text);

create function public.get_order_status(p_order_ref text, p_email text)
returns table (
  order_ref text,
  product_name text,
  product_format public.product_format,
  quantity int,
  amount_kobo int,
  status public.order_status,
  delivery_method public.delivery_method,
  created_at timestamptz,
  can_download boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.order_ref, p.name, p.format, o.quantity, o.amount_kobo, o.status, o.delivery_method, o.created_at,
         (o.status in ('paid', 'fulfilled')
          and p.format = 'digital'
          and o.downloads < 10
          and exists (select 1 from public.protected_files f where f.product_id = p.id)) as can_download
  from public.orders o
  join public.products p on p.id = o.product_id
  where o.order_ref = upper(trim(p_order_ref))
    and lower(o.email) = lower(trim(p_email));
$$;

revoke all on function public.get_order_status(text, text) from public;
grant execute on function public.get_order_status(text, text) to anon, authenticated;

-- Releases the private file for a paid digital order and counts the download
create or replace function public.claim_download(p_order_ref text, p_email text)
returns table (r2_key text, filename text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders%rowtype;
  prod public.products%rowtype;
  pf public.protected_files%rowtype;
begin
  select * into o from public.orders
  where order_ref = upper(trim(p_order_ref)) and lower(email) = lower(trim(p_email))
  for update;
  if not found or o.status not in ('paid', 'fulfilled') or o.downloads >= 10 then
    return;
  end if;

  select * into prod from public.products where id = o.product_id;
  if prod.format <> 'digital' then
    return;
  end if;

  select * into pf from public.protected_files
  where product_id = o.product_id
  order by created_at desc
  limit 1;
  if not found then
    return;
  end if;

  update public.orders set downloads = downloads + 1 where id = o.id;
  return query select pf.r2_key, (prod.slug || '.pdf')::text;
end;
$$;

revoke all on function public.claim_download(text, text) from public, anon, authenticated;
grant execute on function public.claim_download(text, text) to service_role;
-- Stock follows the order status:
--   pending, paid, fulfilled  = copies are held
--   cancelled, refunded       = copies are returned
-- Changing between the two groups returns or takes the copies. Unlimited-stock products are ignored.

create or replace function public.sync_stock_on_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  was_held boolean;
  is_held boolean;
  p_stock int;
begin
  was_held := old.status::text in ('pending', 'paid', 'fulfilled');
  is_held := new.status::text in ('pending', 'paid', 'fulfilled');
  if was_held = is_held then
    return new;
  end if;

  select stock into p_stock from public.products where id = new.product_id for update;
  if p_stock is null then
    return new;
  end if;

  if is_held then
    if p_stock < new.quantity then
      raise exception 'Not enough copies in stock to reopen this order';
    end if;
    update public.products set stock = stock - new.quantity where id = new.product_id;
  else
    update public.products set stock = stock + new.quantity where id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_stock_on_order_status on public.orders;
create trigger sync_stock_on_order_status
after update of status on public.orders
for each row execute function public.sync_stock_on_order_status();
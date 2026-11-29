-- ============================================================
-- 053_reserve_stock_on_confirm.sql — el stock se descuenta al
-- confirmar el pedido (confirm_order), no solo al aprobar el pago.
--
-- Decision de Jose (2026-11-29), en respuesta al hallazgo de Fase 7
-- (docs/TESTING.md #20, docs/AI_WORKLOG.md): dos clientes podian
-- "ganar" la ultima unidad de un producto casi al mismo tiempo porque
-- el stock solo se tocaba al aprobar el comprobante de pago, mucho
-- despues de que el pedido ya tuviera su order_code.
--
-- Que cambia:
-- 1. deals.stock_applied (boolean) — true = el stock de ESTE pedido
--    ya esta descontado del inventario ahora mismo. Reemplaza el
--    supuesto implicito "solo los pedidos 'won' tienen stock
--    descontado" que tenian los triggers existentes.
-- 2. reserve_stock_for_deal(deal_id) — funcion nueva, llamada desde
--    confirm_order (src/lib/deals/conversation-cart.ts) justo antes
--    de asignar el order_code: descuenta, de forma atomica y todo-o-
--    nada, el stock de cada item con track_stock=true. Si cualquier
--    producto ya no tiene suficiente, aborta la funcion completa (se
--    deshace automaticamente por ser una sola transaccion) y lanza
--    'out_of_stock:<nombre>', que confirm_order traduce a un mensaje
--    para el cliente sin asignar order_code — el carrito queda igual
--    para que ajuste cantidades y reintente.
-- 3. handle_deal_status_stock_change() — ya no descuenta stock al
--    pasar a 'won' si el pedido ya lo tenia reservado desde
--    confirm_order (stock_applied=true); eso solo pasa para pedidos
--    creados directamente como 'won' sin pasar por el carrito de IA
--    (ej. venta manual desde Pipelines). Libera stock en cualquier
--    transicion hacia 'lost' si stock_applied era true — esto ya
--    cubre cancel_order sin tocarlo, que solo pone status='lost'.
--    Cambia de AFTER a BEFORE UPDATE para poder mutar NEW.stock_applied
--    directamente (sin un UPDATE recursivo extra sobre deals).
-- 4. handle_deal_delete_stock_restore() — generalizado: restaura
--    stock si el pedido borrado tenia stock_applied=true, en vez de
--    mirar solo status='won'.
--
-- Deliberadamente SIN cambios: no hay vencimiento automatico para un
-- pedido confirmado pero nunca pagado — el stock queda reservado
-- hasta que un humano lo cancele (cancel_order / Pipelines) o apruebe
-- el pago. Si en la practica aparecen pedidos fantasma acumulando
-- reservas, se puede agregar un job de expiracion despues.
--
-- Idempotente — seguro de correr varias veces.
-- ============================================================

ALTER TABLE deals ADD COLUMN IF NOT EXISTS stock_applied BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN deals.stock_applied IS
  'true = el stock de este pedido ya esta descontado del inventario ahora mismo (reservado al confirmar o aplicado al ganar). Lo usan los triggers de stock para no descontar dos veces ni dejar de restaurar.';

CREATE OR REPLACE FUNCTION public.reserve_stock_for_deal(p_deal_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  item record;
  v_updated integer;
begin
  for item in
    select di.product_id, di.quantity, p.name as product_name, p.track_stock
    from public.deal_items di
    join public.products p on p.id = di.product_id
    where di.deal_id = p_deal_id
  loop
    if item.track_stock then
      update public.products
      set stock_quantity = stock_quantity - item.quantity
      where id = item.product_id and stock_quantity >= item.quantity;
      get diagnostics v_updated = row_count;
      if v_updated = 0 then
        raise exception 'out_of_stock:%', item.product_name;
      end if;
    end if;
  end loop;

  update public.deals set stock_applied = true where id = p_deal_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_deal_status_stock_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if NEW.status = 'lost' and (OLD.status is distinct from 'lost') and OLD.stock_applied then
    perform public.adjust_stock_for_deal(NEW.id, 1);
    NEW.stock_applied := false;
    return NEW;
  end if;

  if NEW.status = 'won' and (OLD.status is distinct from 'won') and NOT OLD.stock_applied then
    perform public.adjust_stock_for_deal(NEW.id, -1);
    NEW.stock_applied := true;
  elsif OLD.status = 'won' and (NEW.status is distinct from 'won') and (NEW.status is distinct from 'lost') and OLD.stock_applied then
    perform public.adjust_stock_for_deal(NEW.id, 1);
    NEW.stock_applied := false;
  end if;

  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS deals_stock_on_status_change ON deals;
CREATE TRIGGER deals_stock_on_status_change
  BEFORE UPDATE ON deals
  FOR EACH ROW
  EXECUTE FUNCTION handle_deal_status_stock_change();

CREATE OR REPLACE FUNCTION public.handle_deal_delete_stock_restore()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if OLD.stock_applied then
    perform public.adjust_stock_for_deal(OLD.id, 1);
  end if;
  return OLD;
end;
$function$;

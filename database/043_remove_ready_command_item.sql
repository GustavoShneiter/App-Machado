BEGIN;
SET LOCAL lock_timeout='5s';

CREATE OR REPLACE FUNCTION public.remove_command_item(command_item_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=public,pg_temp SET row_security=on AS $$
DECLARE item_row public.command_items%rowtype; command_row public.commands%rowtype;
  redemption_row public.package_redemptions%rowtype; remaining_total bigint;
BEGIN
  PERFORM public.require_office();
  SELECT * INTO STRICT item_row FROM public.command_items WHERE id=command_item_id;
  SELECT * INTO STRICT command_row FROM public.commands WHERE id=item_row.command_id FOR UPDATE;
  IF command_row.tenant_id IS DISTINCT FROM public.current_business_id()
    OR item_row.tenant_id IS DISTINCT FROM command_row.tenant_id THEN
    RAISE EXCEPTION 'Item não encontrado nesta unidade.';
  END IF;
  SELECT * INTO STRICT item_row FROM public.command_items WHERE id=command_item_id AND command_id=command_row.id FOR UPDATE;
  IF command_row.status NOT IN ('open','awaiting_payment') THEN
    RAISE EXCEPTION 'Reabra a comanda antes de remover um item.';
  END IF;
  IF command_row.status='open' AND command_row.appointment_id IS NOT NULL
    AND item_row.type='service' AND EXISTS(
      SELECT 1 FROM public.appointments a WHERE a.id=command_row.appointment_id AND a.service_id=item_row.service_id
    ) THEN
    RAISE EXCEPTION 'Finalize o atendimento antes de remover o serviço agendado.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.payments p WHERE p.command_id=command_row.id AND p.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'Reabra a comanda antes de alterar um pagamento.';
  END IF;
  IF EXISTS(SELECT 1 FROM public.commission_entries e WHERE e.command_item_id=item_row.id AND e.status<>'pending') THEN
    RAISE EXCEPTION 'Existe comissão já repassada para este serviço.';
  END IF;
  IF command_row.status='awaiting_payment' AND NOT EXISTS(
    SELECT 1 FROM public.command_items i WHERE i.command_id=command_row.id AND i.id<>item_row.id
  ) THEN
    RAISE EXCEPTION 'A comanda precisa manter pelo menos um item para receber.';
  END IF;
  SELECT coalesce(sum(i.unit_price_cents::bigint*i.quantity) FILTER(
    WHERE NOT EXISTS(SELECT 1 FROM public.package_redemptions r WHERE r.command_item_id=i.id)
  ),0) INTO remaining_total
  FROM public.command_items i WHERE i.command_id=command_row.id AND i.id<>item_row.id;
  IF command_row.status='awaiting_payment'
    AND remaining_total+command_row.surcharge_cents<command_row.discount_cents THEN
    RAISE EXCEPTION 'Reduza o desconto antes de remover este item.';
  END IF;
  SELECT * INTO redemption_row FROM public.package_redemptions WHERE command_item_id=item_row.id FOR UPDATE;
  IF redemption_row.id IS NOT NULL THEN
    UPDATE public.package_sale_balances SET remaining=least(total,remaining+1)
      WHERE sale_id=redemption_row.sale_id AND service_id=redemption_row.service_id;
    UPDATE public.package_sales SET status='active'
      WHERE id=redemption_row.sale_id AND status='completed';
    DELETE FROM public.package_redemptions WHERE id=redemption_row.id;
  END IF;
  IF item_row.product_id IS NOT NULL THEN
    UPDATE public.products SET quantity=quantity+item_row.quantity WHERE id=item_row.product_id;
    INSERT INTO public.stock_movements(product_id,type,quantity_delta,reference_id,reason,created_by)
      VALUES(item_row.product_id,'return',item_row.quantity,command_row.id,'Removido da comanda',auth.uid());
  END IF;
  DELETE FROM public.commission_entries WHERE command_item_id=item_row.id;
  DELETE FROM public.command_items WHERE id=item_row.id;
  INSERT INTO public.audit_logs(actor_profile_id,operation,entity_type,request_summary,result)
    VALUES(auth.uid(),'remove_command_item','command_item',
      jsonb_build_object('item_id',item_row.id,'command_id',command_row.id),'success');
  RETURN jsonb_build_object('id',item_row.id,'command_id',command_row.id);
END $$;
REVOKE ALL ON FUNCTION public.remove_command_item(uuid) FROM PUBLIC;
ALTER FUNCTION public.remove_command_item(uuid) OWNER TO neondb_owner;
GRANT EXECUTE ON FUNCTION public.remove_command_item(uuid) TO machado_runtime;
COMMIT;

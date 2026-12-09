BEGIN;
SET LOCAL lock_timeout='5s';

-- The Machado haircut plans share their session pool with beard therapy. The
-- balance remains attached to its original service so old sales and refunds
-- keep their history and restoration behaviour.
CREATE TABLE IF NOT EXISTS public.package_eligible_services (
 package_id uuid NOT NULL REFERENCES public.service_packages(id) ON DELETE CASCADE,
 service_id uuid NOT NULL REFERENCES public.services(id),
 tenant_id uuid NOT NULL DEFAULT public.current_business_id() REFERENCES public.business_units(id),
 PRIMARY KEY(package_id,service_id)
);
ALTER TABLE public.package_eligible_services ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='package_eligible_services' AND policyname='unit_scope') THEN
  CREATE POLICY unit_scope ON public.package_eligible_services TO machado_runtime
   USING(tenant_id=(SELECT public.current_business_id()))
   WITH CHECK(tenant_id=(SELECT public.current_business_id()));
 END IF;
END $$;
INSERT INTO public.package_eligible_services(package_id,service_id,tenant_id)
SELECT DISTINCT p.id,s.id,p.tenant_id
FROM public.service_packages p
JOIN public.service_package_items pi ON pi.package_id=p.id
JOIN public.services original ON original.id=pi.service_id AND original.tenant_id=p.tenant_id
JOIN public.services s ON s.tenant_id=p.tenant_id
WHERE lower(p.name) LIKE 'convenio machado%'
  AND lower(original.name) LIKE 'corte de cabelo%'
  AND lower(s.name) LIKE '%barbo%terapia%'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.apply_package_session_to_item(command_item_id uuid,package_sale_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp SET row_security=on AS $$
DECLARE item public.command_items%rowtype; cmd public.commands%rowtype;
 sale public.package_sales%rowtype; balance public.package_sale_balances%rowtype;
 session_cents integer; rate numeric; earned integer; payable bigint;
BEGIN
 SELECT * INTO STRICT item FROM public.command_items WHERE id=command_item_id FOR UPDATE;
 SELECT * INTO STRICT cmd FROM public.commands WHERE id=item.command_id FOR UPDATE;
 IF NOT public.can_access_admin() THEN PERFORM public.require_schedule_access(item.professional_id); END IF;
 IF cmd.status<>'awaiting_payment' OR item.type<>'service' OR item.service_id IS NULL OR item.quantity<>1
  THEN RAISE EXCEPTION 'Finalize o atendimento e reabra a comanda paga antes de usar o plano.'; END IF;
 IF EXISTS(SELECT 1 FROM public.payments WHERE command_id=cmd.id AND reversed_at IS NULL)
  THEN RAISE EXCEPTION 'Reabra a comanda antes de alterar o plano.'; END IF;
 IF EXISTS(SELECT 1 FROM public.package_redemptions WHERE command_item_id=item.id)
  THEN RAISE EXCEPTION 'Este serviço já utilizou uma sessão do plano.'; END IF;
 IF EXISTS(SELECT 1 FROM public.commission_entries WHERE command_item_id=item.id AND status<>'pending')
  THEN RAISE EXCEPTION 'Há comissão já repassada. Revise o repasse antes de alterar o plano.'; END IF;
 SELECT * INTO STRICT sale FROM public.package_sales WHERE id=package_sale_id FOR UPDATE;
 IF sale.customer_id<>cmd.customer_id OR sale.tenant_id<>cmd.tenant_id OR sale.status<>'active'
  THEN RAISE EXCEPTION 'Plano indisponível para este cliente e unidade.'; END IF;
 SELECT b.* INTO balance FROM public.package_sale_balances b
  WHERE b.sale_id=sale.id AND b.remaining>0
    AND (b.service_id=item.service_id OR EXISTS(
      SELECT 1 FROM public.package_eligible_services e
      WHERE e.package_id=sale.package_id AND e.service_id=item.service_id AND e.tenant_id=sale.tenant_id))
  ORDER BY (b.service_id=item.service_id) DESC,b.service_id LIMIT 1 FOR UPDATE;
 IF balance.sale_id IS NULL THEN RAISE EXCEPTION 'Não há sessão disponível para este serviço.'; END IF;
 SELECT round(sale.amount_cents::numeric/nullif(sum(total),0))::integer INTO session_cents
  FROM public.package_sale_balances WHERE sale_id=sale.id;
 IF session_cents IS NULL THEN RAISE EXCEPTION 'Plano sem valor por sessão.'; END IF;
 SELECT coalesce(item.commission_value,public.item_commission_rate('service',item.professional_id,item.service_id)) INTO rate;
 earned:=round(session_cents*rate/100.0);
 SELECT coalesce(sum(i.unit_price_cents::bigint*i.quantity) FILTER(WHERE r.id IS NULL),0)
  -cmd.discount_cents+cmd.surcharge_cents-item.unit_price_cents INTO payable
  FROM public.command_items i LEFT JOIN public.package_redemptions r ON r.command_item_id=i.id
  WHERE i.command_id=cmd.id;
 IF payable<0 THEN RAISE EXCEPTION 'Revise o desconto: ele supera os itens fora do plano.'; END IF;
 UPDATE public.package_sale_balances SET remaining=remaining-1
  WHERE sale_id=balance.sale_id AND service_id=balance.service_id AND remaining>0;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sessão indisponível. Atualize a comanda.'; END IF;
 INSERT INTO public.package_redemptions(sale_id,service_id,command_item_id,redeemed_by)
  VALUES(sale.id,balance.service_id,item.id,auth.uid());
 UPDATE public.command_items SET unit_price_cents=session_cents,commission_kind='percent',
  commission_value=rate,commission_cents=earned WHERE id=item.id;
 IF earned>0 THEN
  INSERT INTO public.commission_entries(command_item_id,professional_id,gross_cents,commission_cents,rule_snapshot,status)
   VALUES(item.id,item.professional_id,session_cents,earned,
    jsonb_build_object('rate_percent',rate,'barbershop_cents',session_cents-earned,
      'package_sale_id',sale.id,'package_session_cents',session_cents),'pending')
   ON CONFLICT(command_item_id) DO UPDATE SET gross_cents=excluded.gross_cents,
    commission_cents=excluded.commission_cents,rule_snapshot=excluded.rule_snapshot
    WHERE public.commission_entries.status='pending';
 ELSE DELETE FROM public.commission_entries WHERE command_item_id=item.id AND status='pending'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.package_sale_balances WHERE sale_id=sale.id AND remaining>0)
  THEN UPDATE public.package_sales SET status='completed' WHERE id=sale.id; END IF;
 INSERT INTO public.audit_logs(actor_profile_id,operation,entity_type,request_summary,result)
  VALUES(auth.uid(),'apply_package_session_to_item','command_item',
   jsonb_build_object('item_id',item.id,'sale_id',sale.id,'session_cents',session_cents),'success');
 RETURN jsonb_build_object('id',item.id,'command_id',cmd.id,'session_cents',session_cents);
END $$;
REVOKE ALL ON FUNCTION public.apply_package_session_to_item(uuid,uuid) FROM PUBLIC;
ALTER FUNCTION public.apply_package_session_to_item(uuid,uuid) OWNER TO neondb_owner;
GRANT EXECUTE ON FUNCTION public.apply_package_session_to_item(uuid,uuid) TO machado_runtime;
COMMIT;

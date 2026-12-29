BEGIN;
SET LOCAL lock_timeout='5s';

-- Both callers hold the drawer and command row locks, in that order. They
-- calculate the payable total themselves, excluding redeemed package items.
CREATE OR REPLACE FUNCTION public.record_command_payments(
  cmd uuid, drawer uuid, total integer, payload jsonb, default_method text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER
SET search_path=public,pg_temp SET row_security=on AS $body$
DECLARE
  parts jsonb;
  part jsonb;
  methods text[] := ARRAY[]::text[];
  paid bigint := 0;
  tender text;
  amount integer;
BEGIN
  IF total IS NULL OR total<=0 THEN RAISE EXCEPTION 'Defina o valor da comanda antes de receber.'; END IF;
  IF EXISTS(SELECT FROM payments WHERE command_id=cmd AND reversed_at IS NULL) THEN
    RAISE EXCEPTION 'Esta comanda já possui pagamento. Atualize os dados.';
  END IF;
  IF (payload ? 'payments' OR payload ? 'expected_total')
     AND payload->'expected_total' IS DISTINCT FROM to_jsonb(total) THEN
    RAISE EXCEPTION 'O total da comanda mudou. Atualize os dados antes de confirmar o pagamento.';
  END IF;
  IF payload ? 'payments' THEN
    parts := payload->'payments';
    IF payload->>'method' IS DISTINCT FROM 'split'
       OR jsonb_typeof(parts) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Confira as formas de pagamento da comanda.';
    END IF;
    IF jsonb_array_length(parts) NOT BETWEEN 2 AND 5 THEN
      RAISE EXCEPTION 'Escolha de duas a cinco formas de pagamento para dividir a comanda.';
    END IF;
  ELSE
    parts := jsonb_build_array(jsonb_build_object('method',coalesce(payload->>'method',default_method),'amount_cents',total));
  END IF;
  FOR part IN SELECT value FROM jsonb_array_elements(parts) LOOP
    tender := part->>'method';
    IF tender IS NULL OR tender NOT IN ('cash','pix','debit','credit','other') OR tender=ANY(methods) THEN
      RAISE EXCEPTION 'Forma de pagamento inválida ou repetida.';
    END IF;
    methods := array_append(methods,tender);
    IF jsonb_typeof(part->'amount_cents') IS DISTINCT FROM 'number'
       OR part->>'amount_cents' !~ '^[1-9][0-9]{0,9}$' THEN
      RAISE EXCEPTION 'Informe um valor positivo em centavos para cada forma de pagamento.';
    END IF;
    paid := paid + (part->>'amount_cents')::bigint;
  END LOOP;
  IF paid<>total THEN RAISE EXCEPTION 'A soma dos pagamentos precisa ser igual ao total da comanda.'; END IF;

  FOR part IN SELECT value FROM jsonb_array_elements(parts) LOOP
    tender := part->>'method';
    amount := (part->>'amount_cents')::integer;
    INSERT INTO payments(command_id,method,amount_cents,recorded_by) VALUES(cmd,tender,amount,auth.uid());
    INSERT INTO cash_movements(session_id,type,amount_cents,payment_method,notes,created_by,command_id)
      VALUES(drawer,'sale',amount,tender,'Recebimento de comanda',auth.uid(),cmd);
  END LOOP;
END $body$;
REVOKE ALL ON FUNCTION public.record_command_payments(uuid,uuid,integer,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_command_payments(uuid,uuid,integer,jsonb,text) TO machado_runtime;

-- Preserve existing office actions and their permissions. A 'split' marker
-- makes old servers reject the request instead of assuming cash or Pix.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.office_action(text,jsonb)'::regprocedure);
  old_guard text := $before$if method not in ('cash','pix','debit','credit','other') then$before$;
  old_insert text := $before$insert into public.payments(command_id,method,amount_cents,recorded_by) values(c.id,method,total,auth.uid());
    insert into public.cash_movements(session_id,type,amount_cents,payment_method,notes,created_by,command_id) values(s.id,'sale',total,method,'Recebimento de comanda',auth.uid(),c.id);$before$;
  new_insert text := $after$perform public.record_command_payments(c.id,s.id,total,payload,'cash');$after$;
BEGIN
  definition := replace(definition,E'\r\n',E'\n');
  old_insert := replace(old_insert,E'\r\n',E'\n');
  IF position(new_insert IN definition)>0 THEN RETURN; END IF;
  IF position(old_guard IN definition)=0 OR position(old_insert IN definition)=0 THEN
    RAISE EXCEPTION 'Fluxo de recebimento inesperado. Migração de pagamentos cancelada.';
  END IF;
  definition := replace(definition,old_guard,
    $after$if not (action='receive' and payload ? 'payments') and method not in ('cash','pix','debit','credit','other') then$after$);
  EXECUTE replace(definition,old_insert,new_insert);
END $migration$;
COMMIT;

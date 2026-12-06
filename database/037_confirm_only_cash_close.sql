-- Closing a cash session records its time, without inventing a physical count.
DO $migration$
DECLARE
  definition text;
  old_branch text := $old$
  elsif action='close_cash' then
    select * into strict s from public.cash_sessions where id=v_id for update;
    if s.closed_at is not null then raise exception 'Caixa já fechado.'; end if;
    amount := (payload->>'amount')::integer;
    if amount is null or amount<0 then raise exception 'Informe o dinheiro contado no caixa.'; end if;
    update public.cash_sessions set closed_at=now(),declared_balance_cents=amount,notes=payload->>'notes' where id=s.id;
  elsif action='move_cash' then$old$;
  new_branch text := $new$
  elsif action='close_cash' then
    select * into strict s from public.cash_sessions where id=v_id for update;
    if s.closed_at is not null then raise exception 'Caixa já fechado.'; end if;
    update public.cash_sessions set closed_at=now(),declared_balance_cents=null where id=s.id;
  elsif action='move_cash' then$new$;
BEGIN
  SELECT pg_get_functiondef('public.office_action(text,jsonb)'::regprocedure) INTO definition;
  IF position(new_branch in definition)>0 THEN RETURN; END IF;
  IF position(old_branch in definition)=0 THEN
    RAISE EXCEPTION 'O fluxo atual de fechamento do caixa mudou; migração cancelada.';
  END IF;
  EXECUTE replace(definition,old_branch,new_branch);
END $migration$;

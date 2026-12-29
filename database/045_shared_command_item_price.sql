BEGIN;
SET LOCAL lock_timeout='5s';
-- The linked appointment is a summary of the additional barber's services.
-- Only the local pricing input changes. Stored appointment totals, negotiated
-- line prices, package overrides and previously closed receipts are preserved.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.sync_appointment_command_base(uuid)'::regprocedure);
  old_lookup text := 'select i.id into item_uuid from public.command_items i where i.command_id=command_uuid and i.service_id=a.service_id limit 1;';
  new_lookup text := $new$select i.id into item_uuid from public.command_items i
    where i.command_id=command_uuid and i.service_id=a.service_id
    order by case when a.is_additional_service then i.id end limit 1;
  if a.is_additional_service and item_uuid is not null then
    select i.unit_price_cents into strict a.expected_price_cents from public.command_items i where i.id=item_uuid;
  end if;$new$;
BEGIN
  definition := replace(definition,E'\r\n',E'\n');
  new_lookup := replace(new_lookup,E'\r\n',E'\n');
  IF position(new_lookup IN definition)>0 THEN RETURN; END IF;
  IF position(old_lookup IN definition)=0 THEN
    RAISE EXCEPTION 'Fluxo de preços da agenda diferente do esperado. Migração cancelada.';
  END IF;
  EXECUTE replace(definition,old_lookup,new_lookup);
END $migration$;
COMMIT;

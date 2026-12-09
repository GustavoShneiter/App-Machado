BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('public.apply_package_session_to_item(uuid,uuid)'::regprocedure);
 definition:=replace(definition,
  'FROM public.package_redemptions WHERE command_item_id=item.id',
  'FROM public.package_redemptions WHERE public.package_redemptions.command_item_id=item.id');
 definition:=replace(definition,
  'FROM public.commission_entries WHERE command_item_id=item.id',
  'FROM public.commission_entries WHERE public.commission_entries.command_item_id=item.id');
 IF definition=pg_get_functiondef('public.apply_package_session_to_item(uuid,uuid)'::regprocedure)
  THEN RAISE EXCEPTION 'Package session function did not match expected definition'; END IF;
 EXECUTE definition;
END $$;
COMMIT;

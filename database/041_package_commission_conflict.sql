BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ DECLARE definition text; BEGIN
 definition:=pg_get_functiondef('public.apply_package_session_to_item(uuid,uuid)'::regprocedure);
 IF position('ON CONFLICT (command_item_id)' IN definition)=0 AND position('ON CONFLICT(command_item_id)' IN definition)=0
  THEN RAISE EXCEPTION 'Package commission conflict target did not match'; END IF;
 definition:=replace(replace(definition,'ON CONFLICT (command_item_id)','ON CONFLICT ON CONSTRAINT commission_entries_command_item_id_key'),
  'ON CONFLICT(command_item_id)','ON CONFLICT ON CONSTRAINT commission_entries_command_item_id_key');
 EXECUTE definition;
END $$;
COMMIT;

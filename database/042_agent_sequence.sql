ALTER TABLE agent_booking_drafts ADD COLUMN IF NOT EXISTS service_sequence uuid[];
ALTER TABLE agent_booking_drafts ADD COLUMN IF NOT EXISTS booked_ids uuid[];
ALTER TABLE agent_booking_drafts ADD COLUMN IF NOT EXISTS service_minutes int[];
-- Every segment must independently appear in the tenant's public agenda.
CREATE OR REPLACE FUNCTION public.agent_sequence_available(ids uuid[], d date, t time, pro uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE sid uuid; mins integer; cursor_at timestamp := d + t;
BEGIN
 IF cardinality(ids) NOT BETWEEN 1 AND 4 OR pro IS NULL THEN RETURN false; END IF;
 FOREACH sid IN ARRAY ids LOOP
  SELECT duration_minutes INTO mins FROM services WHERE id=sid AND active;
  IF mins IS NULL OR mins<=0 OR cursor_at::date<>d OR NOT EXISTS(
   SELECT 1 FROM public_available_slots(sid,d,pro) WHERE professional_id=pro AND slot_time=cursor_at::time
  ) THEN RETURN false; END IF;
  cursor_at:=cursor_at+make_interval(mins=>mins);
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.agent_sequence_available(uuid[],date,time,uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.agent_sequence_available(uuid[],date,time,uuid) TO machado_runtime;

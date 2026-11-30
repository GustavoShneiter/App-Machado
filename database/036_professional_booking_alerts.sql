-- Alerts are queued only for bookings created or changed after this migration.
SET LOCAL lock_timeout='5s';

ALTER TABLE public.professionals ADD COLUMN whatsapp_booking_alerts boolean NOT NULL DEFAULT false;
ALTER TABLE public.agent_outbox ADD COLUMN recipient_professional_id uuid;
ALTER TABLE public.agent_outbox ADD COLUMN recipient_phone text;
ALTER TABLE public.agent_outbox ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.agent_outbox DROP CONSTRAINT agent_outbox_kind_check;
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_kind_check
 CHECK (kind IN ('confirmation','reminder','birthday','reactivation','broadcast','professional_booking'));
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_recipient_check
 CHECK ((kind='professional_booking' AND customer_id IS NULL AND recipient_professional_id IS NOT NULL AND recipient_phone IS NOT NULL)
     OR (kind<>'professional_booking' AND customer_id IS NOT NULL AND recipient_professional_id IS NULL AND recipient_phone IS NULL));
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_professional_fkey
 FOREIGN KEY (tenant_id,recipient_professional_id) REFERENCES public.professionals(tenant_id,id) ON DELETE CASCADE;

CREATE FUNCTION public.agent_queue_professional_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE enabled boolean; phone_digits text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.appointment_notification_revision=OLD.appointment_notification_revision THEN RETURN NEW; END IF;
 IF NEW.status IN ('cancelled','no_show','completed') OR NEW.starts_at<=now() THEN RETURN NEW; END IF;
 SELECT coalesce((config->>'professional_notifications_enabled')::boolean,false) INTO enabled
 FROM public.agent_settings WHERE tenant_id=NEW.tenant_id;
 IF NOT coalesce(enabled,false) THEN RETURN NEW; END IF;
 SELECT regexp_replace(coalesce(phone,''),'[^0-9]','','g') INTO phone_digits
 FROM public.professionals WHERE tenant_id=NEW.tenant_id AND id=NEW.professional_id AND active AND whatsapp_booking_alerts;
 IF phone_digits LIKE '55%' AND length(phone_digits) IN (12,13) THEN phone_digits:=substr(phone_digits,3); END IF;
 IF length(coalesce(phone_digits,'')) NOT IN (10,11) OR phone_digits !~ '^[1-9][0-9]+$' THEN RETURN NEW; END IF;
 INSERT INTO public.agent_outbox(tenant_id,kind,event_key,appointment_id,appointment_revision,
   recipient_professional_id,recipient_phone,due_at,available_at,expires_at)
 VALUES(NEW.tenant_id,'professional_booking',
   'professional_booking:'||NEW.id||':'||NEW.appointment_notification_revision,
   NEW.id,NEW.appointment_notification_revision,NEW.professional_id,phone_digits,
   now(),now(),now()+interval '24 hours')
 ON CONFLICT(tenant_id,event_key) DO NOTHING;
 RETURN NEW;
END $$;

CREATE TRIGGER agent_professional_booking AFTER INSERT OR UPDATE ON public.appointments
 FOR EACH ROW EXECUTE FUNCTION public.agent_queue_professional_booking();
REVOKE ALL ON FUNCTION public.agent_queue_professional_booking() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agent_queue_professional_booking() TO machado_runtime;

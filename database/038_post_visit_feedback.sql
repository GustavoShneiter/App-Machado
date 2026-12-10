-- Post-visit messages are generated only after activation from closed service commands.
SET LOCAL lock_timeout='5s';
ALTER TABLE public.agent_outbox ADD COLUMN source_command_id uuid;
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_source_command_fkey
 FOREIGN KEY (tenant_id,source_command_id) REFERENCES public.commands(tenant_id,id) ON DELETE CASCADE;
ALTER TABLE public.agent_outbox DROP CONSTRAINT agent_outbox_kind_check;
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_kind_check
 CHECK (kind IN ('confirmation','reminder','birthday','reactivation','broadcast','professional_booking','post_visit'));
ALTER TABLE public.agent_outbox ADD CONSTRAINT agent_outbox_post_visit_source_check
 CHECK ((kind='post_visit' AND source_command_id IS NOT NULL) OR (kind<>'post_visit' AND source_command_id IS NULL));
CREATE INDEX commands_post_visit_customer ON public.commands(tenant_id,customer_id,closed_at) WHERE status='closed';

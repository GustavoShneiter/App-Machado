BEGIN;
SET LOCAL lock_timeout='5s';

-- A command may have its original receipt, an explicit reversal, and a new
-- receipt after editing. The command row lock and active-payment check prevent
-- duplicate concurrent receipts; the old unique index blocked this history.
DROP INDEX IF EXISTS public.cash_sale_command_unique;
CREATE INDEX IF NOT EXISTS cash_movements_command_history
 ON public.cash_movements(tenant_id,command_id,created_at)
 WHERE command_id IS NOT NULL;

COMMIT;

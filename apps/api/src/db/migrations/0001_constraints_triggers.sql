-- Double-booking prevention (SQLSTATE 23P01 -> 409 SLOT_ALREADY_BOOKED)
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "provider_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  ) WHERE ("status" IN ('held', 'payment_pending_review', 'confirmed', 'in_progress'));
--> statement-breakpoint

-- Deferred double-entry balance check
CREATE OR REPLACE FUNCTION ledger_check_transaction_balance() RETURNS trigger AS $$
DECLARE
  entry_count BIGINT;
  debit_total NUMERIC;
  credit_total NUMERIC;
BEGIN
  SELECT COUNT(*),
         COALESCE(SUM(amount_minor) FILTER (WHERE direction = 'debit'), 0),
         COALESCE(SUM(amount_minor) FILTER (WHERE direction = 'credit'), 0)
    INTO entry_count, debit_total, credit_total
    FROM ledger_entries
   WHERE transaction_id = NEW.transaction_id;

  IF entry_count < 2 THEN
    RAISE EXCEPTION 'Ledger transaction % must have at least 2 entries (found %)', NEW.transaction_id, entry_count
      USING ERRCODE = '23514';
  END IF;
  IF debit_total <> credit_total THEN
    RAISE EXCEPTION 'Ledger transaction % is unbalanced (debits %, credits %)', NEW.transaction_id, debit_total, credit_total
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ledger_entries_balance_check
  AFTER INSERT ON "ledger_entries"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_check_transaction_balance();
--> statement-breakpoint

-- Append-only immutability
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON "ledger_transactions"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

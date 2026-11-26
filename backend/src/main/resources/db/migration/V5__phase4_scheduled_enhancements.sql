-- Phase 4: Composite index for scheduled message sender, status, and scheduled_for ordering
CREATE INDEX IF NOT EXISTS idx_scheduled_sender_status_time ON scheduled_messages(sender_id, status, scheduled_for);

ALTER TABLE outbox_events ADD COLUMN failed_at TIMESTAMPTZ;

DROP INDEX IF EXISTS idx_outbox_pending;
CREATE INDEX idx_outbox_pending ON outbox_events(published_at, failed_at, available_at, created_at);

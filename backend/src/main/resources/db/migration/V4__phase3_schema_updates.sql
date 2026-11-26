-- Backfill exhausted pre-V3 outbox events with terminal failure
UPDATE outbox_events 
SET failed_at = now() 
WHERE published_at IS NULL 
  AND failed_at IS NULL 
  AND attempts >= 8;

-- Add canonical pair columns and primary flag to conversations
ALTER TABLE conversations ADD COLUMN user1_id UUID REFERENCES users(id);
ALTER TABLE conversations ADD COLUMN user2_id UUID REFERENCES users(id);
ALTER TABLE conversations ADD COLUMN is_primary BOOLEAN NOT NULL DEFAULT true;

-- Backfill user1_id and user2_id from conversation_members for existing 2-member conversations
UPDATE conversations c
SET user1_id = sub.u1,
    user2_id = sub.u2
FROM (
    SELECT conversation_id,
           LEAST(MIN(user_id::text)::uuid, MAX(user_id::text)::uuid) as u1,
           GREATEST(MIN(user_id::text)::uuid, MAX(user_id::text)::uuid) as u2
    FROM conversation_members
    GROUP BY conversation_id
    HAVING COUNT(user_id) = 2
) sub
WHERE c.id = sub.conversation_id;

-- If historical duplicate conversations exist, keep the oldest created as primary
WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY user1_id, user2_id ORDER BY created_at ASC, id ASC) as rn
    FROM conversations
    WHERE user1_id IS NOT NULL AND user2_id IS NOT NULL
)
UPDATE conversations
SET is_primary = false
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

-- Concurrency-safe partial unique index preventing duplicate active 1-to-1 conversations
CREATE UNIQUE INDEX uq_conversations_primary_pair 
ON conversations (user1_id, user2_id) 
WHERE is_primary = true AND user1_id IS NOT NULL AND user2_id IS NOT NULL;

CREATE INDEX idx_conversations_pair ON conversations(user1_id, user2_id);

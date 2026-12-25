-- Keep video failures out of the periodic queue until their next attempt.
ALTER TABLE media_assets
  ADD COLUMN history_preview_failures TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN history_preview_retry_at DATETIME NULL;

-- Existing failures have already had at least one attempt. Give them the same
-- first backoff instead of decoding the entire backlog at application startup.
UPDATE media_assets
SET history_preview_failures = 1,
    history_preview_retry_at = TIMESTAMPADD(MINUTE, 5, CURRENT_TIMESTAMP),
    updated_at = updated_at
WHERE media_type = 'video' AND history_preview_state = 'failed'
  AND history_preview_media_id IS NULL AND status <> 'deleted';

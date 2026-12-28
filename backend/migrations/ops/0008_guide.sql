ALTER TABLE knowledge_documents ADD COLUMN publisher TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_documents ADD COLUMN keywords TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_documents ADD COLUMN approval_reference TEXT;
ALTER TABLE knowledge_documents ADD COLUMN original_id TEXT REFERENCES knowledge_documents(id) ON DELETE RESTRICT;
ALTER TABLE knowledge_documents ADD COLUMN original_version INTEGER CHECK (original_version > 0);
CREATE UNIQUE INDEX idx_guide_translation_once ON knowledge_documents(original_id, locale) WHERE original_id IS NOT NULL;

ALTER TABLE post_translations ADD COLUMN meta_title TEXT NOT NULL DEFAULT '' CHECK (length(meta_title) <= 200);
ALTER TABLE post_translations ADD COLUMN meta_description TEXT NOT NULL DEFAULT '' CHECK (length(meta_description) <= 320);
ALTER TABLE post_revisions ADD COLUMN meta_title TEXT NOT NULL DEFAULT '' CHECK (length(meta_title) <= 200);
ALTER TABLE post_revisions ADD COLUMN meta_description TEXT NOT NULL DEFAULT '' CHECK (length(meta_description) <= 320);

-- These counters contain no question, answer, raw IP, member ID, or transcript.
CREATE TABLE guide_inference_usage (
  id TEXT PRIMARY KEY NOT NULL,
  day_start INTEGER NOT NULL,
  visitor_key TEXT NOT NULL CHECK (length(visitor_key) = 64),
  started_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL,
  reserved_neurons INTEGER NOT NULL CHECK (reserved_neurons > 0),
  measured_neurons INTEGER CHECK (measured_neurons >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'complete', 'failed'))
) STRICT;
CREATE INDEX idx_guide_usage_day ON guide_inference_usage(day_start, visitor_key, started_at);
CREATE INDEX idx_guide_usage_lease ON guide_inference_usage(lease_until) WHERE status = 'pending';

-- Additive upgrade: keep existing posts, revisions, reports and intake data.
ALTER TABLE reports ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);
ALTER TABLE reports ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
UPDATE reports SET updated_at = created_at WHERE updated_at = 0;
ALTER TABLE moderation_actions ADD COLUMN request_hash TEXT;
ALTER TABLE moderation_actions ADD COLUMN result_version INTEGER NOT NULL DEFAULT 1;
CREATE INDEX idx_publication_target ON publication_jobs(target_type, target_id, target_version DESC);
CREATE INDEX idx_posts_review ON posts(status, updated_at DESC, id);

-- Queue existing originals for reconciliation; never assume old copies are current.
INSERT OR IGNORE INTO publication_jobs
  (id, target_type, target_id, target_version, operation)
SELECT lower(hex(randomblob(16))), 'post', id, version,
  CASE WHEN status = 'published' THEN 'sync' ELSE 'remove' END FROM posts;
INSERT OR IGNORE INTO publication_jobs
  (id, target_type, target_id, target_version, operation)
SELECT lower(hex(randomblob(16))), 'comment', id, version,
  CASE WHEN status = 'published' THEN 'sync' ELSE 'remove' END FROM comments;

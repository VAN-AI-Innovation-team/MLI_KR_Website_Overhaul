ALTER TABLE posts ADD COLUMN scheduled_at INTEGER;
ALTER TABLE posts ADD COLUMN scheduled_by TEXT REFERENCES admin_memberships(user_id) ON DELETE RESTRICT;
CREATE INDEX idx_posts_due ON posts(scheduled_at, id) WHERE scheduled_at IS NOT NULL;

-- Retain a version even after removing a public row. An older in-flight sync
-- must not resurrect removed content. This table contains no private originals.
CREATE TABLE publication_versions (
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  operation TEXT NOT NULL CHECK (operation IN ('sync', 'remove')),
  PRIMARY KEY (target_type, target_id)
) STRICT;
INSERT INTO publication_versions (target_type, target_id, version, operation)
SELECT 'post', id, source_version, 'sync' FROM published_posts;
INSERT INTO publication_versions (target_type, target_id, version, operation)
SELECT 'comment', id, source_version, 'sync' FROM published_comments;

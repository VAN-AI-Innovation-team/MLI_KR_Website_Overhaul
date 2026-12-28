ALTER TABLE knowledge_chunks ADD COLUMN keywords TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_chunks ADD COLUMN search_title TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_chunks ADD COLUMN search_keywords TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_chunks ADD COLUMN search_body TEXT NOT NULL DEFAULT '';
ALTER TABLE route_registry ADD COLUMN aliases TEXT NOT NULL DEFAULT '';
ALTER TABLE route_registry ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0);
ALTER TABLE published_post_translations ADD COLUMN meta_title TEXT NOT NULL DEFAULT '' CHECK (length(meta_title) <= 200);
ALTER TABLE published_post_translations ADD COLUMN meta_description TEXT NOT NULL DEFAULT '' CHECK (length(meta_description) <= 320);

-- A version remains after a card is withdrawn, so delayed work cannot re-index it.
CREATE TABLE knowledge_projection_versions (
  document_id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  is_active INTEGER NOT NULL CHECK (is_active IN (0, 1))
) STRICT;
INSERT INTO knowledge_projection_versions (document_id, version, is_active)
SELECT id, version, is_active FROM sources;

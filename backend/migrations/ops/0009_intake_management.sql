-- Preserve existing receipts and their audit history. The new flags start unset.
ALTER TABLE consultations ADD COLUMN is_important INTEGER NOT NULL DEFAULT 0 CHECK (is_important IN (0, 1));
ALTER TABLE consultations ADD COLUMN contacted_at INTEGER;
ALTER TABLE inquiries ADD COLUMN is_important INTEGER NOT NULL DEFAULT 0 CHECK (is_important IN (0, 1));
ALTER TABLE inquiries ADD COLUMN contacted_at INTEGER;

-- Track changed operational fields, never the text of a note or the applicant's identity.
ALTER TABLE audit_events ADD COLUMN intake_changes TEXT CHECK (intake_changes IS NULL OR json_valid(intake_changes));
CREATE INDEX idx_consultations_inbox ON consultations(created_at DESC, id DESC);
CREATE INDEX idx_inquiries_inbox ON inquiries(created_at DESC, id DESC);
CREATE INDEX idx_intake_history ON audit_events(target_type, target_id, created_at DESC)
  WHERE action IN ('intake.submitted', 'intake.demo_seeded', 'intake.updated');

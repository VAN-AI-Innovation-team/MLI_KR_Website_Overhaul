-- A single manually verified owner may handle intake. This migration never
-- creates an account or assigns a role. Conflicting assignments fail closed.
CREATE UNIQUE INDEX one_active_consultant ON admin_memberships(is_active)
  WHERE is_active = 1;

-- Recheck at commit time in case the owner was suspended after form load.
CREATE TRIGGER consultations_require_owner BEFORE INSERT ON consultations
WHEN (SELECT environment FROM mli_deployment WHERE id = 1) = 'production'
  AND NOT EXISTS (SELECT 1 FROM admin_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.is_active = 1 AND m.role = 'consultant' AND u.status = 'active')
BEGIN
  SELECT RAISE(ABORT, 'INTAKE_UNAVAILABLE');
END;
CREATE TRIGGER inquiries_require_owner BEFORE INSERT ON inquiries
WHEN (SELECT environment FROM mli_deployment WHERE id = 1) = 'production'
  AND NOT EXISTS (SELECT 1 FROM admin_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.is_active = 1 AND m.role = 'consultant' AND u.status = 'active')
BEGIN
  SELECT RAISE(ABORT, 'INTAKE_UNAVAILABLE');
END;

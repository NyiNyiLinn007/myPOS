INSERT INTO permissions (name, description)
VALUES
  ('auth:users:read', 'Read user profiles within the tenant'),
  ('auth:users:write', 'Create and manage users within the tenant'),
  ('auth:roles:assign', 'Assign roles within the tenant'),
  ('auth:tokens:issue', 'Issue service tokens'),
  ('auth:audit:read', 'Read authentication audit history')
ON CONFLICT (name) DO NOTHING;

WITH seeded_roles AS (
  INSERT INTO roles (tenant_id, name, description, is_system)
  VALUES
    (NULL, 'tenant_admin', 'Full tenant administration privileges', TRUE),
    (NULL, 'store_manager', 'Store manager privileges', TRUE),
    (NULL, 'cashier', 'Cashier and register operator privileges', TRUE),
    (NULL, 'auditor', 'Audit and compliance read access', TRUE),
    (NULL, 'service', 'Machine-to-machine service role', TRUE)
  ON CONFLICT DO NOTHING
  RETURNING id, name
)
INSERT INTO role_permissions (role_id, permission_id)
SELECT role_id, permission_id
FROM (
  SELECT roles.id AS role_id, permissions.id AS permission_id
  FROM roles
  JOIN permissions ON (
    (roles.name = 'tenant_admin')
    OR (roles.name = 'store_manager' AND permissions.name IN ('auth:users:read', 'auth:users:write'))
    OR (roles.name = 'cashier' AND permissions.name IN ('auth:users:read'))
    OR (roles.name = 'auditor' AND permissions.name IN ('auth:audit:read', 'auth:users:read'))
    OR (roles.name = 'service' AND permissions.name IN ('auth:tokens:issue'))
  )
  WHERE roles.tenant_id IS NULL
) mapping
ON CONFLICT DO NOTHING;

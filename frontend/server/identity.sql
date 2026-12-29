-- Better Auth tables. The login identifier never represents a contact address.
CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  nickname TEXT NOT NULL,
  image TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'ko',
  privacy_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended'))
) STRICT;

CREATE TABLE account (
  id TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id),
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL CHECK(providerId = 'credential'),
  password TEXT NOT NULL,
  accessToken TEXT, refreshToken TEXT, idToken TEXT,
  accessTokenExpiresAt INTEGER, refreshTokenExpiresAt INTEGER, scope TEXT,
  createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
  UNIQUE(providerId, accountId)
) STRICT;
CREATE INDEX account_user ON account(userId);

CREATE TABLE session (
  id TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id),
  token TEXT UNIQUE NOT NULL,
  expiresAt INTEGER NOT NULL,
  ipAddress TEXT, userAgent TEXT,
  createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
) STRICT;
CREATE INDEX session_user ON session(userId);
CREATE INDEX session_expiry ON session(expiresAt);

CREATE TABLE verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL, value TEXT NOT NULL,
  expiresAt INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
) STRICT;
CREATE INDEX verification_identifier ON verification(identifier);

-- No role is granted by registration. Only the database owner provisions staff.
CREATE TABLE admin_memberships (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role = 'consultant'),
  is_active INTEGER NOT NULL CHECK(is_active IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

CREATE TABLE auth_rate_limits (
  key_hash TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts > 0),
  reset_at INTEGER NOT NULL
) STRICT;
CREATE INDEX auth_rate_expiry ON auth_rate_limits(reset_at);

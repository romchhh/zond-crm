CREATE TABLE auth_codes(email TEXT PRIMARY KEY, subject TEXT, challenge TEXT NOT NULL, digest TEXT NOT NULL, sent INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
CREATE TABLE auth_sessions(token TEXT PRIMARY KEY, email TEXT NOT NULL, subject TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE auth_limits(bucket TEXT PRIMARY KEY, until_at INTEGER NOT NULL, hits INTEGER NOT NULL);
CREATE INDEX auth_sessions_expires ON auth_sessions(expires);

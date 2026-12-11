-- Cloudflare D1 Schema for Cầu Lông Pro
CREATE TABLE IF NOT EXISTS club_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  pin_hash TEXT,
  admin_username TEXT,
  admin_password_hash TEXT,
  session_secret TEXT,
  active_session_id TEXT,
  preferences_json TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  court_count INTEGER NOT NULL,
  match_format TEXT NOT NULL,
  matchmaking_mode TEXT NOT NULL,
  players_json TEXT NOT NULL,
  matches_json TEXT NOT NULL,
  billing_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ended_at INTEGER,
  is_archived INTEGER NOT NULL DEFAULT 0
);

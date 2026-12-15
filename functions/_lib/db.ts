import { BadmintonSession } from '../../src/types';
import { D1Database } from './types';

export interface SessionRow {
  id: string;
  title: string;
  date: string;
  court_count: number;
  match_format: string;
  matchmaking_mode: string;
  players_json: string;
  matches_json: string;
  planned_matches_json: string | null;
  billing_json: string;
  created_at: number;
  updated_at: number;
  ended_at: number | null;
  is_archived: number;
}

export interface ClubSettingsRow {
  id: number;
  pin_hash: string | null;
  admin_username: string | null;
  admin_password_hash: string | null;
  session_secret: string | null;
  active_session_id: string | null;
  preferences_json: string | null;
  updated_at: number;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function ensureSchema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS club_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        pin_hash TEXT,
        admin_username TEXT,
        admin_password_hash TEXT,
        session_secret TEXT,
        active_session_id TEXT,
        preferences_json TEXT,
        updated_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        court_count INTEGER NOT NULL,
        match_format TEXT NOT NULL,
        matchmaking_mode TEXT NOT NULL,
        players_json TEXT NOT NULL,
        matches_json TEXT NOT NULL,
        planned_matches_json TEXT NOT NULL DEFAULT '[]',
        billing_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        ended_at INTEGER,
        is_archived INTEGER NOT NULL DEFAULT 0
      )
    `),
  ]);

  const sessionInfo = await db
    .prepare('PRAGMA table_info(sessions)')
    .all<{ name: string }>();
  const sessionCols = new Set(sessionInfo.results.map((c) => c.name));
  if (!sessionCols.has('planned_matches_json')) {
    await db
      .prepare(
        "ALTER TABLE sessions ADD COLUMN planned_matches_json TEXT NOT NULL DEFAULT '[]'",
      )
      .run();
  }

  // Nâng cấp an toàn nếu bảng club_settings đã tồn tại từ schema cũ
  const info = await db
    .prepare('PRAGMA table_info(club_settings)')
    .all<{ name: string }>();
  const existingCols = new Set(info.results.map((c) => c.name));
  const missingCols = ['admin_username', 'admin_password_hash', 'session_secret'].filter(
    (col) => !existingCols.has(col),
  );
  for (const col of missingCols) {
    await db.prepare(`ALTER TABLE club_settings ADD COLUMN ${col} TEXT`).run();
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(new Uint8Array(digest));
}

export async function hashSecret(secret: string): Promise<string> {
  const salt = randomHex(16);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations: 50_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `pbkdf2:${salt}:${toHex(new Uint8Array(bits))}`;
}

export async function verifySecret(
  secret: string,
  storedHash: string,
): Promise<boolean> {
  if (storedHash.startsWith('pbkdf2:')) {
    const [, salt, expected] = storedHash.split(':');
    if (!salt || !expected) return false;
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode(salt),
        iterations: 50_000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    );
    return toHex(new Uint8Array(bits)) === expected;
  }

  const [salt, expected] = storedHash.split(':');
  if (!salt || !expected) return false;
  return (await sha256Hex(`${salt}:${secret}`)) === expected;
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(payload),
  );
  return toHex(new Uint8Array(sig));
}

export async function createSessionToken(
  username: string,
  secret: string,
): Promise<string> {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = btoa(JSON.stringify({ u: username, exp }));
  const sig = await hmacSign(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<{ valid: boolean; username?: string }> {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };
  const expectedSig = await hmacSign(payload, secret);
  if (sig !== expectedSig) return { valid: false };
  try {
    const decoded = JSON.parse(atob(payload)) as { u?: string; exp?: number };
    if (!decoded.exp || decoded.exp < Date.now()) {
      return { valid: false };
    }
    return { valid: true, username: decoded.u };
  } catch {
    return { valid: false };
  }
}

export function generateSessionSecret(): string {
  return randomHex(32);
}

export async function getClubSettings(
  db: D1Database,
): Promise<ClubSettingsRow | null> {
  return db
    .prepare(
      `SELECT id, pin_hash, admin_username, admin_password_hash, session_secret,
              active_session_id, preferences_json, updated_at
       FROM club_settings WHERE id = 1`,
    )
    .first<ClubSettingsRow>();
}

export async function checkRequestAuth(
  request: Request,
  db: D1Database,
): Promise<{
  accountConfigured: boolean;
  authenticated: boolean;
  username: string | null;
}> {
  const settings = await getClubSettings(db);
  const hasAccount = Boolean(
    settings?.admin_username && settings?.admin_password_hash,
  );

  if (!hasAccount) {
    return {
      accountConfigured: false,
      authenticated: true,
      username: null,
    };
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!token || !settings?.session_secret) {
    return {
      accountConfigured: true,
      authenticated: false,
      username: null,
    };
  }

  const verified = await verifySessionToken(token, settings.session_secret);
  return {
    accountConfigured: true,
    authenticated: verified.valid && verified.username === settings.admin_username,
    username: verified.valid ? verified.username ?? null : null,
  };
}

export async function requireManagerAuth(
  request: Request,
  db: D1Database,
): Promise<{ authorized: true } | { authorized: false; response: Response }> {
  const auth = await checkRequestAuth(request, db);
  if (auth.authenticated) {
    return { authorized: true };
  }
  return {
    authorized: false,
    response: jsonResponse(
      {
        error: 'Cần đăng nhập tài khoản quản lý để thực hiện thao tác này',
        code: 'AUTH_REQUIRED',
      },
      401,
    ),
  };
}

export function rowToSession(row: SessionRow): BadmintonSession {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    courtCount: row.court_count,
    matchFormat: row.match_format as 'doubles' | 'singles',
    matchmakingMode: row.matchmaking_mode as
      | 'fair_mix'
      | 'balanced_teams'
      | 'skill_tier',
    players: JSON.parse(row.players_json),
    matches: JSON.parse(row.matches_json),
    plannedMatches: JSON.parse(row.planned_matches_json ?? '[]'),
    billing: JSON.parse(row.billing_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    endedAt: row.ended_at ?? undefined,
    isArchived: row.is_archived === 1,
  };
}

import { PagesFunction } from '../_lib/types';
import {
  ensureSchema,
  getClubSettings,
  jsonResponse,
  requireManagerAuth,
} from '../_lib/db';

interface UpsertPayload {
  sessions: Array<{
    id: string;
    title: string;
    date: string;
    courtCount: number;
    matchFormat: string;
    matchmakingMode: string;
    players: unknown[];
    matches: unknown[];
    plannedMatches?: unknown[];
    billing: Record<string, unknown>;
    createdAt: number;
    updatedAt: number;
    endedAt?: number;
    isArchived?: boolean;
  }>;
  activeSessionId?: string;
  preferences?: Record<string, unknown>;
  replaceAll?: boolean;
}

export const onRequestPut: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);

  const auth = await requireManagerAuth(request, env.DB);
  if (!auth.authorized) return auth.response;

  const body = (await request.json()) as UpsertPayload;
  if (!body || !Array.isArray(body.sessions)) {
    return jsonResponse({ error: 'Dữ liệu sessions không hợp lệ' }, 400);
  }

  const statements = [];

  if (body.replaceAll) {
    statements.push(env.DB.prepare('DELETE FROM sessions'));
  }

  for (const s of body.sessions) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO sessions (
          id, title, date, court_count, match_format, matchmaking_mode,
          players_json, matches_json, planned_matches_json, billing_json,
          created_at, updated_at, ended_at, is_archived
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          date = excluded.date,
          court_count = excluded.court_count,
          match_format = excluded.match_format,
          matchmaking_mode = excluded.matchmaking_mode,
          players_json = excluded.players_json,
          matches_json = excluded.matches_json,
          planned_matches_json = excluded.planned_matches_json,
          billing_json = excluded.billing_json,
          updated_at = excluded.updated_at,
          ended_at = excluded.ended_at,
          is_archived = excluded.is_archived`,
      ).bind(
        s.id,
        s.title,
        s.date,
        s.courtCount,
        s.matchFormat,
        s.matchmakingMode,
        JSON.stringify(s.players ?? []),
        JSON.stringify(s.matches ?? []),
        JSON.stringify(s.plannedMatches ?? []),
        JSON.stringify(s.billing ?? {}),
        s.createdAt,
        s.updatedAt,
        s.endedAt ?? null,
        s.isArchived ? 1 : 0,
      ),
    );
  }

  const existingSettings = await getClubSettings(env.DB);
  const nextActiveId =
    body.activeSessionId ??
    existingSettings?.active_session_id ??
    body.sessions[0]?.id ??
    null;
  const nextPrefs = body.preferences
    ? JSON.stringify(body.preferences)
    : existingSettings?.preferences_json ?? null;

  statements.push(
    env.DB.prepare(
      `INSERT INTO club_settings (
        id, pin_hash, admin_username, admin_password_hash, session_secret,
        active_session_id, preferences_json, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        active_session_id = excluded.active_session_id,
        preferences_json = excluded.preferences_json,
        updated_at = excluded.updated_at`,
    ).bind(
      existingSettings?.pin_hash ?? null,
      existingSettings?.admin_username ?? null,
      existingSettings?.admin_password_hash ?? null,
      existingSettings?.session_secret ?? null,
      nextActiveId,
      nextPrefs,
      Date.now(),
    ),
  );

  await env.DB.batch(statements);

  return jsonResponse({ ok: true, savedCount: body.sessions.length });
};

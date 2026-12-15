import { PagesFunction } from '../_lib/types';
import {
  ensureSchema,
  getAccountById,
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

  const sessionIds = new Set<string>();
  for (const session of body.sessions) {
    if (!session || typeof session.id !== 'string' || !session.id.trim()) {
      return jsonResponse({ error: 'Buổi đánh thiếu ID hợp lệ' }, 400);
    }
    if (sessionIds.has(session.id)) {
      return jsonResponse({ error: 'Danh sách có ID buổi đánh bị trùng' }, 400);
    }
    sessionIds.add(session.id);
    const existing = await env.DB.prepare(
      'SELECT tenant_id, is_archived FROM sessions WHERE id = ?',
    )
      .bind(session.id)
      .first<{ tenant_id: string; is_archived: number }>();
    if (existing && existing.tenant_id !== auth.accountId) {
      return jsonResponse({ error: 'ID buổi đánh đã thuộc tài khoản khác' }, 409);
    }
    if (existing?.is_archived === 1) {
      return jsonResponse(
        { error: 'Buổi đã kết thúc và không thể chỉnh sửa' },
        409,
      );
    }
  }

  const statements = [];

  if (body.replaceAll) {
    statements.push(
      env.DB.prepare(
        'DELETE FROM sessions WHERE tenant_id = ? AND is_archived = 0',
      ).bind(auth.accountId),
    );
  }

  for (const s of body.sessions) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO sessions (
          id, tenant_id, title, date, court_count, match_format, matchmaking_mode,
          players_json, matches_json, planned_matches_json, billing_json,
          created_at, updated_at, ended_at, is_archived
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          is_archived = excluded.is_archived
        WHERE sessions.tenant_id = excluded.tenant_id
          AND sessions.is_archived = 0`,
      ).bind(
        s.id,
        auth.accountId,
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

  const account = await getAccountById(env.DB, auth.accountId);
  const nextActiveId =
    (body.replaceAll
      ? body.activeSessionId ?? body.sessions[0]?.id
      : body.activeSessionId ?? account?.active_session_id ?? body.sessions[0]?.id) ??
    null;
  const nextPrefs = body.preferences
    ? JSON.stringify(body.preferences)
    : account?.preferences_json ?? null;

  const activeSessionInPayload = body.sessions.find(
    (session) => session.id === nextActiveId,
  );
  const activeSessionInDatabase =
    nextActiveId && !activeSessionInPayload && !body.replaceAll
      ? await env.DB.prepare(
          'SELECT id, is_archived FROM sessions WHERE id = ? AND tenant_id = ?',
        )
          .bind(nextActiveId, auth.accountId)
          .first<{ id: string; is_archived: number }>()
      : null;
  const nextActiveIsOwned =
    !nextActiveId || Boolean(activeSessionInPayload || activeSessionInDatabase);
  const nextActiveIsOpen = activeSessionInPayload
    ? !activeSessionInPayload.isArchived
    : !activeSessionInDatabase?.is_archived;
  if (!nextActiveIsOwned || !nextActiveIsOpen) {
    return jsonResponse(
      { error: 'Buổi đang chọn không thuộc tài khoản này hoặc đã kết thúc' },
      400,
    );
  }

  statements.push(
    env.DB.prepare(
      `UPDATE accounts
       SET active_session_id = ?, preferences_json = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(nextActiveId, nextPrefs, Date.now(), auth.accountId),
  );

  await env.DB.batch(statements);

  return jsonResponse({ ok: true, savedCount: body.sessions.length });
};

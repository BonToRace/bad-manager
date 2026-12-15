import { buildPublicSessionView } from '../../src/utils/publicView';
import { PagesFunction } from '../_lib/types';
import {
  checkRequestAuth,
  ensureSchema,
  getAccountById,
  getAccountByUsername,
  jsonResponse,
  rowToSession,
  SessionRow,
} from '../_lib/db';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);

  const auth = await checkRequestAuth(request, env.DB);
  const admin = await env.DB.prepare(
    "SELECT id, username FROM accounts WHERE role = 'admin' AND is_active = 1 LIMIT 1",
  ).first<{ id: string; username: string }>();

  const account = auth.authenticated && auth.accountId
    ? await getAccountById(env.DB, auth.accountId)
    : await getAccountByUsername(
        env.DB,
        new URL(request.url).searchParams.get('host') ?? admin?.username ?? '',
      );

  if (!account || !account.is_active) {
    return jsonResponse({
      accountConfigured: auth.accountConfigured,
      authenticated: auth.authenticated,
      adminUsername: null,
      role: auth.role,
      hostUsername: null,
      activeSessionId: null,
      publicView: null,
      sessions: [],
    });
  }

  const rows = await env.DB.prepare(
    'SELECT * FROM sessions WHERE tenant_id = ? ORDER BY created_at DESC',
  )
    .bind(account.id)
    .all<SessionRow>();
  const sessions = rows.results.map(rowToSession);
  const activeId = account.active_session_id ?? sessions[0]?.id ?? null;
  const activeSession =
    sessions.find(
      (session) => session.id === activeId && !session.isArchived,
    ) ??
    sessions.find((session) => !session.isArchived) ??
    null;

  if (!auth.authenticated) {
    return jsonResponse({
      accountConfigured: auth.accountConfigured,
      authenticated: false,
      adminUsername: null,
      role: null,
      hostUsername: account.username,
      activeSessionId: activeId,
      publicView: activeSession ? buildPublicSessionView(activeSession) : null,
      sessions: [],
    });
  }

  let preferences = {
    courtCount: 2,
    matchFormat: 'doubles' as const,
    matchmakingMode: 'fair_mix' as const,
  };

  if (account.preferences_json) {
    try {
      preferences = { ...preferences, ...JSON.parse(account.preferences_json) };
    } catch {
      // ignore malformed json
    }
  }

  return jsonResponse({
    accountConfigured: auth.accountConfigured,
    authenticated: auth.authenticated,
    adminUsername: account.username,
    role: account.role,
    hostUsername: account.username,
    activeSessionId: activeId,
    preferences,
    sessions,
    publicView: activeSession ? buildPublicSessionView(activeSession) : null,
  });
};

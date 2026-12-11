import { buildPublicSessionView } from '../../src/utils/publicView';
import { PagesFunction } from '../_lib/types';
import {
  checkRequestAuth,
  ensureSchema,
  getClubSettings,
  jsonResponse,
  rowToSession,
  SessionRow,
} from '../_lib/db';

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);

  const settings = await getClubSettings(env.DB);
  const auth = await checkRequestAuth(request, env.DB);
  const rows = await env.DB.prepare(
    'SELECT * FROM sessions ORDER BY created_at DESC',
  ).all<SessionRow>();

  const sessions = rows.results.map(rowToSession);
  const activeId = settings?.active_session_id ?? sessions[0]?.id ?? null;
  const activeSession =
    sessions.find((s) => s.id === activeId) ?? sessions[0] ?? null;

  // Khi chưa đăng nhập Acc quản lý -> chỉ trả về thông tin công khai:
  // Lịch thi đấu / Chia cặp & Bảng chia tiền của buổi hiện tại
  if (auth.accountConfigured && !auth.authenticated) {
    return jsonResponse({
      accountConfigured: true,
      authenticated: false,
      adminUsername: null,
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

  if (settings?.preferences_json) {
    try {
      preferences = { ...preferences, ...JSON.parse(settings.preferences_json) };
    } catch {
      // ignore malformed json
    }
  }

  return jsonResponse({
    accountConfigured: auth.accountConfigured,
    authenticated: auth.authenticated,
    adminUsername: settings?.admin_username ?? null,
    activeSessionId: activeId,
    preferences,
    sessions,
    publicView: activeSession ? buildPublicSessionView(activeSession) : null,
  });
};

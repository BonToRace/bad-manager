import { PagesFunction } from '../../_lib/types';
import {
  ensureSchema,
  getClubSettings,
  jsonResponse,
  requireManagerAuth,
} from '../../_lib/db';

export const onRequestDelete: PagesFunction<'id'> = async ({
  request,
  env,
  params,
}) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);

  const auth = await requireManagerAuth(request, env.DB);
  if (!auth.authorized) return auth.response;

  const sessionId = params.id;
  if (!sessionId) {
    return jsonResponse({ error: 'Thiếu ID buổi đánh' }, 400);
  }

  await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run();

  const remaining = await env.DB.prepare(
    'SELECT id FROM sessions ORDER BY created_at DESC LIMIT 1',
  ).first<{ id: string }>();

  const settings = await getClubSettings(env.DB);
  if (settings?.active_session_id === sessionId) {
    await env.DB.prepare(
      'UPDATE club_settings SET active_session_id = ?, updated_at = ? WHERE id = 1',
    )
      .bind(remaining?.id ?? null, Date.now())
      .run();
  }

  return jsonResponse({ ok: true, nextActiveSessionId: remaining?.id ?? null });
};

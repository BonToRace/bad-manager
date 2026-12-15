import { PagesFunction } from '../../_lib/types';
import {
  ensureSchema,
  getAccountById,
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

  const ownedSession = await env.DB.prepare(
    'SELECT id FROM sessions WHERE id = ? AND tenant_id = ?',
  )
    .bind(sessionId, auth.accountId)
    .first<{ id: string }>();
  if (!ownedSession) {
    return jsonResponse({ error: 'Không tìm thấy buổi đánh' }, 404);
  }

  await env.DB.prepare(
    'DELETE FROM sessions WHERE id = ? AND tenant_id = ?',
  )
    .bind(sessionId, auth.accountId)
    .run();

  const remaining = await env.DB.prepare(
    'SELECT id FROM sessions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1',
  )
    .bind(auth.accountId)
    .first<{ id: string }>();

  const account = await getAccountById(env.DB, auth.accountId);
  if (account?.active_session_id === sessionId) {
    await env.DB.prepare(
      'UPDATE accounts SET active_session_id = ?, updated_at = ? WHERE id = ?',
    )
      .bind(remaining?.id ?? null, Date.now(), auth.accountId)
      .run();
  }

  return jsonResponse({ ok: true, nextActiveSessionId: remaining?.id ?? null });
};

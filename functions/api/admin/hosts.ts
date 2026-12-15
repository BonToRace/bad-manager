import { PagesFunction } from '../../_lib/types';
import {
  ensureSchema,
  generateSessionSecret,
  hashSecret,
  jsonResponse,
  requireManagerAuth,
} from '../../_lib/db';

interface HostUpdatePayload {
  id?: string;
  plan?: 'free' | 'pro';
  isActive?: boolean;
  newPassword?: string;
}

async function requireAdmin(request: Request, db: Parameters<typeof ensureSchema>[0]) {
  const auth = await requireManagerAuth(request, db);
  if (!auth.authorized) return auth;
  if (auth.role !== 'admin') {
    return {
      authorized: false as const,
      response: jsonResponse({ error: 'Chỉ admin nền tảng được phép quản lý host' }, 403),
    };
  }
  return auth;
}

export const onRequestGet: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }
  await ensureSchema(env.DB);
  const auth = await requireAdmin(request, env.DB);
  if (!auth.authorized) return auth.response;

  const hosts = await env.DB.prepare(
    `SELECT id, username, plan, is_active, created_at
     FROM accounts WHERE role = 'host' ORDER BY created_at DESC`,
  ).all<{
    id: string;
    username: string;
    plan: 'free' | 'pro';
    is_active: number;
    created_at: number;
  }>();

  return jsonResponse({
    hosts: hosts.results.map((host) => ({
      id: host.id,
      username: host.username,
      plan: host.plan,
      isActive: host.is_active === 1,
      createdAt: host.created_at,
    })),
  });
};

export const onRequestPatch: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }
  await ensureSchema(env.DB);
  const auth = await requireAdmin(request, env.DB);
  if (!auth.authorized) return auth.response;

  let body: HostUpdatePayload;
  try {
    body = (await request.json()) as HostUpdatePayload;
  } catch {
    return jsonResponse({ error: 'Dữ liệu cập nhật không hợp lệ' }, 400);
  }

  if (
    !body.id ||
    (body.plan !== undefined && body.plan !== 'free' && body.plan !== 'pro') ||
    (body.isActive !== undefined && typeof body.isActive !== 'boolean') ||
    (body.newPassword !== undefined &&
      (typeof body.newPassword !== 'string' ||
        body.newPassword.length < 8 ||
        body.newPassword.length > 128)) ||
    (body.plan === undefined &&
      body.isActive === undefined &&
      body.newPassword === undefined)
  ) {
    return jsonResponse({ error: 'Thông tin host cần cập nhật không hợp lệ' }, 400);
  }

  const result = body.newPassword
    ? await env.DB.prepare(
        `UPDATE accounts
         SET plan = COALESCE(?, plan),
             is_active = COALESCE(?, is_active),
             password_hash = ?,
             session_secret = ?,
             updated_at = ?
         WHERE id = ? AND role = 'host'`,
      )
        .bind(
          body.plan ?? null,
          body.isActive === undefined ? null : body.isActive ? 1 : 0,
          await hashSecret(body.newPassword),
          generateSessionSecret(),
          Date.now(),
          body.id,
        )
        .run()
    : await env.DB.prepare(
        `UPDATE accounts
         SET plan = COALESCE(?, plan),
             is_active = COALESCE(?, is_active),
             updated_at = ?
         WHERE id = ? AND role = 'host'`,
      )
        .bind(
          body.plan ?? null,
          body.isActive === undefined ? null : body.isActive ? 1 : 0,
          Date.now(),
          body.id,
        )
        .run();

  if (!result.success) {
    return jsonResponse({ error: 'Không thể cập nhật host' }, 500);
  }

  const host = await env.DB.prepare(
    `SELECT id, username, plan, is_active, created_at
     FROM accounts WHERE id = ? AND role = 'host'`,
  )
    .bind(body.id)
    .first<{
      id: string;
      username: string;
      plan: 'free' | 'pro';
      is_active: number;
      created_at: number;
    }>();
  if (!host) {
    return jsonResponse({ error: 'Không tìm thấy host' }, 404);
  }

  return jsonResponse({
    host: {
      id: host.id,
      username: host.username,
      plan: host.plan,
      isActive: host.is_active === 1,
      createdAt: host.created_at,
    },
  });
};

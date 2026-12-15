import { PagesFunction } from '../../_lib/types';
import {
  checkRequestAuth,
  createSessionToken,
  ensureSchema,
  generateSessionSecret,
  getAccountByUsername,
  hashSecret,
  jsonResponse,
  verifySecret,
} from '../../_lib/db';

interface AccountPayload {
  action: 'register' | 'login' | 'change_password';
  username?: string;
  password?: string;
  currentPassword?: string;
  newPassword?: string;
}

const MIN_PASSWORD_LENGTH = 8;

function accountResponse(
  username: string,
  token: string,
  role: 'admin' | 'host',
) {
  return jsonResponse({ ok: true, username, token, role });
}

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);
  let body: AccountPayload;
  try {
    body = (await request.json()) as AccountPayload;
  } catch {
    return jsonResponse({ error: 'Dữ liệu tài khoản không hợp lệ' }, 400);
  }

  if (body.action === 'register') {
    const admin = await env.DB.prepare(
      "SELECT id FROM accounts WHERE role = 'admin' AND is_active = 1 LIMIT 1",
    ).first<{ id: string }>();
    if (!admin) {
      return jsonResponse(
        { error: 'Chưa thiết lập tài khoản admin. Không thể mở đăng ký host.' },
        503,
      );
    }

    const username = (body.username ?? '').trim().toLowerCase();
    const password = body.password ?? '';
    if (!/^[a-z0-9_-]{3,30}$/.test(username)) {
      return jsonResponse(
        { error: 'Tên tài khoản cần từ 3-30 ký tự: chữ thường, số, _ hoặc -' },
        400,
      );
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
      return jsonResponse(
        { error: `Mật khẩu cần từ ${MIN_PASSWORD_LENGTH}-128 ký tự` },
        400,
      );
    }

    const existing = await getAccountByUsername(env.DB, username);
    if (existing) {
      return jsonResponse({ error: 'Tên tài khoản đã được sử dụng' }, 409);
    }

    const now = Date.now();
    const secret = generateSessionSecret();
    const accountId = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `INSERT INTO accounts (
          id, username, password_hash, session_secret, role, plan, is_active,
          active_session_id, preferences_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'host', 'free', 1, NULL, NULL, ?, ?)`,
      )
        .bind(accountId, username, await hashSecret(password), secret, now, now)
        .run();
    } catch (error) {
      const racedRegistration = await getAccountByUsername(env.DB, username);
      if (racedRegistration) {
        return jsonResponse({ error: 'Tên tài khoản đã được sử dụng' }, 409);
      }
      throw error;
    }

    return accountResponse(
      username,
      await createSessionToken(username, secret),
      'host',
    );
  }

  if (body.action === 'login') {
    const username = (body.username ?? '').trim().toLowerCase();
    const account = await getAccountByUsername(env.DB, username);
    const password = body.password ?? '';
    const validPass = account && password.length <= 128
      ? await verifySecret(password, account.password_hash)
      : false;

    if (!account || !account.is_active || !validPass) {
      return jsonResponse(
        { error: 'Tên đăng nhập hoặc mật khẩu không đúng' },
        401,
      );
    }

    return accountResponse(
      account.username,
      await createSessionToken(account.username, account.session_secret),
      account.role,
    );
  }

  if (body.action === 'change_password') {
    const auth = await checkRequestAuth(request, env.DB);
    if (!auth.authenticated || !auth.accountId || !auth.username) {
      return jsonResponse({ error: 'Bạn chưa đăng nhập tài khoản' }, 401);
    }

    const account = await getAccountByUsername(env.DB, auth.username);
    if (!account || !(await verifySecret(body.currentPassword ?? '', account.password_hash))) {
      return jsonResponse({ error: 'Mật khẩu hiện tại không đúng' }, 401);
    }

    const nextPassword = body.newPassword ?? '';
    if (
      typeof nextPassword !== 'string' ||
      nextPassword.length < MIN_PASSWORD_LENGTH ||
      nextPassword.length > 128
    ) {
      return jsonResponse(
        { error: `Mật khẩu mới cần từ ${MIN_PASSWORD_LENGTH}-128 ký tự` },
        400,
      );
    }

    const nextSecret = generateSessionSecret();
    await env.DB.prepare(
      `UPDATE accounts
       SET password_hash = ?, session_secret = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(await hashSecret(nextPassword), nextSecret, Date.now(), account.id)
      .run();

    return accountResponse(
      account.username,
      await createSessionToken(account.username, nextSecret),
      account.role,
    );
  }

  return jsonResponse({ error: 'Hành động không hợp lệ' }, 400);
};

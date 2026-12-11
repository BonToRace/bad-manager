import { PagesFunction } from '../../_lib/types';
import {
  checkRequestAuth,
  createSessionToken,
  ensureSchema,
  generateSessionSecret,
  getClubSettings,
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

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  if (!env.DB) {
    return jsonResponse({ error: 'D1 binding DB is not configured' }, 503);
  }

  await ensureSchema(env.DB);
  const body = (await request.json()) as AccountPayload;
  const settings = await getClubSettings(env.DB);

  if (body.action === 'register') {
    if (settings?.admin_username && settings?.admin_password_hash) {
      return jsonResponse(
        { error: 'CLB đã có tài khoản quản lý, vui lòng đăng nhập' },
        409,
      );
    }

    const username = (body.username ?? '').trim().toLowerCase();
    const password = body.password ?? '';
    if (username.length < 3) {
      return jsonResponse(
        { error: 'Tên đăng nhập phải có ít nhất 3 ký tự' },
        400,
      );
    }
    if (password.length < 4) {
      return jsonResponse(
        { error: 'Mật khẩu phải có ít nhất 4 ký tự' },
        400,
      );
    }

    const passwordHash = await hashSecret(password);
    const secret = generateSessionSecret();
    await env.DB.prepare(
      `INSERT INTO club_settings (
        id, admin_username, admin_password_hash, session_secret,
        active_session_id, preferences_json, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        admin_username = excluded.admin_username,
        admin_password_hash = excluded.admin_password_hash,
        session_secret = excluded.session_secret,
        updated_at = excluded.updated_at`,
    )
      .bind(
        username,
        passwordHash,
        secret,
        settings?.active_session_id ?? null,
        settings?.preferences_json ?? null,
        Date.now(),
      )
      .run();

    const token = await createSessionToken(username, secret);
    return jsonResponse({ ok: true, username, token });
  }

  if (body.action === 'login') {
    if (!settings?.admin_username || !settings?.admin_password_hash) {
      return jsonResponse(
        { error: 'Chưa có tài khoản quản lý nào được tạo' },
        404,
      );
    }

    const username = (body.username ?? '').trim().toLowerCase();
    const password = body.password ?? '';
    const validUser = username === settings.admin_username.toLowerCase();
    const validPass = await verifySecret(password, settings.admin_password_hash);

    if (!validUser || !validPass) {
      return jsonResponse(
        { error: 'Tên đăng nhập hoặc mật khẩu không đúng' },
        401,
      );
    }

    const secret = settings.session_secret || generateSessionSecret();
    if (!settings.session_secret) {
      await env.DB.prepare(
        'UPDATE club_settings SET session_secret = ?, updated_at = ? WHERE id = 1',
      )
        .bind(secret, Date.now())
        .run();
    }

    const token = await createSessionToken(settings.admin_username, secret);
    return jsonResponse({
      ok: true,
      username: settings.admin_username,
      token,
    });
  }

  if (body.action === 'change_password') {
    const auth = await checkRequestAuth(request, env.DB);
    if (!auth.authenticated || !settings?.admin_password_hash || !settings.admin_username) {
      return jsonResponse({ error: 'Bạn chưa đăng nhập tài khoản quản lý' }, 401);
    }

    const validCurrent = await verifySecret(
      body.currentPassword ?? '',
      settings.admin_password_hash,
    );
    if (!validCurrent) {
      return jsonResponse({ error: 'Mật khẩu hiện tại không đúng' }, 401);
    }

    const nextPass = body.newPassword ?? '';
    if (nextPass.length < 4) {
      return jsonResponse(
        { error: 'Mật khẩu mới phải có ít nhất 4 ký tự' },
        400,
      );
    }

    const nextHash = await hashSecret(nextPass);
    const nextSecret = generateSessionSecret();
    await env.DB.prepare(
      'UPDATE club_settings SET admin_password_hash = ?, session_secret = ?, updated_at = ? WHERE id = 1',
    )
      .bind(nextHash, nextSecret, Date.now())
      .run();

    const token = await createSessionToken(settings.admin_username, nextSecret);
    return jsonResponse({
      ok: true,
      username: settings.admin_username,
      token,
    });
  }

  return jsonResponse({ error: 'Hành động không hợp lệ' }, 400);
};

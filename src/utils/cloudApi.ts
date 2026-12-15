import { BadmintonSession, PublicSessionView } from '../types';
import { UserPreferences } from './storage';

const TOKEN_STORAGE_KEY = 'badminton_pro_auth_token_v1';
const USERNAME_STORAGE_KEY = 'badminton_pro_auth_user_v1';

export type SyncBackend = 'checking' | 'cloud' | 'local';

export interface BootstrapResult {
  backend: 'cloud' | 'local';
  accountConfigured: boolean;
  authenticated: boolean;
  adminUsername: string | null;
  role: 'admin' | 'host' | null;
  hostUsername: string | null;
  activeSessionId: string | null;
  preferences?: UserPreferences;
  sessions: BadmintonSession[];
  publicView: PublicSessionView | null;
  error?: string;
}

export interface HostAccountSummary {
  id: string;
  username: string;
  plan: 'free' | 'pro';
  isActive: boolean;
  createdAt: number;
}

export function getSavedAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function getSavedAuthUsername(): string {
  try {
    return localStorage.getItem(USERNAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAuthSession(token: string, username: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      localStorage.setItem(USERNAME_STORAGE_KEY, username);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(USERNAME_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) return null;
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function fetchCloudBootstrap(): Promise<BootstrapResult> {
  try {
    const token = getSavedAuthToken();
    const host = new URLSearchParams(window.location.search).get('host');
    const url = host ? `/api/bootstrap?host=${encodeURIComponent(host)}` : '/api/bootstrap';
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    const data = await parseJsonSafe(res);
    if (!data) {
      if (token || host) {
        return {
          backend: 'cloud',
          accountConfigured: true,
          authenticated: false,
          adminUsername: null,
          role: null,
          hostUsername: host,
          activeSessionId: null,
          sessions: [],
          publicView: null,
          error: 'Không thể tải dữ liệu tài khoản từ máy chủ',
        };
      }
      return {
        backend: 'local',
        accountConfigured: false,
        authenticated: true,
        adminUsername: null,
        role: null,
        hostUsername: null,
        activeSessionId: null,
        sessions: [],
        publicView: null,
      };
    }

    if (!res.ok) {
      if (token || host) {
        return {
          backend: 'cloud',
          accountConfigured: true,
          authenticated: false,
          adminUsername: null,
          role: null,
          hostUsername: host,
          activeSessionId: null,
          sessions: [],
          publicView: null,
          error: typeof data.error === 'string' ? data.error : 'Lỗi kết nối D1',
        };
      }
      return {
        backend: 'local',
        accountConfigured: false,
        authenticated: true,
        adminUsername: null,
        role: null,
        hostUsername: null,
        activeSessionId: null,
        sessions: [],
        publicView: null,
        error: typeof data.error === 'string' ? data.error : 'Lỗi kết nối D1',
      };
    }

    return {
      backend: 'cloud',
      accountConfigured: Boolean(data.accountConfigured),
      authenticated: Boolean(data.authenticated),
      adminUsername:
        typeof data.adminUsername === 'string' ? data.adminUsername : null,
      role: data.role === 'admin' || data.role === 'host' ? data.role : null,
      hostUsername:
        typeof data.hostUsername === 'string' ? data.hostUsername : null,
      activeSessionId:
        typeof data.activeSessionId === 'string' ? data.activeSessionId : null,
      preferences: data.preferences as UserPreferences | undefined,
      sessions: Array.isArray(data.sessions)
        ? (data.sessions as BadmintonSession[])
        : [],
      publicView: (data.publicView as PublicSessionView | null) ?? null,
    };
  } catch {
    const token = getSavedAuthToken();
    const host = new URLSearchParams(window.location.search).get('host');
    if (token || host) {
      return {
        backend: 'cloud',
        accountConfigured: true,
        authenticated: false,
        adminUsername: null,
        role: null,
        hostUsername: host,
        activeSessionId: null,
        sessions: [],
        publicView: null,
        error: 'Không thể kết nối máy chủ',
      };
    }
    return {
      backend: 'local',
      accountConfigured: false,
      authenticated: true,
      adminUsername: null,
      role: null,
      hostUsername: null,
      activeSessionId: null,
      sessions: [],
      publicView: null,
    };
  }
}

export async function saveSessionsToCloud(params: {
  sessions: BadmintonSession[];
  activeSessionId: string;
  preferences?: UserPreferences;
  replaceAll?: boolean;
}): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const token = getSavedAuthToken();
    const res = await fetch('/api/sessions', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        sessions: params.sessions,
        activeSessionId: params.activeSessionId,
        preferences: params.preferences,
        replaceAll: params.replaceAll ?? false,
      }),
    });

    const data = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể lưu lên Cloudflare D1',
      };
    }
    return { ok: true, status: res.status };
  } catch {
    return { ok: false, status: 0, error: 'Lỗi mạng khi đồng bộ D1' };
  }
}

export async function deleteSessionFromCloud(
  sessionId: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const token = getSavedAuthToken();
    const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể xóa trên D1',
      };
    }
    return { ok: true, status: res.status };
  } catch {
    return { ok: false, status: 0, error: 'Lỗi mạng khi xóa' };
  }
}

export async function registerManagerAccount(params: {
  username: string;
  password: string;
}): Promise<{ ok: boolean; username?: string; token?: string; role?: 'admin' | 'host'; error?: string }> {
  try {
    const res = await fetch('/api/auth/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'register', ...params }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể tạo tài khoản',
      };
    }
    return {
      ok: true,
      username: String(data.username),
      token: String(data.token),
      role: data.role === 'admin' ? 'admin' : 'host',
    };
  } catch {
    return {
      ok: false,
      error: 'Lỗi mạng khi tạo tài khoản',
    };
  }
}

export async function loginManagerAccount(params: {
  username: string;
  password: string;
}): Promise<{ ok: boolean; username?: string; token?: string; role?: 'admin' | 'host'; error?: string }> {
  try {
    const res = await fetch('/api/auth/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', ...params }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Sai tên đăng nhập hoặc mật khẩu',
      };
    }
    return {
      ok: true,
      username: String(data.username),
      token: String(data.token),
      role: data.role === 'admin' ? 'admin' : 'host',
    };
  } catch {
    return {
      ok: false,
      error: 'Lỗi mạng khi đăng nhập',
    };
  }
}

export async function changeManagerPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; username?: string; token?: string; error?: string }> {
  try {
    const token = getSavedAuthToken();
    const res = await fetch('/api/auth/account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action: 'change_password', ...params }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể đổi mật khẩu',
      };
    }
    return {
      ok: true,
      username: String(data.username),
      token: String(data.token),
    };
  } catch {
    return {
      ok: false,
      error: 'Lỗi mạng khi đổi mật khẩu',
    };
  }
}

export async function fetchHostAccounts(): Promise<{
  hosts?: HostAccountSummary[];
  error?: string;
}> {
  try {
    const token = getSavedAuthToken();
    const res = await fetch('/api/admin/hosts', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !Array.isArray(data?.hosts)) {
      return {
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể tải danh sách host',
      };
    }
    return {
      hosts: data.hosts as HostAccountSummary[],
    };
  } catch {
    return {
      error: 'Lỗi mạng khi tải danh sách host',
    };
  }
}

export async function updateHostAccount(
  id: string,
  changes: { plan?: 'free' | 'pro'; isActive?: boolean; newPassword?: string },
): Promise<{ host?: HostAccountSummary; error?: string }> {
  try {
    const token = getSavedAuthToken();
    const res = await fetch('/api/admin/hosts', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ id, ...changes }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.host) {
      return {
        error:
          (data && typeof data.error === 'string' && data.error) ||
          'Không thể cập nhật host',
      };
    }
    return { host: data.host as HostAccountSummary };
  } catch {
    return {
      error: 'Lỗi mạng khi cập nhật host',
    };
  }
}

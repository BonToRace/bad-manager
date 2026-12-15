import { describe, expect, it } from 'vitest';
import {
  AccountRow,
  checkRequestAuth,
  createSessionToken,
} from './db';
import { D1Database, D1PreparedStatement } from './types';

class AuthTestDatabase implements D1Database {
  constructor(private readonly accounts: AccountRow[]) {}

  prepare(query: string): D1PreparedStatement {
    const accounts = this.accounts;
    let values: unknown[] = [];
    return {
      bind(...params: unknown[]) {
        values = params;
        return this;
      },
      async first<T>() {
        if (query.includes("role = 'admin'")) {
          const admin = accounts.find(
            (account) => account.role === 'admin' && account.is_active === 1,
          );
          return (admin ? { id: admin.id } : null) as T | null;
        }
        if (query.includes('WHERE username = ?')) {
          const account = accounts.find(
            (item) => item.username === values[0],
          );
          return (account ?? null) as T | null;
        }
        return null;
      },
      async all<T>() {
        return { results: [] as T[] };
      },
      async run() {
        return { success: true };
      },
    };
  }

  async batch() {
    return [];
  }
}

const accounts: AccountRow[] = [
  {
    id: 'admin-id',
    username: 'admin',
    password_hash: '',
    session_secret: 'admin-secret',
    role: 'admin',
    plan: 'pro',
    is_active: 1,
    active_session_id: null,
    preferences_json: null,
    created_at: 1,
    updated_at: 1,
  },
  {
    id: 'host-a-id',
    username: 'host-a',
    password_hash: '',
    session_secret: 'host-a-secret',
    role: 'host',
    plan: 'free',
    is_active: 1,
    active_session_id: null,
    preferences_json: null,
    created_at: 1,
    updated_at: 1,
  },
  {
    id: 'host-b-id',
    username: 'host-b',
    password_hash: '',
    session_secret: 'host-b-secret',
    role: 'host',
    plan: 'free',
    is_active: 1,
    active_session_id: null,
    preferences_json: null,
    created_at: 1,
    updated_at: 1,
  },
];

describe('account-scoped authentication', () => {
  it('resolves each host token to only its own account identity', async () => {
    const db = new AuthTestDatabase(accounts);
    const token = await createSessionToken('host-a', 'host-a-secret');

    await expect(
      checkRequestAuth(
        new Request('https://example.test/api/sessions', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        db,
      ),
    ).resolves.toMatchObject({
      accountConfigured: true,
      authenticated: true,
      accountId: 'host-a-id',
      username: 'host-a',
      role: 'host',
    });
  });

  it('rejects a token signed with one host secret but naming another host', async () => {
    const db = new AuthTestDatabase(accounts);
    const token = await createSessionToken('host-b', 'host-a-secret');

    await expect(
      checkRequestAuth(
        new Request('https://example.test/api/sessions', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        db,
      ),
    ).resolves.toMatchObject({
      accountConfigured: true,
      authenticated: false,
      accountId: null,
      role: null,
    });
  });
});

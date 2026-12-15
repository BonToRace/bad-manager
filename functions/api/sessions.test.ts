import { beforeEach, describe, expect, it, vi } from 'vitest';
import { D1Database, D1PreparedStatement } from '../_lib/types';
import { createDefaultBilling } from '../../src/utils/storage';

vi.mock('../_lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../_lib/db')>();
  const authenticate = (request: Request) => {
    const accountId = request.headers.get('Authorization')?.replace('Bearer ', '');
    if (accountId !== 'host-a' && accountId !== 'host-b') {
      return {
        authorized: false as const,
        response: actual.jsonResponse({ error: 'Unauthorized' }, 401),
      };
    }
    return { authorized: true as const, accountId, role: 'host' as const };
  };
  return {
    ...actual,
    ensureSchema: vi.fn(async () => {}),
    requireManagerAuth: vi.fn(async (request: Request) => authenticate(request)),
    checkRequestAuth: vi.fn(async (request: Request) => {
      const accountId = request.headers
        .get('Authorization')
        ?.replace('Bearer ', '');
      return {
        accountConfigured: true,
        authenticated: accountId === 'host-a' || accountId === 'host-b',
        username: accountId ?? null,
        accountId: accountId ?? null,
        role: accountId === 'host-a' || accountId === 'host-b' ? 'host' : null,
      };
    }),
  };
});

import { onRequestGet } from './bootstrap';
import { onRequestPut } from './sessions';

interface StoredAccount {
  id: string;
  username: string;
  password_hash: string;
  session_secret: string;
  role: 'admin' | 'host';
  plan: 'free' | 'pro';
  is_active: number;
  active_session_id: string | null;
  preferences_json: string | null;
  created_at: number;
  updated_at: number;
}

class SessionTestDatabase implements D1Database {
  sessions = new Map<string, Record<string, unknown>>();
  accounts = new Map<string, StoredAccount>([
    ['host-a', this.account('host-a')],
    ['host-b', this.account('host-b')],
  ]);

  private account(id: string): StoredAccount {
    return {
      id,
      username: id,
      password_hash: '',
      session_secret: '',
      role: 'host',
      plan: 'free',
      is_active: 1,
      active_session_id: null,
      preferences_json: null,
      created_at: 1,
      updated_at: 1,
    };
  }

  prepare(query: string): D1PreparedStatement {
    const sessions = this.sessions;
    const accounts = this.accounts;
    let values: unknown[] = [];
    return {
      bind(...params: unknown[]) {
        values = params;
        return this;
      },
      async first<T>() {
        if (query.includes('SELECT tenant_id, is_archived FROM sessions WHERE id = ?')) {
          const row = sessions.get(String(values[0]));
          return (
            row
              ? { tenant_id: row.tenant_id, is_archived: row.is_archived }
              : null
          ) as T | null;
        }
        if (
          query.includes(
            'SELECT id, is_archived FROM sessions WHERE id = ? AND tenant_id = ?',
          )
        ) {
          const row = sessions.get(String(values[0]));
          return (
            row?.tenant_id === values[1]
              ? { id: values[0], is_archived: row.is_archived }
              : null
          ) as T | null;
        }
        if (query.includes('SELECT id FROM sessions WHERE id = ? AND tenant_id = ?')) {
          const row = sessions.get(String(values[0]));
          return row?.tenant_id === values[1] ? ({ id: values[0] } as T) : null;
        }
        if (query.includes('FROM accounts WHERE id = ?')) {
          return (accounts.get(String(values[0])) ?? null) as T | null;
        }
        if (query.includes("role = 'admin'")) {
          return { id: 'admin', username: 'admin' } as T;
        }
        return null;
      },
      async all<T>() {
        if (query.includes('SELECT * FROM sessions WHERE tenant_id = ?')) {
          const results = [...sessions.values()].filter(
            (row) => row.tenant_id === values[0],
          );
          return { results: results as T[] };
        }
        return { results: [] as T[] };
      },
      async run() {
        if (query.startsWith('DELETE FROM sessions WHERE tenant_id = ?')) {
          for (const [id, row] of sessions) {
            if (
              row.tenant_id === values[0] &&
              (!query.includes('is_archived = 0') || row.is_archived === 0)
            ) {
              sessions.delete(id);
            }
          }
        } else if (query.startsWith('INSERT INTO sessions')) {
          const [id, tenantId, title, date, courtCount, matchFormat, matchmakingMode,
            players, matches, plannedMatches, billing, createdAt, updatedAt, endedAt, isArchived] = values;
          const current = sessions.get(String(id));
          if (
            !current ||
            (current.tenant_id === tenantId && current.is_archived === 0)
          ) {
            sessions.set(String(id), {
              id,
              tenant_id: tenantId,
              title,
              date,
              court_count: courtCount,
              match_format: matchFormat,
              matchmaking_mode: matchmakingMode,
              players_json: players,
              matches_json: matches,
              planned_matches_json: plannedMatches,
              billing_json: billing,
              created_at: createdAt,
              updated_at: updatedAt,
              ended_at: endedAt,
              is_archived: isArchived,
            });
          }
        } else if (query.startsWith('UPDATE accounts')) {
          const account = accounts.get(String(values[3]));
          if (account) {
            account.active_session_id = values[0] as string | null;
            account.preferences_json = values[1] as string | null;
          }
        }
        return { success: true };
      },
    };
  }

  async batch(statements: D1PreparedStatement[]) {
    for (const statement of statements) await statement.run();
    return [];
  }
}

function session(id: string) {
  return {
    id,
    title: id,
    date: '2025-01-01',
    courtCount: 2,
    matchFormat: 'doubles',
    matchmakingMode: 'fair_mix',
    players: [],
    matches: [],
    plannedMatches: [],
    billing: createDefaultBilling(),
    createdAt: 1,
    updatedAt: 1,
  };
}

function request(accountId: string, body: unknown) {
  return new Request('https://example.test/api/sessions', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accountId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('tenant-scoped session APIs', () => {
  let db: SessionTestDatabase;

  beforeEach(() => {
    db = new SessionTestDatabase();
  });

  it('rejects another host replacing or overwriting a session ID', async () => {
    await onRequestPut({
      request: request('host-a', { sessions: [session('shared-id')] }),
      env: { DB: db },
      params: {},
    });
    await onRequestPut({
      request: request('host-b', { sessions: [session('host-b-session')] }),
      env: { DB: db },
      params: {},
    });

    const response = await onRequestPut({
      request: request('host-b', {
        sessions: [session('shared-id')],
        activeSessionId: 'shared-id',
        replaceAll: true,
      }),
      env: { DB: db },
      params: {},
    });

    expect(response.status).toBe(409);
    expect([...db.sessions.values()].map((item) => item.id)).toEqual([
      'shared-id',
      'host-b-session',
    ]);
  });

  it('returns only sessions owned by the authenticated host', async () => {
    await onRequestPut({
      request: request('host-a', { sessions: [session('host-a-session')] }),
      env: { DB: db },
      params: {},
    });
    await onRequestPut({
      request: request('host-b', { sessions: [session('host-b-session')] }),
      env: { DB: db },
      params: {},
    });

    const response = await onRequestGet({
      request: new Request('https://example.test/api/bootstrap', {
        headers: { Authorization: 'Bearer host-a' },
      }),
      env: { DB: db },
      params: {},
    });
    const body = (await response.json()) as { sessions: Array<{ id: string }> };

    expect(body.sessions.map((item) => item.id)).toEqual(['host-a-session']);
  });

  it('rejects edits to ended sessions and preserves them during full replacements', async () => {
    await onRequestPut({
      request: request('host-a', {
        sessions: [session('ended-session'), session('active-session')],
        activeSessionId: 'active-session',
      }),
      env: { DB: db },
      params: {},
    });

    const ended = { ...session('ended-session'), isArchived: true, endedAt: 2 };
    await onRequestPut({
      request: request('host-a', {
        sessions: [ended],
        activeSessionId: 'active-session',
      }),
      env: { DB: db },
      params: {},
    });

    const activeArchivedResponse = await onRequestPut({
      request: request('host-a', {
        sessions: [],
        activeSessionId: 'ended-session',
      }),
      env: { DB: db },
      params: {},
    });
    expect(activeArchivedResponse.status).toBe(400);

    const attemptedEdit = {
      ...ended,
      title: 'Edited after ending',
      updatedAt: 3,
      players: [{ id: 'late-player', name: 'Late player' }],
    };
    const response = await onRequestPut({
      request: request('host-a', {
        sessions: [attemptedEdit],
        activeSessionId: 'active-session',
        replaceAll: true,
      }),
      env: { DB: db },
      params: {},
    });

    expect(response.status).toBe(409);
    expect(db.sessions.get('ended-session')).toMatchObject({
      title: 'ended-session',
      updated_at: 1,
      players_json: '[]',
      is_archived: 1,
    });

    await onRequestPut({
      request: request('host-a', {
        sessions: [session('replacement-session')],
        activeSessionId: 'replacement-session',
        replaceAll: true,
      }),
      env: { DB: db },
      params: {},
    });
    expect(db.sessions.has('active-session')).toBe(false);
    expect(db.sessions.get('ended-session')).toMatchObject({
      title: 'ended-session',
      is_archived: 1,
    });
  });
});

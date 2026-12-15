import { describe, expect, it } from 'vitest';
import { BadmintonSession, Player } from '../types';
import { createDefaultBilling, createEmptySession } from './storage';
import { buildPublicSessionView } from './publicView';

describe('public session view', () => {
  it('starts a new ended-session view without old queue, matches, or charges', () => {
    const view = buildPublicSessionView(createEmptySession(2, 'doubles', 'balanced_teams'));

    expect(view.title).toBe('Chưa bắt đầu buổi đánh');
    expect(view.playingMatches).toHaveLength(0);
    expect(view.upcomingMatches).toHaveLength(0);
    expect(view.finishedMatches).toHaveLength(0);
    expect(view.waitingQueue).toHaveLength(0);
    expect(view.billing.netTotal).toBe(0);
    expect(view.billing.items).toHaveLength(0);
  });

  it('shows planned matchups and excludes their players from the waiting queue', () => {
    const players: Player[] = ['A', 'B', 'C', 'D'].map((name, index) => ({
      id: `p${index + 1}`,
      name,
      skill: 5,
      isActive: true,
      paymentRole: 'regular',
      paid: false,
    }));
    const session: BadmintonSession = {
      id: 's1',
      title: 'Test',
      date: '2026-12-15',
      courtCount: 1,
      matchFormat: 'doubles',
      matchmakingMode: 'balanced_teams',
      players,
      matches: [],
      plannedMatches: [{
        id: 'planned-1',
        teamA: ['p1', 'p2'],
        teamB: ['p3', 'p4'],
      }],
      billing: createDefaultBilling(),
      createdAt: 0,
      updatedAt: 0,
    };

    const view = buildPublicSessionView(session);

    expect(view.upcomingMatches).toEqual([{
      id: 'planned-1',
      teamANames: ['A', 'B'],
      teamBNames: ['C', 'D'],
    }]);
    expect(view.waitingQueue).toHaveLength(0);
  });
});

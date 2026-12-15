import { describe, expect, it } from 'vitest';
import { BadmintonSession, Match, Player } from '../types';
import {
  computePlayerStats,
  suggestAllFreeCourts,
  suggestMatchForCourt,
  suggestPlannedMatches,
} from './matchmaking';
import { createDefaultBilling } from './storage';

function makePlayers(skills: number[]): Player[] {
  return skills.map((skill, idx) => ({
    id: `p${idx + 1}`,
    name: `Player ${idx + 1}`,
    skill,
    isActive: true,
    paymentRole: 'regular',
    paid: false,
  }));
}

function makeSession(
  players: Player[],
  courtCount = 1,
  mode: BadmintonSession['matchmakingMode'] = 'fair_mix',
): BadmintonSession {
  return {
    id: 's1',
    title: 'Test',
    date: '2026-12-07',
    courtCount,
    matchFormat: 'doubles',
    matchmakingMode: mode,
    players,
    matches: [],
    billing: createDefaultBilling(),
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('matchmaking fairness & skill balancing', () => {
  it('keeps matches played balanced (max - min <= 1) across 10 rounds with 7 players on 1 court', () => {
    const players = makePlayers([5, 5, 5, 5, 5, 5, 5]);
    const session = makeSession(players, 1, 'fair_mix');

    for (let round = 1; round <= 10; round++) {
      const lineup = suggestMatchForCourt(session, 1);
      expect(lineup).not.toBeNull();
      const match: Match = {
        id: `m${round}`,
        sequence: round,
        courtNumber: 1,
        teamA: lineup!.teamA,
        teamB: lineup!.teamB,
        scoreA: 21,
        scoreB: 18,
        status: 'finished',
        startedAt: round,
        finishedAt: round,
      };
      session.matches.push(match);

      const stats = computePlayerStats(session.players, session.matches);
      const counts = Object.values(stats).map((s) => s.matchesPlayed);
      const diff = Math.max(...counts) - Math.min(...counts);
      expect(diff).toBeLessThanOrEqual(1);
    }
  });

  it('assigns all free courts in parallel without double-booking any player', () => {
    const players = makePlayers([4, 5, 6, 7, 5, 6, 7, 8, 5]);
    const session = makeSession(players, 2, 'fair_mix');

    const lineups = suggestAllFreeCourts(session);
    expect(lineups).toHaveLength(2);

    const assignedIds = lineups.flatMap((l) => [...l.teamA, ...l.teamB]);
    expect(new Set(assignedIds).size).toBe(8);
  });

  it('creates evenly balanced teams in balanced_teams mode', () => {
    const players = makePlayers([2, 3, 8, 9]);
    const session = makeSession(players, 1, 'balanced_teams');

    const lineup = suggestMatchForCourt(session, 1);
    expect(lineup).not.toBeNull();
    // Best split of [2, 3, 8, 9] is (2+9=11) vs (3+8=11) => diff 0
    expect(Math.abs(lineup!.skillA - lineup!.skillB)).toBe(0);
  });

  it('prefers mixed-gender doubles teams in balanced_teams mode', () => {
    const players = makePlayers([6, 6, 6, 6]);
    players[0].gender = 'M';
    players[1].gender = 'F';
    players[2].gender = 'M';
    players[3].gender = 'F';
    const session = makeSession(players, 1, 'balanced_teams');

    const lineup = suggestMatchForCourt(session, 1);
    expect(lineup).not.toBeNull();

    for (const team of [lineup!.teamA, lineup!.teamB]) {
      const genders = team.map((id) => players.find((p) => p.id === id)!.gender);
      expect(genders).toContain('M');
      expect(genders).toContain('F');
    }
  });

  it('suggests up to three upcoming matches without reusing players', () => {
    const players = makePlayers(Array(16).fill(5));
    const session = makeSession(players, 1, 'fair_mix');
    session.matches = [{
      id: 'playing',
      sequence: 1,
      courtNumber: 1,
      teamA: ['p1', 'p2'],
      teamB: ['p3', 'p4'],
      scoreA: 0,
      scoreB: 0,
      status: 'playing',
      startedAt: 1,
    }];

    const planned = suggestPlannedMatches(session);
    const assigned = planned.flatMap((match) => [...match.teamA, ...match.teamB]);

    expect(planned).toHaveLength(3);
    expect(new Set(assigned).size).toBe(12);
    expect(assigned.some((id) => ['p1', 'p2', 'p3', 'p4'].includes(id))).toBe(false);
  });

  it('groups similar skill levels on the same court in skill_tier mode', () => {
    const players = makePlayers([2, 2, 3, 3, 8, 8, 9, 9]);
    const session = makeSession(players, 2, 'skill_tier');

    const lineups = suggestAllFreeCourts(session);
    expect(lineups).toHaveLength(2);

    const court1Skills = [...lineups[0].teamA, ...lineups[0].teamB].map(
      (id) => players.find((p) => p.id === id)!.skill,
    );
    const court2Skills = [...lineups[1].teamA, ...lineups[1].teamB].map(
      (id) => players.find((p) => p.id === id)!.skill,
    );

    const spread1 = Math.max(...court1Skills) - Math.min(...court1Skills);
    const spread2 = Math.max(...court2Skills) - Math.min(...court2Skills);
    expect(spread1).toBeLessThanOrEqual(1);
    expect(spread2).toBeLessThanOrEqual(1);
  });

  it('respects inactive (resting) players', () => {
    const players = makePlayers([5, 5, 5, 5, 5]);
    players[0].isActive = false;
    const session = makeSession(players, 1, 'fair_mix');

    const lineup = suggestMatchForCourt(session, 1);
    expect(lineup).not.toBeNull();
    const ids = [...lineup!.teamA, ...lineup!.teamB];
    expect(ids).not.toContain('p1');
  });
});

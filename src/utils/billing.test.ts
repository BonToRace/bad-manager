import { describe, expect, it } from 'vitest';
import { BadmintonSession, Player } from '../types';
import { calculateSessionBill } from './billing';
import { computePlayerStats } from './matchmaking';
import { createDefaultBilling } from './storage';

function buildBaseSession(): BadmintonSession {
  const players: Player[] = [
    { id: 'p1', name: 'A', skill: 5, isActive: true, paymentRole: 'regular', paid: false },
    { id: 'p2', name: 'B', skill: 5, isActive: true, paymentRole: 'regular', paid: false },
    { id: 'p3', name: 'C', skill: 5, isActive: true, paymentRole: 'guest', paid: false },
    { id: 'p4', name: 'D', skill: 5, isActive: true, paymentRole: 'free', paid: false },
  ];

  return {
    id: 's1',
    title: 'Buổi test',
    date: '2026-12-07',
    courtCount: 2,
    matchFormat: 'doubles',
    matchmakingMode: 'fair_mix',
    players,
    matches: [
      {
        id: 'm1',
        sequence: 1,
        courtNumber: 1,
        teamA: ['p1', 'p2'],
        teamB: ['p3', 'p4'],
        scoreA: 21,
        scoreB: 15,
        status: 'finished',
        startedAt: 1,
      },
      {
        id: 'm2',
        sequence: 2,
        courtNumber: 1,
        teamA: ['p1', 'p3'],
        teamB: ['p2', 'p4'],
        scoreA: 21,
        scoreB: 19,
        status: 'finished',
        startedAt: 2,
      },
    ],
    billing: {
      ...createDefaultBilling(),
      courtInputMode: 'total',
      courtTotalAmount: 300000,
      shuttleCount: 4,
      shuttlePrice: 25000, // 100k => net 400k
      extraExpenses: [],
      discountAmount: 0,
      roundTo: 1000,
    },
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('billing calculations', () => {
  it('splits equally while honoring free and fixed guest roles', () => {
    const session = buildBaseSession();
    session.billing.splitMode = 'equal';
    session.billing.guestPricingMode = 'fixed';
    session.billing.guestFixedAmount = 100000;

    // Total = 400k. p4 free (0), p3 guest fixed (100k). Remaining 300k / 2 regulars = 150k each
    const stats = computePlayerStats(session.players, session.matches);
    const bill = calculateSessionBill(session, stats);

    expect(bill.netTotal).toBe(400000);
    expect(bill.items.find((i) => i.playerId === 'p1')?.amount).toBe(150000);
    expect(bill.items.find((i) => i.playerId === 'p2')?.amount).toBe(150000);
    expect(bill.items.find((i) => i.playerId === 'p3')?.amount).toBe(100000);
    expect(bill.items.find((i) => i.playerId === 'p4')?.amount).toBe(0);
  });

  it('splits proportionally by matches played when splitMode is by_matches', () => {
    const session = buildBaseSession();
    session.billing.splitMode = 'by_matches';
    session.billing.guestPricingMode = 'same';
    // Add 1 extra match for p1 & p2 (singles) so p1=3, p2=3, p3=2, p4=free
    session.matches.push({
      id: 'm3',
      sequence: 3,
      courtNumber: 1,
      teamA: ['p1'],
      teamB: ['p2'],
      scoreA: 21,
      scoreB: 10,
      status: 'finished',
      startedAt: 3,
    });

    const stats = computePlayerStats(session.players, session.matches);
    const bill = calculateSessionBill(session, stats);
    // Total matches among billable (p1:3, p2:3, p3:2) = 8. 400k / 8 = 50k per match
    expect(bill.items.find((i) => i.playerId === 'p1')?.amount).toBe(150000);
    expect(bill.items.find((i) => i.playerId === 'p2')?.amount).toBe(150000);
    expect(bill.items.find((i) => i.playerId === 'p3')?.amount).toBe(100000);
    expect(bill.items.find((i) => i.playerId === 'p4')?.amount).toBe(0);
  });

  it('calculates hourly court fee multiplied by courtCount and subtracts discount', () => {
    const session = buildBaseSession();
    session.courtCount = 2;
    session.billing.courtInputMode = 'hourly';
    session.billing.courtHours = 2;
    session.billing.courtHourlyRate = 90000; // 2 * 90k * 2 = 360k
    session.billing.shuttleCount = 2;
    session.billing.shuttlePrice = 20000; // 40k
    session.billing.extraExpenses = [{ id: 'e1', label: 'Nước', amount: 50000 }];
    session.billing.discountAmount = 50000; // Net = 360 + 40 + 50 - 50 = 400k

    const stats = computePlayerStats(session.players, session.matches);
    const bill = calculateSessionBill(session, stats);

    expect(bill.courtFee).toBe(360000);
    expect(bill.shuttleFee).toBe(40000);
    expect(bill.extraFee).toBe(50000);
    expect(bill.netTotal).toBe(400000);
  });
});

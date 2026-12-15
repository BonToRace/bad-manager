import { describe, expect, it } from 'vitest';
import { Player } from '../types';
import { createEmptySession } from './storage';
import {
  buildFinanceReport,
  getFinanceReportDateRange,
} from './financeReport';

function createSession(date: string, isArchived = true) {
  const session = createEmptySession(2);
  session.date = date;
  session.isArchived = isArchived;
  return session;
}

describe('buildFinanceReport', () => {
  it('calculates the selected week and month boundaries, including prior periods', () => {
    const referenceDate = new Date(2026, 2, 4);

    expect(
      getFinanceReportDateRange('week', referenceDate, -1),
    ).toEqual({
      fromDate: '2026-02-23',
      toDate: '2026-03-01',
    });
    expect(
      getFinanceReportDateRange('month', referenceDate, -1),
    ).toEqual({
      fromDate: '2026-02-01',
      toDate: '2026-02-28',
    });
    expect(getFinanceReportDateRange('all', referenceDate)).toEqual({});
  });

  it('filters by inclusive dates and aggregates expenses and collection status', () => {
    const included = createSession('2026-03-01');
    const players: Player[] = [
      {
        id: 'paid',
        name: 'Paid player',
        skill: 5,
        isActive: true,
        paymentRole: 'regular',
        paid: true,
      },
      {
        id: 'unpaid',
        name: 'Unpaid player',
        skill: 5,
        isActive: true,
        paymentRole: 'regular',
        paid: false,
      },
    ];
    included.players = players;
    included.billing.courtTotalAmount = 100_000;
    included.billing.shuttleCount = 2;
    included.billing.shuttlePrice = 5_000;
    included.billing.extraExpenses = [
      { id: 'water', label: 'Water', amount: 10_000 },
    ];
    included.billing.discountAmount = 10_000;
    included.billing.roundTo = 1;

    const outsideRange = createSession('2026-02-28');
    outsideRange.billing.courtTotalAmount = 500_000;
    const emptyPlaceholder = createSession('2026-03-15', false);

    const report = buildFinanceReport(
      [included, outsideRange, emptyPlaceholder],
      '2026-03-01',
      '2026-03-31',
    );

    expect(report.sessionCount).toBe(1);
    expect(report.endedSessionCount).toBe(1);
    expect(report.courtExpenses).toBe(100_000);
    expect(report.shuttleExpenses).toBe(10_000);
    expect(report.extraExpenses).toBe(10_000);
    expect(report.grossExpenses).toBe(120_000);
    expect(report.discounts).toBe(10_000);
    expect(report.collectionDue).toBe(110_000);
    expect(report.collected).toBe(55_000);
    expect(report.outstanding).toBe(55_000);
    expect(report.cashDifference).toBe(-65_000);
  });

  it('includes active sessions with data but excludes empty placeholders', () => {
    const active = createSession('2026-03-10', false);
    active.players = [
      {
        id: 'player',
        name: 'Active player',
        skill: 5,
        isActive: true,
        paymentRole: 'regular',
        paid: false,
      },
    ];

    const report = buildFinanceReport([
      active,
      createSession('2026-03-10', false),
    ]);

    expect(report.sessionCount).toBe(1);
    expect(report.endedSessionCount).toBe(0);
    expect(report.openSessionCount).toBe(1);
  });
});

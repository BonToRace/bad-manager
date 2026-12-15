import { BadmintonSession } from '../types';
import { calculateSessionBill, BillSummary } from './billing';
import { computePlayerStats } from './matchmaking';

export interface FinanceReportSession {
  session: BadmintonSession;
  bill: BillSummary;
}

export interface FinanceReport {
  sessions: FinanceReportSession[];
  sessionCount: number;
  endedSessionCount: number;
  openSessionCount: number;
  courtExpenses: number;
  shuttleExpenses: number;
  extraExpenses: number;
  grossExpenses: number;
  discounts: number;
  collectionDue: number;
  collected: number;
  outstanding: number;
  cashDifference: number;
}

export type FinanceReportPeriod = 'week' | 'month' | 'all' | 'custom';

export interface FinanceReportDateRange {
  fromDate?: string;
  toDate?: string;
}

function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getFinanceReportDateRange(
  period: FinanceReportPeriod,
  referenceDate: Date,
  periodOffset = 0,
  customStartDate?: string,
  customEndDate?: string,
): FinanceReportDateRange {
  if (period === 'custom') {
    return { fromDate: customStartDate, toDate: customEndDate };
  }
  if (period === 'all') return {};

  if (period === 'week') {
    const from = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
    );
    from.setDate(
      from.getDate() - ((from.getDay() + 6) % 7) + periodOffset * 7,
    );
    const to = new Date(from);
    to.setDate(from.getDate() + 6);
    return {
      fromDate: toDateInputValue(from),
      toDate: toDateInputValue(to),
    };
  }

  const month = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + periodOffset,
    1,
  );
  return {
    fromDate: toDateInputValue(month),
    toDate: toDateInputValue(
      new Date(month.getFullYear(), month.getMonth() + 1, 0),
    ),
  };
}

export function buildFinanceReport(
  sessions: BadmintonSession[],
  fromDate?: string,
  toDate?: string,
): FinanceReport {
  const reportSessions = sessions.flatMap((session) => {
    if (
      (fromDate && session.date < fromDate) ||
      (toDate && session.date > toDate)
    ) {
      return [];
    }

    const stats = computePlayerStats(session.players, session.matches);
    const bill = calculateSessionBill(session, stats);
    const hasActivity =
      session.isArchived ||
      session.players.length > 0 ||
      session.matches.length > 0 ||
      bill.grossTotal > 0 ||
      bill.discountAmount > 0;

    return hasActivity ? [{ session, bill }] : [];
  });

  const totals = reportSessions.reduce(
    (result, { session, bill }) => {
      result.endedSessionCount += Number(Boolean(session.isArchived));
      result.openSessionCount += Number(!session.isArchived);
      result.courtExpenses += bill.courtFee;
      result.shuttleExpenses += bill.shuttleFee;
      result.extraExpenses += bill.extraFee;
      result.grossExpenses += bill.grossTotal;
      result.discounts += bill.discountAmount;
      result.collectionDue += bill.totalPlannedCollection;
      result.collected += bill.totalCollectedPaid;
      result.outstanding += bill.totalUnpaid;
      return result;
    },
    {
      endedSessionCount: 0,
      openSessionCount: 0,
      courtExpenses: 0,
      shuttleExpenses: 0,
      extraExpenses: 0,
      grossExpenses: 0,
      discounts: 0,
      collectionDue: 0,
      collected: 0,
      outstanding: 0,
    },
  );

  return {
    sessions: reportSessions,
    sessionCount: reportSessions.length,
    ...totals,
    cashDifference: totals.collected - totals.grossExpenses,
  };
}

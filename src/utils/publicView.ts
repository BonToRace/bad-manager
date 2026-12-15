import { BadmintonSession, PublicCourtMatch, PublicSessionView } from '../types';
import { calculateSessionBill } from './billing';
import { computePlayerStats } from './matchmaking';

export function buildPublicSessionView(
  session: BadmintonSession,
): PublicSessionView {
  const stats = computePlayerStats(session.players, session.matches);
  const bill = calculateSessionBill(session, stats);

  const nameMap = new Map<string, string>();
  for (const p of session.players) {
    nameMap.set(p.id, p.name);
  }

  const mapMatch = (m: BadmintonSession['matches'][number]): PublicCourtMatch => ({
    id: m.id,
    sequence: m.sequence,
    courtNumber: m.courtNumber,
    teamANames: m.teamA.map((id) => nameMap.get(id) ?? '?'),
    teamBNames: m.teamB.map((id) => nameMap.get(id) ?? '?'),
    scoreA: m.scoreA,
    scoreB: m.scoreB,
    status: m.status,
    finishedAt: m.finishedAt,
  });

  const playingMatches = session.matches
    .filter((m) => m.status === 'playing')
    .sort((a, b) => a.courtNumber - b.courtNumber)
    .map(mapMatch);

  const finishedMatches = session.matches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => b.sequence - a.sequence)
    .map(mapMatch);

  const plannedMatches = session.plannedMatches ?? [];
  const plannedPlayerIds = new Set(
    plannedMatches.flatMap((match) => [...match.teamA, ...match.teamB]),
  );
  const waitingQueue = session.players
    .filter(
      (p) =>
        p.isActive &&
        !stats[p.id]?.isCurrentlyPlaying &&
        !plannedPlayerIds.has(p.id),
    )
    .sort((a, b) => {
      const sa = stats[a.id];
      const sb = stats[b.id];
      if (sa.matchesPlayed !== sb.matchesPlayed) {
        return sa.matchesPlayed - sb.matchesPlayed;
      }
      return sa.lastPlayedSequence - sb.lastPlayedSequence;
    })
    .map((p) => ({
      id: p.id,
      name: p.name,
      matchesPlayed: stats[p.id]?.matchesPlayed ?? 0,
    }));

  return {
    sessionId: session.id,
    title: session.title,
    date: session.date,
    courtCount: session.courtCount,
    matchFormat: session.matchFormat,
    playingMatches,
    upcomingMatches: plannedMatches.map((match) => ({
      id: match.id,
      teamANames: match.teamA.map((id) => nameMap.get(id) ?? '?'),
      teamBNames: match.teamB.map((id) => nameMap.get(id) ?? '?'),
    })),
    finishedMatches,
    waitingQueue,
    billing: {
      courtFee: bill.courtFee,
      shuttleFee: bill.shuttleFee,
      shuttleCount: session.billing.shuttleCount,
      extraFee: bill.extraFee,
      discountAmount: bill.discountAmount,
      netTotal: bill.netTotal,
      totalCollectedPaid: bill.totalCollectedPaid,
      totalUnpaid: bill.totalUnpaid,
      bankNote: session.billing.bankNote,
      items: bill.items,
    },
  };
}

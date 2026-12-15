import { BadmintonSession, Match, Player, PlayerStats } from '../types';

export const MAX_PLANNED_MATCHES = 3;

export function computePlayerStats(
  players: Player[],
  matches: Match[],
): Record<string, PlayerStats> {
  const stats: Record<string, PlayerStats> = {};

  for (const player of players) {
    stats[player.id] = {
      playerId: player.id,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      lastPlayedSequence: -1,
      isCurrentlyPlaying: false,
    };
  }

  for (const match of matches) {
    const allInMatch = [...match.teamA, ...match.teamB];
    const hasScore = match.scoreA > 0 || match.scoreB > 0;

    for (const id of allInMatch) {
      if (!stats[id]) continue;
      stats[id].matchesPlayed += 1;
      if (match.sequence > stats[id].lastPlayedSequence) {
        stats[id].lastPlayedSequence = match.sequence;
      }
      if (match.status === 'playing') {
        stats[id].isCurrentlyPlaying = true;
      }
    }

    if (match.status === 'finished' && hasScore) {
      const aWon = match.scoreA > match.scoreB;
      const bWon = match.scoreB > match.scoreA;
      const isDraw = match.scoreA === match.scoreB;

      for (const id of match.teamA) {
        if (!stats[id]) continue;
        stats[id].pointsFor += match.scoreA;
        stats[id].pointsAgainst += match.scoreB;
        if (aWon) stats[id].wins += 1;
        else if (bWon) stats[id].losses += 1;
        else if (isDraw) stats[id].draws += 1;
      }

      for (const id of match.teamB) {
        if (!stats[id]) continue;
        stats[id].pointsFor += match.scoreB;
        stats[id].pointsAgainst += match.scoreA;
        if (bWon) stats[id].wins += 1;
        else if (aWon) stats[id].losses += 1;
        else if (isDraw) stats[id].draws += 1;
      }
    }
  }

  return stats;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function groupKey(ids: string[]): string {
  return [...ids].sort().join('|');
}

interface HistoryMaps {
  partnerCounts: Map<string, number>;
  opponentCounts: Map<string, number>;
  groupCounts: Map<string, number>;
  lastPartnerOf: Map<string, string>;
}

function buildHistoryMaps(matches: Match[]): HistoryMaps {
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();
  const groupCounts = new Map<string, number>();
  const lastPartnerOf = new Map<string, string>();

  const sorted = [...matches].sort((a, b) => a.sequence - b.sequence);

  for (const m of sorted) {
    const allIds = [...m.teamA, ...m.teamB];
    const gk = groupKey(allIds);
    groupCounts.set(gk, (groupCounts.get(gk) ?? 0) + 1);

    if (m.teamA.length === 2) {
      const kA = pairKey(m.teamA[0], m.teamA[1]);
      partnerCounts.set(kA, (partnerCounts.get(kA) ?? 0) + 1);
      lastPartnerOf.set(m.teamA[0], m.teamA[1]);
      lastPartnerOf.set(m.teamA[1], m.teamA[0]);
    }
    if (m.teamB.length === 2) {
      const kB = pairKey(m.teamB[0], m.teamB[1]);
      partnerCounts.set(kB, (partnerCounts.get(kB) ?? 0) + 1);
      lastPartnerOf.set(m.teamB[0], m.teamB[1]);
      lastPartnerOf.set(m.teamB[1], m.teamB[0]);
    }

    for (const a of m.teamA) {
      for (const b of m.teamB) {
        const ko = pairKey(a, b);
        opponentCounts.set(ko, (opponentCounts.get(ko) ?? 0) + 1);
      }
    }
  }

  return { partnerCounts, opponentCounts, groupCounts, lastPartnerOf };
}

export interface SuggestedLineup {
  courtNumber: number;
  teamA: string[];
  teamB: string[];
  skillA: number;
  skillB: number;
  cost: number;
}

function combinations<T>(arr: T[], k: number): T[][] {
  const result: T[][] = [];
  function backtrack(start: number, current: T[]) {
    if (current.length === k) {
      result.push([...current]);
      return;
    }
    for (let i = start; i <= arr.length - (k - current.length); i++) {
      current.push(arr[i]);
      backtrack(i + 1, current);
      current.pop();
    }
  }
  backtrack(0, []);
  return result;
}

export function suggestMatchForCourt(
  session: BadmintonSession,
  courtNumber: number,
  extraBusyIds: Set<string> = new Set(),
  extraMatchesOffset = 0,
): SuggestedLineup | null {
  const needed = session.matchFormat === 'singles' ? 2 : 4;
  const stats = computePlayerStats(session.players, session.matches);

  const available = session.players.filter(
    (p) =>
      p.isActive &&
      !stats[p.id]?.isCurrentlyPlaying &&
      !extraBusyIds.has(p.id),
  );

  if (available.length < needed) return null;

  const maxSeq = session.matches.reduce(
    (max, m) => Math.max(max, m.sequence),
    0,
  );
  const history = buildHistoryMaps(session.matches);

  const minMatches = Math.min(
    ...available.map((p) => stats[p.id].matchesPlayed),
  );

  // Sắp xếp ưu tiên người ít trận nhất & nghỉ lâu nhất để tạo tập ứng viên
  const ranked = [...available].sort((a, b) => {
    const sa = stats[a.id];
    const sb = stats[b.id];
    if (sa.matchesPlayed !== sb.matchesPlayed) {
      return sa.matchesPlayed - sb.matchesPlayed;
    }
    if (sa.lastPlayedSequence !== sb.lastPlayedSequence) {
      return sa.lastPlayedSequence - sb.lastPlayedSequence;
    }
    return Math.random() - 0.5;
  });

  // Giữ tất cả người ở mức trận thấp nhất (tối đa 12 người để tổ hợp luôn mượt)
  const poolSize = Math.min(
    ranked.length,
    needed === 4 ? 10 : 8,
  );
  const pool = ranked.slice(0, poolSize);

  const groups = combinations(pool, needed);
  let best: SuggestedLineup | null = null;

  for (const group of groups) {
    // 1. Chi phí công bằng số trận (quan trọng nhất)
    let fairnessCost = 0;
    for (const p of group) {
      const st = stats[p.id];
      const matchDiff = st.matchesPlayed - minMatches;
      fairnessCost += matchDiff * 100_000;

      // Tránh đánh liền 2 trận liên tiếp khi có người khác đã nghỉ
      if (maxSeq > 0 && st.lastPlayedSequence === maxSeq) {
        fairnessCost += 2_800;
      }

      // Thưởng cho người đã nghỉ lâu
      const roundsRested =
        st.lastPlayedSequence === -1
          ? 6
          : Math.max(0, maxSeq - st.lastPlayedSequence);
      fairnessCost -= Math.min(5, roundsRested) * 450;
    }

    // 2. Tránh trùng lặp đúng 4 người cũ
    const gk = groupKey(group.map((p) => p.id));
    const groupRepeat = history.groupCounts.get(gk) ?? 0;
    fairnessCost += groupRepeat * 2_200;

    // 3. Chênh lệch trình độ trong nhóm (cho chế độ Cùng trình độ)
    const skills = group.map((p) => p.skill);
    const skillSpread = Math.max(...skills) - Math.min(...skills);
    if (session.matchmakingMode === 'skill_tier') {
      fairnessCost += skillSpread * 900;
    }

    // 4. Đánh giá các cách chia đội
    const splits: Array<[Player[], Player[]]> =
      needed === 2
        ? [[[group[0]], [group[1]]]]
        : [
            [
              [group[0], group[1]],
              [group[2], group[3]],
            ],
            [
              [group[0], group[2]],
              [group[1], group[3]],
            ],
            [
              [group[0], group[3]],
              [group[1], group[2]],
            ],
          ];

    for (const [teamA, teamB] of splits) {
      let splitCost = fairnessCost;

      // Trùng đồng đội
      if (teamA.length === 2) {
        const kA = pairKey(teamA[0].id, teamA[1].id);
        splitCost += (history.partnerCounts.get(kA) ?? 0) * 1_600;
        if (history.lastPartnerOf.get(teamA[0].id) === teamA[1].id) {
          splitCost += 2_500;
        }
      }
      if (teamB.length === 2) {
        const kB = pairKey(teamB[0].id, teamB[1].id);
        splitCost += (history.partnerCounts.get(kB) ?? 0) * 1_600;
        if (history.lastPartnerOf.get(teamB[0].id) === teamB[1].id) {
          splitCost += 2_500;
        }
      }

      // Trùng đối thủ
      for (const a of teamA) {
        for (const b of teamB) {
          const ko = pairKey(a.id, b.id);
          splitCost += (history.opponentCounts.get(ko) ?? 0) * 350;
        }
      }

      // Cân bằng trình độ giữa 2 đội
      const skillA = teamA.reduce((s, p) => s + p.skill, 0);
      const skillB = teamB.reduce((s, p) => s + p.skill, 0);
      const teamDiff = Math.abs(skillA - skillB);

      if (
        session.matchmakingMode === 'balanced_teams' ||
        session.matchmakingMode === 'skill_tier'
      ) {
        splitCost += teamDiff * 750;
      }
      if (
        session.matchmakingMode === 'balanced_teams' &&
        teamA.length === 2 &&
        teamB.length === 2 &&
        group.filter((p) => p.gender === 'M').length === 2 &&
        group.filter((p) => p.gender === 'F').length === 2 &&
        (!teamA.some((p) => p.gender === 'M') ||
          !teamA.some((p) => p.gender === 'F'))
      ) {
        splitCost += 15_000;
      }
      // fair_mix: ghép tự do không xét trình độ, chỉ ưu tiên số trận đều & đổi cặp

      // Nhiễu nhỏ để tạo đa dạng khi bấm xáo lại
      splitCost += Math.random() * (8 + extraMatchesOffset);

      if (!best || splitCost < best.cost) {
        best = {
          courtNumber,
          teamA: teamA.map((p) => p.id),
          teamB: teamB.map((p) => p.id),
          skillA,
          skillB,
          cost: splitCost,
        };
      }
    }
  }

  return best;
}

export function getFreeCourts(session: BadmintonSession): number[] {
  const occupied = new Set(
    session.matches
      .filter((m) => m.status === 'playing')
      .map((m) => m.courtNumber),
  );
  const free: number[] = [];
  for (let c = 1; c <= session.courtCount; c++) {
    if (!occupied.has(c)) free.push(c);
  }
  return free;
}

export function suggestAllFreeCourts(
  session: BadmintonSession,
  extraBusyIds: Set<string> = new Set(),
): SuggestedLineup[] {
  const freeCourts = getFreeCourts(session);
  const suggestions: SuggestedLineup[] = [];
  const busyIds = new Set(extraBusyIds);

  for (const court of freeCourts) {
    const suggestion = suggestMatchForCourt(
      session,
      court,
      busyIds,
      suggestions.length,
    );
    if (!suggestion) break;
    for (const id of [...suggestion.teamA, ...suggestion.teamB]) {
      busyIds.add(id);
    }
    suggestions.push(suggestion);
  }

  return suggestions;
}

export function suggestPlannedMatches(
  session: BadmintonSession,
  count = MAX_PLANNED_MATCHES,
): SuggestedLineup[] {
  const existing = session.plannedMatches ?? [];
  const availableSlots = Math.max(
    0,
    Math.min(count, MAX_PLANNED_MATCHES - existing.length),
  );
  const busyIds = new Set(existing.flatMap((match) => [...match.teamA, ...match.teamB]));
  const courtNumber = getFreeCourts(session)[0] ?? 1;
  const suggestions: SuggestedLineup[] = [];

  for (let index = 0; index < availableSlots; index += 1) {
    const suggestion = suggestMatchForCourt(
      session,
      courtNumber,
      busyIds,
      existing.length + index,
    );
    if (!suggestion) break;
    for (const id of [...suggestion.teamA, ...suggestion.teamB]) {
      busyIds.add(id);
    }
    suggestions.push(suggestion);
  }

  return suggestions;
}

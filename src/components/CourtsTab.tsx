import React, { useMemo, useState } from 'react';
import {
  Shuffle,
  Play,
  CheckCircle2,
  XCircle,
  Users,
  Sparkles,
  UserPlus,
  PauseCircle,
  PlayCircle,
  ArrowLeftRight,
  SlidersHorizontal,
  History,
  Archive,
  ClipboardList,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  BadmintonSession,
  Match,
  MatchmakingMode,
  Player,
  PlannedMatch,
  PlayerStats,
} from '../types';
import {
  getFreeCourts,
  MAX_PLANNED_MATCHES,
  suggestAllFreeCourts,
  suggestMatchForCourt,
  suggestPlannedMatches,
} from '../utils/matchmaking';
import { generateId } from '../utils/storage';

interface CourtsTabProps {
  session: BadmintonSession;
  stats: Record<string, PlayerStats>;
  onUpdateSession: (updater: (prev: BadmintonSession) => BadmintonSession) => void;
  onStartMatches: (
    lineups: Array<{
      courtNumber: number;
      teamA: string[];
      teamB: string[];
      plannedMatchId?: string;
    }>,
  ) => void;
  onFinishMatch: (matchId: string) => void;
  onCancelMatch: (matchId: string) => void;
  onUpdateScore: (matchId: string, side: 'A' | 'B', value: number) => void;
  onSwapMatchPlayers: (
    matchId: string,
    teamA: string[],
    teamB: string[],
  ) => void;
  onGoToPlayersTab: () => void;
  onNotify: (msg: string) => void;
  onSaveWaveAndNew: (nextTitle: string, carryOverPlayers: boolean) => void;
  onEndSession: () => void;
}

const MODE_OPTIONS: Array<{ value: MatchmakingMode; label: string; desc: string }> = [
  {
    value: 'fair_mix',
    label: 'Ghép tự do (Đều trận)',
    desc: 'Ghép ngẫu nhiên không xét trình độ, vẫn đảm bảo đều số trận & đổi cặp liên tục',
  },
  {
    value: 'balanced_teams',
    label: 'Theo trình · Kèo cân',
    desc: 'Cân tổng trình độ và ưu tiên mỗi đội có 1 nam + 1 nữ khi đủ dữ liệu giới tính',
  },
  {
    value: 'skill_tier',
    label: 'Theo trình · Cùng trình',
    desc: 'Số trận bằng nhau + ưu tiên xếp người ngang trình vào cùng sân',
  },
];

export const CourtsTab: React.FC<CourtsTabProps> = ({
  session,
  stats,
  onUpdateSession,
  onStartMatches,
  onFinishMatch,
  onCancelMatch,
  onUpdateScore,
  onSwapMatchPlayers,
  onGoToPlayersTab,
  onNotify,
  onSaveWaveAndNew,
  onEndSession,
}) => {
  const [showSaveWaveModal, setShowSaveWaveModal] = useState(false);
  const [nextWaveTitle, setNextWaveTitle] = useState('');
  const [carryOverNext, setCarryOverNext] = useState(true);
  const [swapTarget, setSwapTarget] = useState<{
    matchId: string;
    playerId: string;
  } | null>(null);

  const [manualCourt, setManualCourt] = useState<number | null>(null);
  const [manualTeamA, setManualTeamA] = useState<string[]>([]);
  const [manualTeamB, setManualTeamB] = useState<string[]>([]);
  const [editingPlannedId, setEditingPlannedId] = useState<string | null>(null);

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of session.players) map.set(p.id, p);
    return map;
  }, [session.players]);

  const neededPerCourt = session.matchFormat === 'singles' ? 2 : 4;
  const plannedMatches = session.plannedMatches ?? [];
  const plannedPlayerIds = new Set(
    plannedMatches.flatMap((match) => [...match.teamA, ...match.teamB]),
  );
  const activePlayers = session.players.filter((p) => p.isActive);
  const playingMatches = session.matches.filter((m) => m.status === 'playing');
  const freeCourts = getFreeCourts(session);

  const waitingPlayers = useMemo(() => {
    return activePlayers
      .filter(
        (p) =>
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
      });
  }, [activePlayers, stats, session.plannedMatches]);

  const restingPlayers = session.players.filter((p) => !p.isActive);
  const finishedMatches = useMemo(() => {
    return [...session.matches]
      .filter((m) => m.status === 'finished')
      .sort((a, b) => b.sequence - a.sequence);
  }, [session.matches]);

  const formatTime = (ts?: number) => {
    if (!ts) return '';
    return new Date(ts).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleAutoAll = () => {
    const suggestions = suggestAllFreeCourts(session, plannedPlayerIds);
    if (suggestions.length > 0) {
      onStartMatches(
        suggestions.map((s) => ({
          courtNumber: s.courtNumber,
          teamA: s.teamA,
          teamB: s.teamB,
        })),
      );
    }
  };

  const handleAutoSingleCourt = (courtNumber: number) => {
    const suggestion = suggestMatchForCourt(
      session,
      courtNumber,
      plannedPlayerIds,
    );
    if (suggestion) {
      onStartMatches([
        {
          courtNumber: suggestion.courtNumber,
          teamA: suggestion.teamA,
          teamB: suggestion.teamB,
        },
      ]);
    }
  };

  const handleRerollCourt = (match: Match) => {
    // Tạm bỏ trận đang đánh để tính lại gợi ý mới cho sân này
    const tempSession: BadmintonSession = {
      ...session,
      matches: session.matches.filter((m) => m.id !== match.id),
    };
    const suggestion = suggestMatchForCourt(
      tempSession,
      match.courtNumber,
      new Set(),
      Math.floor(Math.random() * 12) + 5,
    );
    if (suggestion) {
      onSwapMatchPlayers(match.id, suggestion.teamA, suggestion.teamB);
    }
  };

  const togglePlayerActive = (playerId: string) => {
    const willInvalidatePlan = plannedMatches.some(
      (match) => [...match.teamA, ...match.teamB].includes(playerId),
    );
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, isActive: !p.isActive } : p,
      ),
      plannedMatches: (prev.plannedMatches ?? []).filter(
        (match) =>
          ![...match.teamA, ...match.teamB].includes(playerId),
      ),
    }));
    if (willInvalidatePlan) {
      onNotify('Đã bỏ trận dự kiến có người chơi vừa tạm nghỉ');
    }
  };

  const openManualModal = (courtNumber: number) => {
    setEditingPlannedId(null);
    setManualCourt(courtNumber);
    setManualTeamA([]);
    setManualTeamB([]);
  };

  const openPlannedEdit = (match: PlannedMatch) => {
    setManualCourt(null);
    setEditingPlannedId(match.id);
    setManualTeamA([...match.teamA]);
    setManualTeamB([...match.teamB]);
  };

  const closeManualModal = () => {
    setManualCourt(null);
    setEditingPlannedId(null);
  };

  const assignManualPlayer = (playerId: string) => {
    const perTeam = session.matchFormat === 'singles' ? 1 : 2;
    if (manualTeamA.includes(playerId)) {
      setManualTeamA((prev) => prev.filter((id) => id !== playerId));
      return;
    }
    if (manualTeamB.includes(playerId)) {
      setManualTeamB((prev) => prev.filter((id) => id !== playerId));
      return;
    }
    if (manualTeamA.length < perTeam) {
      setManualTeamA((prev) => [...prev, playerId]);
    } else if (manualTeamB.length < perTeam) {
      setManualTeamB((prev) => [...prev, playerId]);
    }
  };

  const confirmManualMatch = () => {
    const perTeam = session.matchFormat === 'singles' ? 1 : 2;
    if (manualTeamA.length !== perTeam || manualTeamB.length !== perTeam) return;
    if (editingPlannedId) {
      onUpdateSession((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        plannedMatches: (prev.plannedMatches ?? []).map((match) =>
          match.id === editingPlannedId
            ? { ...match, teamA: manualTeamA, teamB: manualTeamB }
            : match,
        ),
      }));
      closeManualModal();
      onNotify('Đã cập nhật trận dự kiến');
      return;
    }
    if (manualCourt === null) return;
    onStartMatches([
      {
        courtNumber: manualCourt,
        teamA: manualTeamA,
        teamB: manualTeamB,
      },
    ]);
    closeManualModal();
  };

  const addPlannedMatches = () => {
    const suggestions = suggestPlannedMatches(session);
    if (suggestions.length === 0) {
      onNotify(
        `Cần thêm ít nhất ${neededPerCourt} người chưa có trong trận dự kiến hoặc đang thi đấu`,
      );
      return;
    }
    const newMatches: PlannedMatch[] = suggestions.map((suggestion) => ({
      id: generateId(),
      teamA: suggestion.teamA,
      teamB: suggestion.teamB,
    }));
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      plannedMatches: [...(prev.plannedMatches ?? []), ...newMatches].slice(
        0,
        MAX_PLANNED_MATCHES,
      ),
    }));
    onNotify(`Đã tạo ${newMatches.length} trận dự kiến`);
  };

  const removePlannedMatch = (matchId: string) => {
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      plannedMatches: (prev.plannedMatches ?? []).filter(
        (match) => match.id !== matchId,
      ),
    }));
  };

  const reservedByOtherPlans = new Set(
    plannedMatches
      .filter((match) => match.id !== editingPlannedId)
      .flatMap((match) => [...match.teamA, ...match.teamB]),
  );
  const manualAvailablePlayers = activePlayers.filter(
    (player) =>
      !stats[player.id]?.isCurrentlyPlaying &&
      (!reservedByOtherPlans.has(player.id) ||
        manualTeamA.includes(player.id) ||
        manualTeamB.includes(player.id)),
  );

  const activeModeInfo = MODE_OPTIONS.find(
    (m) => m.value === session.matchmakingMode,
  );

  const maxPlayingCourt = playingMatches.reduce(
    (max, m) => Math.max(max, m.courtNumber),
    0,
  );

  const handleSetCourtCount = (rawValue: number) => {
    const next = Math.max(1, Math.min(20, Math.round(rawValue || 1)));
    if (next < maxPlayingCourt) {
      onNotify(`Sân ${maxPlayingCourt} đang thi đấu, hãy kết thúc trận trước khi giảm số sân`);
      return;
    }
    onUpdateSession((prev) => ({
      ...prev,
      courtCount: next,
      updatedAt: Date.now(),
    }));
  };

  // Tìm trận đang chỉnh sửa hoán đổi
  const swappingMatch = swapTarget
    ? session.matches.find((m) => m.id === swapTarget.matchId)
    : undefined;

  return (
    <>
      {session.isArchived && (
        <div className="card" role="status" style={{ marginBottom: 14 }}>
          Buổi này đã kết thúc. Bạn đang xem dữ liệu đã khóa và không thể chỉnh sửa.
        </div>
      )}
      <fieldset
        className="list-stack"
        disabled={session.isArchived}
        style={{ border: 0, gap: 14, margin: 0, minWidth: 0, padding: 0 }}
      >
      {/* Thiết lập trước trận: Số sân, thể thức & chế độ ghép */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <SlidersHorizontal size={16} color="var(--primary)" />
            Thiết lập ghép trận
          </h2>
          <div className="segmented" style={{ width: 'auto' }}>
            <button
              type="button"
              disabled={plannedMatches.length > 0}
              title={plannedMatches.length > 0 ? 'Xóa trận dự kiến trước khi đổi thể thức' : undefined}
              className={`segmented-btn ${session.matchFormat === 'doubles' ? 'active' : ''}`}
              onClick={() =>
                onUpdateSession((prev) => ({
                  ...prev,
                  matchFormat: 'doubles',
                  updatedAt: Date.now(),
                }))
              }
            >
              Đôi 2v2
            </button>
            <button
              type="button"
              disabled={plannedMatches.length > 0}
              title={plannedMatches.length > 0 ? 'Xóa trận dự kiến trước khi đổi thể thức' : undefined}
              className={`segmented-btn ${session.matchFormat === 'singles' ? 'active' : ''}`}
              onClick={() =>
                onUpdateSession((prev) => ({
                  ...prev,
                  matchFormat: 'singles',
                  updatedAt: Date.now(),
                }))
              }
            >
              Đơn 1v1
            </button>
          </div>
        </div>

        {/* Nhập số sân linh động trước khi ghép trận */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '8px 10px',
            marginBottom: 10,
            borderRadius: 10,
            background: 'var(--surface-alt)',
            border: '1px solid var(--border)',
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Số sân sử dụng</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Tự động lưu cho buổi & lần mở sau
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={session.courtCount <= Math.max(1, maxPlayingCourt)}
              onClick={() => handleSetCourtCount(session.courtCount - 1)}
              aria-label="Giảm số sân"
            >
              −
            </button>
            <input
              className="input tabular-nums"
              type="number"
              min={Math.max(1, maxPlayingCourt)}
              max={20}
              value={session.courtCount}
              onChange={(e) => handleSetCourtCount(Number(e.target.value))}
              aria-label="Số sân"
              style={{
                width: 56,
                padding: '6px 8px',
                textAlign: 'center',
                fontWeight: 700,
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={session.courtCount >= 20}
              onClick={() => handleSetCourtCount(session.courtCount + 1)}
              aria-label="Tăng số sân"
            >
              +
            </button>
          </div>
        </div>

        <div className="field-label">Kiểu ghép đôi</div>
        <div className="chip-row">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`chip ${session.matchmakingMode === opt.value ? 'active' : ''}`}
              onClick={() =>
                onUpdateSession((prev) => ({
                  ...prev,
                  matchmakingMode: opt.value,
                  updatedAt: Date.now(),
                }))
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
        {activeModeInfo && (
          <div
            style={{
              fontSize: 12,
              color: 'var(--text-muted)',
              marginTop: 7,
            }}
          >
            {activeModeInfo.desc}
          </div>
        )}

        {/* Nút ghép nhanh */}
        <div style={{ marginTop: 12 }}>
          {session.players.length < neededPerCourt ? (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={onGoToPlayersTab}
            >
              <UserPlus size={17} />
              Thêm người chơi để bắt đầu (cần tối thiểu {neededPerCourt} người)
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={
                freeCourts.length === 0 ||
                waitingPlayers.length < neededPerCourt
              }
              onClick={handleAutoAll}
            >
              <Sparkles size={17} />
              {freeCourts.length === 0
                ? 'Tất cả sân đều đang thi đấu'
                : waitingPlayers.length < neededPerCourt
                  ? `Còn ${waitingPlayers.length} người chờ (cần ${neededPerCourt})`
                  : freeCourts.length > 1
                    ? `Ghép tự động ${Math.min(
                        freeCourts.length,
                        Math.floor(waitingPlayers.length / neededPerCourt),
                      )} sân trống`
                    : `Ghép trận Sân ${freeCourts[0]}`}
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <ClipboardList size={16} color="var(--primary)" />
            Trận dự kiến ({plannedMatches.length}/{MAX_PLANNED_MATCHES})
          </h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={plannedMatches.length >= MAX_PLANNED_MATCHES}
            onClick={addPlannedMatches}
          >
            <Sparkles size={14} />
            Tạo trận chờ
          </button>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-muted)' }}>
          Xếp trước tối đa 3 trận. Người đã được xếp sẽ tạm ẩn khỏi hàng chờ; bạn có thể chỉnh đội trước khi đưa vào sân.
        </p>
        {plannedMatches.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Chưa có trận nào được xếp trước.
          </p>
        ) : (
          <div className="list-stack">
            {plannedMatches.map((match, index) => (
              <div key={match.id} className="player-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 3 }}>
                    Trận chờ #{index + 1}
                  </div>
                  <div style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
                    <strong>
                      {match.teamA.map((id) => playerMap.get(id)?.name ?? '?').join(' & ')}
                    </strong>
                    <span style={{ margin: '0 6px', color: 'var(--text-muted)' }}>vs</span>
                    <strong>
                      {match.teamB.map((id) => playerMap.get(id)?.name ?? '?').join(' & ')}
                    </strong>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openPlannedEdit(match)}
                    title="Chỉnh đội"
                  >
                    <Pencil size={14} />
                    Sửa
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={freeCourts.length === 0}
                    onClick={() =>
                      onStartMatches([
                        {
                          courtNumber: freeCourts[0],
                          teamA: match.teamA,
                          teamB: match.teamB,
                          plannedMatchId: match.id,
                        },
                      ])
                    }
                    title={freeCourts.length === 0 ? 'Chưa có sân trống' : 'Đưa trận vào sân trống'}
                  >
                    <Play size={14} />
                    Vào sân
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => removePlannedMatch(match.id)}
                    title="Xóa trận dự kiến"
                    aria-label={`Xóa trận chờ ${index + 1}`}
                  >
                    <Trash2 size={15} color="var(--danger)" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Danh sách các sân */}
      {Array.from({ length: session.courtCount }, (_, idx) => idx + 1).map(
        (courtNum) => {
          const match = playingMatches.find((m) => m.courtNumber === courtNum);

          if (!match) {
            return (
              <div key={courtNum} className="court-card empty">
                <div className="court-top">
                  <span className="court-label" style={{ color: 'var(--primary-dark)' }}>
                    Sân {courtNum} · Đang trống
                  </span>
                  <span className="badge badge-gray">
                    {waitingPlayers.length} đang chờ
                  </span>
                </div>
                <div className="grid-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={waitingPlayers.length < neededPerCourt}
                    onClick={() => handleAutoSingleCourt(courtNum)}
                  >
                    <Play size={15} />
                    Ghép tự động
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={waitingPlayers.length < neededPerCourt}
                    onClick={() => openManualModal(courtNum)}
                  >
                    <Users size={15} />
                    Chọn tay
                  </button>
                </div>
              </div>
            );
          }

          const skillA = match.teamA.reduce(
            (s, id) => s + (playerMap.get(id)?.skill ?? 5),
            0,
          );
          const skillB = match.teamB.reduce(
            (s, id) => s + (playerMap.get(id)?.skill ?? 5),
            0,
          );

          return (
            <div key={courtNum} className="court-card">
              <div className="court-top">
                <span className="court-label">
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#bef264',
                      display: 'inline-block',
                    }}
                  />
                  Sân {courtNum} · Trận #{match.sequence}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    background: 'rgba(255,255,255,0.16)',
                    padding: '2px 8px',
                    borderRadius: 999,
                    fontWeight: 600,
                  }}
                >
                  Chạm tên để đổi người
                </span>
              </div>

              <div className="court-arena">
                {/* Team A */}
                <div className="team-box">
                  <div className="team-header">
                    <span>Đội A</span>
                    <span>Trình {skillA}</span>
                  </div>
                  {match.teamA.map((id) => {
                    const p = playerMap.get(id);
                    const st = stats[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        className="court-player-pill"
                        onClick={() =>
                          setSwapTarget({ matchId: match.id, playerId: id })
                        }
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p?.name ?? '?'}
                        </span>
                        <span className="court-player-meta">
                          {p?.skill ?? 5} · {st?.matchesPlayed ?? 0}T
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="vs-divider">
                  <span>VS</span>
                </div>

                {/* Team B */}
                <div className="team-box">
                  <div className="team-header">
                    <span>Đội B</span>
                    <span>Trình {skillB}</span>
                  </div>
                  {match.teamB.map((id) => {
                    const p = playerMap.get(id);
                    const st = stats[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        className="court-player-pill"
                        onClick={() =>
                          setSwapTarget({ matchId: match.id, playerId: id })
                        }
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p?.name ?? '?'}
                        </span>
                        <span className="court-player-meta">
                          {p?.skill ?? 5} · {st?.matchesPlayed ?? 0}T
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tỷ số */}
              <div className="scoreboard-row">
                <div className="score-control">
                  <button
                    type="button"
                    className="score-btn"
                    onClick={() =>
                      onUpdateScore(match.id, 'A', Math.max(0, match.scoreA - 1))
                    }
                    aria-label="Giảm điểm đội A"
                  >
                    −
                  </button>
                  <span className="score-value">{match.scoreA}</span>
                  <button
                    type="button"
                    className="score-btn plus"
                    onClick={() => onUpdateScore(match.id, 'A', match.scoreA + 1)}
                    aria-label="Tăng điểm đội A"
                  >
                    +
                  </button>
                </div>

                <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.85 }}>
                  TỶ SỐ
                </span>

                <div className="score-control">
                  <button
                    type="button"
                    className="score-btn"
                    onClick={() =>
                      onUpdateScore(match.id, 'B', Math.max(0, match.scoreB - 1))
                    }
                    aria-label="Giảm điểm đội B"
                  >
                    −
                  </button>
                  <span className="score-value">{match.scoreB}</span>
                  <button
                    type="button"
                    className="score-btn plus"
                    onClick={() => onUpdateScore(match.id, 'B', match.scoreB + 1)}
                    aria-label="Tăng điểm đội B"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="court-actions">
                <button
                  type="button"
                  className="btn btn-accent btn-sm"
                  style={{ flex: 2 }}
                  onClick={() => onFinishMatch(match.id)}
                >
                  <CheckCircle2 size={15} />
                  Kết thúc trận
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    flex: 1,
                    background: 'rgba(255,255,255,0.16)',
                    color: '#fff',
                  }}
                  onClick={() => handleRerollCourt(match)}
                  title="Gợi ý ghép lại cặp khác"
                >
                  <Shuffle size={15} />
                  Xáo lại
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    background: 'rgba(220, 38, 38, 0.25)',
                    color: '#fecaca',
                  }}
                  onClick={() => onCancelMatch(match.id)}
                  title="Hủy trận và không lưu kết quả"
                >
                  <XCircle size={15} />
                  Hủy · Không lưu
                </button>
              </div>
            </div>
          );
        },
      )}

      {/* Hàng chờ công bằng */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Users size={16} color="var(--primary)" />
            Hàng chờ lượt tiếp theo ({waitingPlayers.length})
          </h3>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Ưu tiên ít trận & nghỉ lâu
          </span>
        </div>

        {waitingPlayers.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Không có người đang ngồi chờ.
          </p>
        ) : (
          <div className="list-stack">
            {waitingPlayers.map((p, index) => {
              const st = stats[p.id];
              const isNextUp = index < neededPerCourt;
              return (
                <div
                  key={p.id}
                  className="player-row"
                  style={
                    isNextUp
                      ? {
                          borderColor: '#a7f3d0',
                          background: '#ecfdf5',
                        }
                      : undefined
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <span
                      className={`badge ${isNextUp ? 'badge-green' : 'badge-gray'}`}
                    >
                      #{index + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 14,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {p.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Đã đánh <strong>{st?.matchesPlayed ?? 0}</strong> trận ·
                        Trình {p.skill}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => togglePlayerActive(p.id)}
                    title="Đánh dấu tạm nghỉ"
                  >
                    <PauseCircle size={16} />
                    Tạm nghỉ
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {restingPlayers.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: 6,
              }}
            >
              Đang tạm nghỉ / Về sớm ({restingPlayers.length})
            </div>
            <div className="chip-row">
              {restingPlayers.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="chip"
                  onClick={() => togglePlayerActive(p.id)}
                >
                  <PlayCircle size={14} color="var(--primary)" />
                  {p.name} ({stats[p.id]?.matchesPlayed ?? 0}T)
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lịch sử các trận đã đấu trong đợt này */}
      {finishedMatches.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <History size={16} color="var(--primary)" />
              Lịch sử trận đợt này ({finishedMatches.length})
            </h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                if (playingMatches.length > 0) {
                  onNotify('Hãy kết thúc các trận đang đánh trước khi chốt đợt');
                  return;
                }
                setNextWaveTitle('');
                setCarryOverNext(true);
                setShowSaveWaveModal(true);
              }}
            >
              <Archive size={14} />
              Lưu đợt & Mở đợt mới
            </button>
          </div>

          <div className="list-stack">
            {finishedMatches.map((m) => {
              const teamANames = m.teamA
                .map((id) => playerMap.get(id)?.name ?? '?')
                .join(' & ');
              const teamBNames = m.teamB
                .map((id) => playerMap.get(id)?.name ?? '?')
                .join(' & ');
              const aWon = m.scoreA > m.scoreB;
              const bWon = m.scoreB > m.scoreA;
              return (
                <div key={m.id} className="player-row">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        marginBottom: 2,
                      }}
                    >
                      Trận #{m.sequence} · Sân {m.courtNumber}
                      {m.finishedAt ? ` · ${formatTime(m.finishedAt)}` : ''}
                    </div>
                    <div style={{ fontSize: 13 }}>
                      <span style={{ fontWeight: aWon ? 800 : 600 }}>
                        {teamANames}
                      </span>{' '}
                      <strong
                        className="tabular-nums"
                        style={{
                          padding: '1px 6px',
                          borderRadius: 6,
                          background: 'var(--primary-soft)',
                          color: 'var(--primary-dark)',
                          margin: '0 4px',
                        }}
                      >
                        {m.scoreA} - {m.scoreB}
                      </strong>{' '}
                      <span style={{ fontWeight: bWon ? 800 : 600 }}>
                        {teamBNames}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={() => onCancelMatch(m.id)}
                    title="Xóa trận khỏi lịch sử, thống kê và chia tiền"
                    aria-label={`Xóa Trận ${m.sequence}, không lưu kết quả`}
                  >
                    <Trash2 size={15} />
                    Xóa trận
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Archive size={16} color="var(--text-muted)" />
            Kết thúc buổi đánh
          </h3>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)' }}>
          Trước khi kết thúc, kiểm tra tab Chia tiền và hoàn tất hoặc hủy các trận còn đang chơi. Tiền và trạng thái thu được tự lưu. Khi xác nhận, buổi sẽ bị khóa; bạn chỉ có thể xem hoặc xóa thủ công trong Lịch sử.
        </p>
        <button
          type="button"
          className="btn btn-danger-soft btn-block"
          onClick={onEndSession}
        >
          <Archive size={15} />
          Kết thúc buổi & làm mới màn hình khách
        </button>
      </div>

      {/* Modal lưu đợt chơi & mở đợt mới */}
      {showSaveWaveModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowSaveWaveModal(false)}
        >
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              onSaveWaveAndNew(nextWaveTitle, carryOverNext);
              setShowSaveWaveModal(false);
            }}
          >
            <div className="card-header">
              <h3 className="card-title">
                <Archive size={17} color="var(--primary)" />
                Lưu lịch sử đợt chơi & Mở đợt mới
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowSaveWaveModal(false)}
              >
                Hủy
              </button>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
              Đợt <strong>{session.title}</strong> ({finishedMatches.length} trận) sẽ được lưu vào tab <strong>Xếp hạng → Lịch sử đợt chơi</strong> để bạn xem lại bất cứ lúc nào.
            </p>
            <div style={{ marginBottom: 10 }}>
              <label className="field-label">Tên đợt chơi mới</label>
              <input
                className="input"
                type="text"
                placeholder="Để trống để tự đặt tên theo ngày/đợt"
                value={nextWaveTitle}
                onChange={(e) => setNextWaveTitle(e.target.value)}
              />
            </div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                marginBottom: 14,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={carryOverNext}
                onChange={(e) => setCarryOverNext(e.target.checked)}
                style={{ accentColor: 'var(--primary)', width: 16, height: 16 }}
              />
              Giữ lại danh sách người chơi & cài đặt sân hiện tại
            </label>
            <button type="submit" className="btn btn-primary btn-block">
              Lưu đợt cũ & Bắt đầu đợt mới
            </button>
          </form>
        </div>
      )}

      {/* Modal đổi người trên sân */}
      {swapTarget && swappingMatch && (
        <div
          className="modal-backdrop"
          onClick={() => setSwapTarget(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h3 className="card-title">
                <ArrowLeftRight size={17} color="var(--primary)" />
                Đổi vị trí: {playerMap.get(swapTarget.playerId)?.name}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSwapTarget(null)}
              >
                Đóng
              </button>
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
              Chọn một người trong sân để đổi đội, hoặc chọn người từ hàng chờ để thay vào:
            </div>

            <div className="field-label">Đổi với người đang cùng sân</div>
            <div className="chip-row" style={{ marginBottom: 12 }}>
              {[...swappingMatch.teamA, ...swappingMatch.teamB]
                .filter((id) => id !== swapTarget.playerId)
                .map((otherId) => {
                  const p = playerMap.get(otherId);
                  return (
                    <button
                      key={otherId}
                      type="button"
                      className="chip"
                      onClick={() => {
                        const swapInTeam = (arr: string[]) =>
                          arr.map((id) => {
                            if (id === swapTarget.playerId) return otherId;
                            if (id === otherId) return swapTarget.playerId;
                            return id;
                          });
                        onSwapMatchPlayers(
                          swappingMatch.id,
                          swapInTeam(swappingMatch.teamA),
                          swapInTeam(swappingMatch.teamB),
                        );
                        setSwapTarget(null);
                      }}
                    >
                      <ArrowLeftRight size={13} />
                      {p?.name} (Trình {p?.skill})
                    </button>
                  );
                })}
            </div>

            <div className="field-label">Thay bằng người đang chờ</div>
            {waitingPlayers.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Không còn ai trong hàng chờ.
              </div>
            ) : (
              <div className="list-stack">
                {waitingPlayers.map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    className="player-row"
                    style={{ cursor: 'pointer', textAlign: 'left', width: '100%' }}
                    onClick={() => {
                      const replace = (arr: string[]) =>
                        arr.map((id) =>
                          id === swapTarget.playerId ? wp.id : id,
                        );
                      onSwapMatchPlayers(
                        swappingMatch.id,
                        replace(swappingMatch.teamA),
                        replace(swappingMatch.teamB),
                      );
                      setSwapTarget(null);
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{wp.name}</span>
                    <span className="badge badge-green">
                      Trình {wp.skill} · {stats[wp.id]?.matchesPlayed ?? 0} trận
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal chọn tay cho sân */}
      {(manualCourt !== null || editingPlannedId !== null) && (
        <div
          className="modal-backdrop"
          onClick={closeManualModal}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h3 className="card-title">
                {editingPlannedId
                  ? `Chỉnh đội trận chờ #${plannedMatches.findIndex((match) => match.id === editingPlannedId) + 1}`
                  : `Chọn tay cho Sân ${manualCourt}`}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeManualModal}
              >
                Hủy
              </button>
            </div>

            <div className="grid-2" style={{ marginBottom: 12 }}>
              <div className="stat-tile" style={{ textAlign: 'left' }}>
                <div className="field-label">Đội A ({manualTeamA.length}/{neededPerCourt / 2})</div>
                {manualTeamA.map((id) => (
                  <div key={id} style={{ fontWeight: 700, fontSize: 13 }}>
                    • {playerMap.get(id)?.name}
                  </div>
                ))}
              </div>
              <div className="stat-tile" style={{ textAlign: 'left' }}>
                <div className="field-label">Đội B ({manualTeamB.length}/{neededPerCourt / 2})</div>
                {manualTeamB.map((id) => (
                  <div key={id} style={{ fontWeight: 700, fontSize: 13 }}>
                    • {playerMap.get(id)?.name}
                  </div>
                ))}
              </div>
            </div>

            <div className="field-label">Chạm để thêm / bỏ người chơi</div>
            <div className="list-stack" style={{ marginBottom: 14 }}>
              {manualAvailablePlayers.map((wp) => {
                const inA = manualTeamA.includes(wp.id);
                const inB = manualTeamB.includes(wp.id);
                return (
                  <button
                    key={wp.id}
                    type="button"
                    className="player-row"
                    style={{
                      cursor: 'pointer',
                      width: '100%',
                      borderColor: inA || inB ? 'var(--primary)' : undefined,
                      background: inA || inB ? 'var(--primary-soft)' : undefined,
                    }}
                    onClick={() => assignManualPlayer(wp.id)}
                  >
                    <span style={{ fontWeight: 700 }}>{wp.name}</span>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Trình {wp.skill} · {stats[wp.id]?.matchesPlayed ?? 0}T
                      </span>
                      {inA && <span className="badge badge-green">Đội A</span>}
                      {inB && <span className="badge badge-lime">Đội B</span>}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={
                manualTeamA.length !== neededPerCourt / 2 ||
                manualTeamB.length !== neededPerCourt / 2
              }
              onClick={confirmManualMatch}
            >
              {editingPlannedId ? 'Lưu đội dự kiến' : 'Bắt đầu trận đấu'}
            </button>
          </div>
        </div>
      )}
      </fieldset>
    </>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import {
  Trophy,
  History,
  PlusCircle,
  Calendar,
  Trash2,
  Download,
  Upload,
  Edit3,
  BarChart3,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { BadmintonSession, Match, PlayerStats } from '../types';
import { computePlayerStats } from '../utils/matchmaking';
import { formatVnd } from '../utils/billing';
import {
  buildFinanceReport,
  FinanceReportPeriod,
  getFinanceReportDateRange,
} from '../utils/financeReport';

interface LeaderboardHistoryTabProps {
  sessions: BadmintonSession[];
  activeSession: BadmintonSession;
  stats: Record<string, PlayerStats>;
  onSelectSession: (id: string) => void;
  onCreateSession: (title: string, carryOverPlayers: boolean) => void;
  onDeleteSession: (id: string) => void;
  onUpdateMatchScore: (matchId: string, scoreA: number, scoreB: number) => void;
  onDeleteMatch: (matchId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
}

export const LeaderboardHistoryTab: React.FC<LeaderboardHistoryTabProps> = ({
  sessions,
  activeSession,
  stats,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onUpdateMatchScore,
  onDeleteMatch,
  onExportBackup,
  onImportBackup,
}) => {
  const [subTab, setSubTab] = useState<'current' | 'sessions' | 'alltime'>(
    'current',
  );
  const [newTitle, setNewTitle] = useState('');
  const [carryOver, setCarryOver] = useState(true);
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editScoreA, setEditScoreA] = useState(0);
  const [editScoreB, setEditScoreB] = useState(0);
  const [sessionToDelete, setSessionToDelete] =
    useState<BadmintonSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isReadOnly = Boolean(activeSession.isArchived);
  const [reportPeriod, setReportPeriod] =
    useState<FinanceReportPeriod>('month');
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customStartDate, setCustomStartDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEndDate, setCustomEndDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  const reportRange = useMemo(
    () =>
      getFinanceReportDateRange(
        reportPeriod,
        new Date(),
        periodOffset,
        customStartDate,
        customEndDate,
      ),
    [reportPeriod, periodOffset, customStartDate, customEndDate],
  );
  const reportStartDate = reportRange.fromDate;
  const reportEndDate = reportRange.toDate;
  const report = useMemo(
    () => buildFinanceReport(sessions, reportStartDate, reportEndDate),
    [sessions, reportStartDate, reportEndDate],
  );
  const reportSessions = useMemo(
    () =>
      [...report.sessions].sort(
        (a, b) =>
          b.session.date.localeCompare(a.session.date) ||
          b.session.createdAt - a.session.createdAt,
      ),
    [report.sessions],
  );
  const invalidReportRange = Boolean(
    reportStartDate && reportEndDate && reportStartDate > reportEndDate,
  );
  const formatReportDate = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString('vi-VN');

  const playerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of activeSession.players) map.set(p.id, p.name);
    return map;
  }, [activeSession.players]);

  const rankedPlayers = useMemo(() => {
    return [...activeSession.players].sort((a, b) => {
      const sa = stats[a.id];
      const sb = stats[b.id];
      if ((sb?.wins ?? 0) !== (sa?.wins ?? 0)) {
        return (sb?.wins ?? 0) - (sa?.wins ?? 0);
      }
      const diffA = (sa?.pointsFor ?? 0) - (sa?.pointsAgainst ?? 0);
      const diffB = (sb?.pointsFor ?? 0) - (sb?.pointsAgainst ?? 0);
      if (diffB !== diffA) return diffB - diffA;
      return (sb?.matchesPlayed ?? 0) - (sa?.matchesPlayed ?? 0);
    });
  }, [activeSession.players, stats]);

  const finishedMatches = useMemo(() => {
    return [...activeSession.matches]
      .filter((m) => m.status === 'finished')
      .sort((a, b) => b.sequence - a.sequence);
  }, [activeSession.matches]);

  // Tổng hợp nhiều buổi theo tên người chơi
  const allTimeStats = useMemo(() => {
    const agg = new Map<
      string,
      {
        name: string;
        sessions: number;
        matches: number;
        wins: number;
        losses: number;
        pointsDiff: number;
      }
    >();

    for (const s of sessions) {
      const st = computePlayerStats(s.players, s.matches);
      for (const p of s.players) {
        const key = p.name.trim().toLowerCase();
        const ps = st[p.id];
        if (!agg.has(key)) {
          agg.set(key, {
            name: p.name.trim(),
            sessions: 0,
            matches: 0,
            wins: 0,
            losses: 0,
            pointsDiff: 0,
          });
        }
        const entry = agg.get(key)!;
        entry.sessions += 1;
        entry.matches += ps?.matchesPlayed ?? 0;
        entry.wins += ps?.wins ?? 0;
        entry.losses += ps?.losses ?? 0;
        entry.pointsDiff += (ps?.pointsFor ?? 0) - (ps?.pointsAgainst ?? 0);
      }
    }

    return [...agg.values()].sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
      return b.matches - a.matches;
    });
  }, [sessions]);

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || `Buổi đánh ${new Date().toLocaleDateString('vi-VN')}`;
    onCreateSession(title, carryOver);
    setNewTitle('');
    setSubTab('current');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const openEditMatch = (m: Match) => {
    setEditingMatch(m);
    setEditScoreA(m.scoreA);
    setEditScoreB(m.scoreB);
  };

  return (
    <div className="list-stack" style={{ gap: 14 }}>
      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${subTab === 'current' ? 'active' : ''}`}
          onClick={() => setSubTab('current')}
        >
          Bảng điểm buổi này
        </button>
        <button
          type="button"
          className={`segmented-btn ${subTab === 'sessions' ? 'active' : ''}`}
          onClick={() => setSubTab('sessions')}
        >
          Lịch sử đợt ({sessions.length})
        </button>
        <button
          type="button"
          className={`segmented-btn ${subTab === 'alltime' ? 'active' : ''}`}
          onClick={() => setSubTab('alltime')}
        >
          Tổng hợp
        </button>
      </div>

      {subTab === 'current' && (
        <>
          {isReadOnly && (
            <div className="card" role="status">
              Buổi này đã kết thúc. Kết quả được khóa ở chế độ chỉ xem; vào tab
              Lịch sử đợt để xóa buổi nếu cần.
            </div>
          )}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Trophy size={16} color="var(--warning)" />
                Bảng xếp hạng: {activeSession.title}
              </h2>
            </div>

            {rankedPlayers.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Chưa có người chơi trong buổi này.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="rank-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Tên</th>
                      <th style={{ textAlign: 'center' }}>Trận</th>
                      <th style={{ textAlign: 'center' }}>T-B</th>
                      <th style={{ textAlign: 'right' }}>Hiệu số</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankedPlayers.map((p, idx) => {
                      const st = stats[p.id];
                      const diff =
                        (st?.pointsFor ?? 0) - (st?.pointsAgainst ?? 0);
                      const medal =
                        idx === 0
                          ? '🥇'
                          : idx === 1
                            ? '🥈'
                            : idx === 2
                              ? '🥉'
                              : `${idx + 1}`;
                      return (
                        <tr key={p.id}>
                          <td style={{ fontWeight: 700 }}>{medal}</td>
                          <td>
                            <div style={{ fontWeight: 700 }}>{p.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              Trình {p.skill}
                            </div>
                          </td>
                          <td
                            className="tabular-nums"
                            style={{ textAlign: 'center', fontWeight: 700 }}
                          >
                            {st?.matchesPlayed ?? 0}
                          </td>
                          <td
                            className="tabular-nums"
                            style={{ textAlign: 'center' }}
                          >
                            <span style={{ color: 'var(--primary-dark)', fontWeight: 700 }}>
                              {st?.wins ?? 0}
                            </span>
                            -
                            <span style={{ color: 'var(--danger)' }}>
                              {st?.losses ?? 0}
                            </span>
                          </td>
                          <td
                            className="tabular-nums"
                            style={{
                              textAlign: 'right',
                              fontWeight: 700,
                              color:
                                diff > 0
                                  ? 'var(--primary-dark)'
                                  : diff < 0
                                    ? 'var(--danger)'
                                    : 'var(--text-muted)',
                            }}
                          >
                            {diff > 0 ? `+${diff}` : diff}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <History size={16} color="var(--primary)" />
                Lịch sử trận đấu ({finishedMatches.length})
              </h3>
            </div>

            {finishedMatches.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Chưa có trận nào kết thúc.
              </p>
            ) : (
              <div className="list-stack">
                {finishedMatches.map((m) => {
                  const teamANames = m.teamA
                    .map((id) => playerNameMap.get(id) ?? '?')
                    .join(' & ');
                  const teamBNames = m.teamB
                    .map((id) => playerNameMap.get(id) ?? '?')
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
                            marginBottom: 3,
                          }}
                        >
                          Trận #{m.sequence} · Sân {m.courtNumber}
                        </div>
                        <div style={{ fontSize: 13 }}>
                          <span style={{ fontWeight: aWon ? 800 : 600 }}>
                            {teamANames}
                          </span>{' '}
                          <strong
                            className="tabular-nums"
                            style={{
                              padding: '1px 7px',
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
                      {!isReadOnly && <div style={{ display: 'flex', gap: 2 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openEditMatch(m)}
                          title="Sửa tỷ số"
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onDeleteMatch(m.id)}
                          title="Xóa trận"
                        >
                          <Trash2 size={15} color="var(--danger)" />
                        </button>
                      </div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {subTab === 'sessions' && (
        <>
          <form className="card" onSubmit={handleCreateSession}>
            <div className="card-header">
              <h2 className="card-title">
                <PlusCircle size={16} color="var(--primary)" />
                Lưu đợt hiện tại & Tạo đợt mới
              </h2>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label className="field-label">Tên đợt / buổi đánh mới</label>
              <input
                className="input"
                type="text"
                placeholder="VD: Đợt 2 tối thứ 5 - Sân 88"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                marginBottom: 12,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={carryOver}
                onChange={(e) => setCarryOver(e.target.checked)}
                style={{ accentColor: 'var(--primary)', width: 16, height: 16 }}
              />
              Giữ lại danh sách người chơi & mức giá sân từ đợt hiện tại
            </label>
            <button type="submit" className="btn btn-primary btn-block">
              <PlusCircle size={16} />
              Lưu đợt này & Tạo đợt mới
            </button>
          </form>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <BarChart3 size={16} color="var(--primary)" />
                Báo cáo thu chi
              </h3>
              <span className="badge badge-gray">{report.sessionCount} buổi</span>
            </div>

            <div className="grid-2" style={{ marginBottom: 10 }}>
              <div>
                <label className="field-label" htmlFor="finance-report-period">
                  Khoảng thời gian
                </label>
                <select
                  id="finance-report-period"
                  className="input"
                  value={reportPeriod}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (
                      value === 'week' ||
                      value === 'month' ||
                      value === 'all' ||
                      value === 'custom'
                    ) {
                      setReportPeriod(value);
                      setPeriodOffset(0);
                    }
                  }}
                >
                  <option value="week">Tuần này (Thứ 2 – Chủ nhật)</option>
                  <option value="month">Tháng này</option>
                  <option value="all">Toàn bộ lịch sử</option>
                  <option value="custom">Tùy chọn ngày</option>
                </select>
                {(reportPeriod === 'week' || reportPeriod === 'month') && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      marginTop: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label="Kỳ trước"
                      onClick={() => setPeriodOffset((offset) => offset - 1)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    {reportStartDate && reportEndDate && (
                      <span style={{ fontSize: 12, textAlign: 'center' }}>
                        {formatReportDate(reportStartDate)} – {formatReportDate(reportEndDate)}
                      </span>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label="Kỳ tiếp theo"
                      disabled={periodOffset >= 0}
                      onClick={() =>
                        setPeriodOffset((offset) => Math.min(0, offset + 1))
                      }
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
              {reportPeriod === 'custom' && (
                <div className="grid-2">
                  <div>
                    <label className="field-label" htmlFor="finance-report-from">
                      Từ ngày
                    </label>
                    <input
                      id="finance-report-from"
                      className="input"
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="finance-report-to">
                      Đến ngày
                    </label>
                    <input
                      id="finance-report-to"
                      className="input"
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-muted)' }}>
              Báo cáo tính theo ngày của buổi đánh; gồm các buổi đã kết thúc và buổi đang mở có dữ liệu. Buổi trống mới tạo được bỏ qua.
            </p>
            {invalidReportRange && (
              <p role="alert" style={{ margin: '0 0 10px', color: 'var(--danger)', fontSize: 12 }}>
                Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.
              </p>
            )}

            <div className="grid-2">
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{report.sessionCount}</div>
                <div className="stat-tile-lbl">
                  Buổi ({report.endedSessionCount} đã kết thúc · {report.openSessionCount} đang mở)
                </div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{formatVnd(report.grossExpenses)}</div>
                <div className="stat-tile-lbl">Chi phí thực tế</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{formatVnd(report.collectionDue)}</div>
                <div className="stat-tile-lbl">Tổng cần thu</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{formatVnd(report.collected)}</div>
                <div className="stat-tile-lbl">Thực thu</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{formatVnd(report.outstanding)}</div>
                <div className="stat-tile-lbl">Còn thiếu</div>
              </div>
              <div className="stat-tile">
                <div className="stat-tile-val tabular-nums">{formatVnd(report.cashDifference)}</div>
                <div className="stat-tile-lbl">Chênh lệch thu – chi</div>
              </div>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              Chi phí gồm sân {formatVnd(report.courtExpenses)}, cầu {formatVnd(report.shuttleExpenses)} và phụ phí {formatVnd(report.extraExpenses)}. Quỹ/giảm trừ: {formatVnd(report.discounts)}. Chênh lệch = thực thu trừ chi phí.
            </p>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Calendar size={16} color="var(--primary)" />
                Lịch sử các đợt chơi ({report.sessionCount})
              </h3>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)' }}>
              Chi phí, chia tiền và trạng thái thanh toán được tự động lưu theo từng buổi. Bạn có thể xóa buổi và toàn bộ dữ liệu liên quan.
            </p>
            {reportSessions.length === 0 || invalidReportRange ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                Không có buổi đánh có dữ liệu trong khoảng thời gian này.
              </p>
            ) : (
              <div className="list-stack">
                {reportSessions.map(({ session: s, bill: sBill }) => {
                  const isCurrent = s.id === activeSession.id;
                  const finishedCount = s.matches.filter(
                    (m) => m.status === 'finished',
                  ).length;
                  const startTime = new Date(s.createdAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={s.id}
                      className="player-row"
                      style={
                        isCurrent
                          ? {
                              borderColor: 'var(--primary)',
                              background: '#ecfdf5',
                            }
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5 }}>{s.title}</strong>
                          {isCurrent ? (
                            <span className="badge badge-green">Đang mở</span>
                          ) : (
                            <span className="badge badge-gray">
                              {s.isArchived ? 'Đã kết thúc · chỉ xem' : 'Đã lưu'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {s.date} ({startTime}) · {s.courtCount} sân · {s.players.length} người ·{' '}
                          {finishedCount} trận · Chi {formatVnd(sBill.grossTotal)} · Thu {formatVnd(sBill.totalCollectedPaid)} · Nợ {formatVnd(sBill.totalUnpaid)}
                        </div>
                      </button>

                      {sessions.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => setSessionToDelete(s)}
                          title="Xóa toàn bộ buổi, trận đấu và dữ liệu chia tiền"
                        >
                          <Trash2 size={16} color="var(--danger)" />
                          Xóa buổi
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sao lưu / Khôi phục */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Sao lưu dữ liệu trên máy</h3>
            </div>
            <div className="grid-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onExportBackup}
              >
                <Download size={16} />
                Xuất JSON
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                Nhập JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </div>
          </div>
        </>
      )}

      {subTab === 'alltime' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <BarChart3 size={16} color="var(--primary)" />
              Thống kê cộng dồn qua {sessions.length} buổi
            </h2>
          </div>

          {allTimeStats.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Chưa có dữ liệu thống kê.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="rank-table">
                <thead>
                  <tr>
                    <th>Tên</th>
                    <th style={{ textAlign: 'center' }}>Buổi</th>
                    <th style={{ textAlign: 'center' }}>Trận</th>
                    <th style={{ textAlign: 'center' }}>T-B</th>
                    <th style={{ textAlign: 'right' }}>Tỉ lệ thắng</th>
                  </tr>
                </thead>
                <tbody>
                  {allTimeStats.map((row) => {
                    const decided = row.wins + row.losses;
                    const winRate =
                      decided > 0 ? Math.round((row.wins / decided) * 100) : 0;
                    return (
                      <tr key={row.name}>
                        <td style={{ fontWeight: 700 }}>{row.name}</td>
                        <td className="tabular-nums" style={{ textAlign: 'center' }}>
                          {row.sessions}
                        </td>
                        <td className="tabular-nums" style={{ textAlign: 'center', fontWeight: 700 }}>
                          {row.matches}
                        </td>
                        <td className="tabular-nums" style={{ textAlign: 'center' }}>
                          {row.wins}-{row.losses}
                        </td>
                        <td
                          className="tabular-nums"
                          style={{ textAlign: 'right', fontWeight: 700 }}
                        >
                          {winRate}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal sửa tỷ số trận đã đấu */}
      {editingMatch && !isReadOnly && (
        <div
          className="modal-backdrop"
          onClick={() => setEditingMatch(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h3 className="card-title">
                Sửa tỷ số Trận #{editingMatch.sequence}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingMatch(null)}
              >
                Đóng
              </button>
            </div>
            <div className="grid-2" style={{ marginBottom: 14 }}>
              <div>
                <label className="field-label">
                  Đội A (
                  {editingMatch.teamA
                    .map((id) => playerNameMap.get(id) ?? '?')
                    .join(' & ')}
                  )
                </label>
                <input
                  className="input tabular-nums"
                  type="number"
                  min={0}
                  value={editScoreA}
                  onChange={(e) => setEditScoreA(Math.max(0, Number(e.target.value)))}
                />
              </div>
              <div>
                <label className="field-label">
                  Đội B (
                  {editingMatch.teamB
                    .map((id) => playerNameMap.get(id) ?? '?')
                    .join(' & ')}
                  )
                </label>
                <input
                  className="input tabular-nums"
                  type="number"
                  min={0}
                  value={editScoreB}
                  onChange={(e) => setEditScoreB(Math.max(0, Number(e.target.value)))}
                />
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                onUpdateMatchScore(editingMatch.id, editScoreA, editScoreB);
                setEditingMatch(null);
              }}
            >
              Lưu tỷ số
            </button>
          </div>
        </div>
      )}

      {sessionToDelete && (
        <div
          className="modal-backdrop"
          onClick={() => setSessionToDelete(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h3 className="card-title">Xóa toàn bộ buổi đánh?</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSessionToDelete(null)}
              >
                Hủy
              </button>
            </div>
            <p style={{ fontSize: 13, lineHeight: 1.5 }}>
              Buổi <strong>{sessionToDelete.title}</strong> sẽ bị xóa cùng lịch sử trận, tổng chi, chia tiền và trạng thái thanh toán. Thao tác này không thể hoàn tác.
            </p>
            <div className="grid-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSessionToDelete(null)}
              >
                Giữ lại
              </button>
              <button
                type="button"
                className="btn btn-danger-soft"
                onClick={() => {
                  onDeleteSession(sessionToDelete.id);
                  setSessionToDelete(null);
                }}
              >
                <Trash2 size={15} />
                Xóa toàn bộ buổi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

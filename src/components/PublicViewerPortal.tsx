import React, { useState } from 'react';
import {
  CalendarDays,
  Wallet,
  Lock,
  RefreshCw,
  Users,
  History,
  CheckCircle2,
  Circle,
  Copy,
  LogIn,
} from 'lucide-react';
import { PublicSessionView } from '../types';
import { formatVnd } from '../utils/billing';

interface PublicViewerPortalProps {
  view: PublicSessionView | null;
  onRefresh: () => void;
  onOpenLogin: () => void;
  onNotify: (msg: string) => void;
  isPreview?: boolean;
  onExitPreview?: () => void;
}

export const PublicViewerPortal: React.FC<PublicViewerPortalProps> = ({
  view,
  onRefresh,
  onOpenLogin,
  onNotify,
  isPreview = false,
  onExitPreview,
}) => {
  const [section, setSection] = useState<'schedule' | 'billing'>('schedule');

  const handleCopyBank = async () => {
    if (!view?.billing.bankNote) return;
    try {
      await navigator.clipboard.writeText(view.billing.bankNote);
      onNotify('Đã copy thông tin chuyển khoản!');
    } catch {
      onNotify('Không thể copy tự động');
    }
  };

  return (
    <div className="app-shell" style={{ paddingBottom: 28 }}>
      <header className="top-header">
        <div className="top-header-row">
          <div className="brand-title">
            <div className="brand-badge">
              <img src="/icon.svg" alt="" width={24} height={24} />
            </div>
            <div style={{ minWidth: 0 }}>
              <span className="session-title-main">
                {view?.title ?? 'Cầu Lông Pro'}
              </span>
              <span className="session-title-sub">
                {view ? `${view.date} · ${view.courtCount} sân` : 'Cổng xem công khai'}
              </span>
            </div>
          </div>

          <div className="header-pills">
            {!isPreview && (
              <button
                type="button"
                className="header-pill"
                onClick={onRefresh}
                title="Làm mới dữ liệu"
              >
                <RefreshCw size={13} />
                Làm mới
              </button>
            )}
            {isPreview && onExitPreview ? (
              <button
                type="button"
                className="header-pill"
                onClick={onExitPreview}
              >
                Thoát xem thử
              </button>
            ) : (
              <button
                type="button"
                className="header-pill"
                onClick={onOpenLogin}
              >
                <LogIn size={13} />
                Đăng nhập Host
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* Thông báo quyền xem & 2 nút nhấn chọn */}
        <div className="card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              <Lock
                size={13}
                style={{ verticalAlign: '-2px', marginRight: 5 }}
              />
              Chế độ xem công khai · Nhấn để xem thông tin:
            </div>
            {!isPreview && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--primary-dark)' }}
                onClick={onOpenLogin}
              >
                Đăng nhập Host
              </button>
            )}
          </div>

          <div className="grid-2">
            <button
              type="button"
              className={`btn ${section === 'schedule' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSection('schedule')}
            >
              <CalendarDays size={16} />
              Lịch thi đấu / Chia cặp
            </button>
            <button
              type="button"
              className={`btn ${section === 'billing' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSection('billing')}
            >
              <Wallet size={16} />
              Xem Chia tiền
            </button>
          </div>
        </div>

        {!view ? (
          <div className="card">
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>
              Chưa có dữ liệu buổi đánh nào. Quản lý cần đăng nhập Acc để tạo buổi và ghép trận.
            </p>
          </div>
        ) : section === 'schedule' ? (
          <>
            {/* Các sân đang thi đấu */}
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">
                  <CalendarDays size={16} color="var(--primary)" />
                  Sân đang thi đấu ({view.playingMatches.length}/{view.courtCount})
                </h2>
              </div>

              {view.playingMatches.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  Hiện chưa có sân nào đang thi đấu.
                </p>
              ) : (
                <div className="list-stack" style={{ gap: 12 }}>
                  {view.playingMatches.map((m) => (
                    <div key={m.id} className="court-card">
                      <div className="court-top">
                        <span className="court-label">
                          Sân {m.courtNumber} · Trận #{m.sequence}
                        </span>
                        <span
                          className="tabular-nums"
                          style={{
                            background: 'rgba(0,0,0,0.28)',
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontWeight: 800,
                            fontSize: 14,
                          }}
                        >
                          {m.scoreA} - {m.scoreB}
                        </span>
                      </div>

                      <div className="court-arena">
                        <div className="team-box">
                          <div className="team-header">
                            <span>Đội A</span>
                          </div>
                          {m.teamANames.map((name, i) => (
                            <div
                              key={i}
                              className="court-player-pill"
                              style={{ cursor: 'default' }}
                            >
                              <span>{name}</span>
                            </div>
                          ))}
                        </div>

                        <div className="vs-divider">
                          <span>VS</span>
                        </div>

                        <div className="team-box">
                          <div className="team-header">
                            <span>Đội B</span>
                          </div>
                          {m.teamBNames.map((name, i) => (
                            <div
                              key={i}
                              className="court-player-pill"
                              style={{ cursor: 'default' }}
                            >
                              <span>{name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Trận dự kiến */}
            {(view.upcomingMatches ?? []).length > 0 && (
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">
                    <CalendarDays size={16} color="var(--primary)" />
                    Trận dự kiến ({view.upcomingMatches.length})
                  </h3>
                </div>
                <div className="list-stack">
                  {view.upcomingMatches.map((match, index) => (
                    <div key={match.id} className="player-row">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 3 }}>
                          Trận chờ #{index + 1}
                        </div>
                        <div style={{ fontSize: 13, overflowWrap: 'anywhere' }}>
                          <strong>{match.teamANames.join(' & ')}</strong>
                          <span style={{ margin: '0 6px', color: 'var(--text-muted)' }}>vs</span>
                          <strong>{match.teamBNames.join(' & ')}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hàng chờ lượt tiếp theo */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Users size={16} color="var(--primary)" />
                  Hàng chờ lượt tiếp theo ({view.waitingQueue.length})
                </h3>
              </div>

              {view.waitingQueue.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  Không có người đang ngồi chờ.
                </p>
              ) : (
                <div className="list-stack">
                  {view.waitingQueue.map((p, idx) => (
                    <div
                      key={p.id}
                      className="player-row"
                      style={
                        idx < (view.matchFormat === 'singles' ? 2 : 4)
                          ? { borderColor: '#a7f3d0', background: '#ecfdf5' }
                          : undefined
                      }
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          className={`badge ${
                            idx < (view.matchFormat === 'singles' ? 2 : 4)
                              ? 'badge-green'
                              : 'badge-gray'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <strong style={{ fontSize: 14 }}>{p.name}</strong>
                      </div>
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        Đã đánh <strong>{p.matchesPlayed}</strong> trận
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lịch sử trận đã đấu */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <History size={16} color="var(--primary)" />
                  Các trận đã đấu ({view.finishedMatches.length})
                </h3>
              </div>

              {view.finishedMatches.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  Chưa có trận nào kết thúc trong đợt này.
                </p>
              ) : (
                <div className="list-stack">
                  {view.finishedMatches.map((m) => (
                    <div key={m.id} className="player-row">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>
                          Trận #{m.sequence} · Sân {m.courtNumber}
                        </div>
                        <div style={{ fontSize: 13 }}>
                          <span style={{ fontWeight: m.scoreA > m.scoreB ? 800 : 600 }}>
                            {m.teamANames.join(' & ')}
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
                          <span style={{ fontWeight: m.scoreB > m.scoreA ? 800 : 600 }}>
                            {m.teamBNames.join(' & ')}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Tab Xem Chia tiền */
          <div className="list-stack" style={{ gap: 14 }}>
            <div
              className="card"
              style={{
                background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)',
                color: '#fff',
                border: 'none',
              }}
            >
              <div style={{ fontSize: 12, color: '#a7f3d0', fontWeight: 600 }}>
                TỔNG CHI BUỔI ĐÁNH
              </div>
              <div
                className="tabular-nums"
                style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}
              >
                {formatVnd(view.billing.netTotal)}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: '#ecfdf5',
                  marginTop: 8,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <span>Sân: {formatVnd(view.billing.courtFee)}</span>
                <span>
                  Cầu ({view.billing.shuttleCount} quả):{' '}
                  {formatVnd(view.billing.shuttleFee)}
                </span>
                {view.billing.extraFee > 0 && (
                  <span>Phụ phí: {formatVnd(view.billing.extraFee)}</span>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid rgba(255,255,255,0.18)',
                  fontSize: 13,
                }}
              >
                <span>
                  Đã đóng:{' '}
                  <strong className="tabular-nums">
                    {formatVnd(view.billing.totalCollectedPaid)}
                  </strong>
                </span>
                <span>
                  Còn thiếu:{' '}
                  <strong className="tabular-nums">
                    {formatVnd(view.billing.totalUnpaid)}
                  </strong>
                </span>
              </div>
            </div>

            {view.billing.bankNote.trim() && (
              <div
                className="card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    Thông tin chuyển khoản
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {view.billing.bankNote}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleCopyBank}
                >
                  <Copy size={14} />
                  Copy
                </button>
              </div>
            )}

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Wallet size={16} color="var(--primary)" />
                  Chi tiết tiền từng người ({view.billing.items.length})
                </h3>
              </div>

              {view.billing.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  Chưa có danh sách chia tiền.
                </p>
              ) : (
                <div className="list-stack">
                  {view.billing.items.map((item) => (
                    <div
                      key={item.playerId}
                      className="player-row"
                      style={
                        item.paid
                          ? { borderColor: '#a7f3d0', background: '#ecfdf5' }
                          : undefined
                      }
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                        {item.paid ? (
                          <CheckCircle2 size={19} color="var(--primary)" />
                        ) : (
                          <Circle size={19} color="#94a3b8" />
                        )}
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {item.playerName}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {item.note} · {item.matchesPlayed} trận
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="tabular-nums" style={{ fontWeight: 800, fontSize: 15 }}>
                          {formatVnd(item.amount)}
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: item.paid ? 'var(--primary)' : 'var(--warning)',
                          }}
                        >
                          {item.paid ? 'Đã đóng' : 'Chưa đóng'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

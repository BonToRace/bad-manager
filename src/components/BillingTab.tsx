import React, { useState } from 'react';
import {
  Wallet,
  Plus,
  Trash2,
  Copy,
  CheckCircle2,
  Circle,
  CheckCheck,
  Receipt,
  Settings2,
} from 'lucide-react';
import { BadmintonSession, BillingConfig, PlayerStats } from '../types';
import {
  buildShareSummaryText,
  calculateSessionBill,
  formatVnd,
} from '../utils/billing';
import { generateId } from '../utils/storage';

interface BillingTabProps {
  session: BadmintonSession;
  stats: Record<string, PlayerStats>;
  onUpdateSession: (updater: (prev: BadmintonSession) => BadmintonSession) => void;
  onNotify: (msg: string) => void;
}

export const BillingTab: React.FC<BillingTabProps> = ({
  session,
  stats,
  onUpdateSession,
  onNotify,
}) => {
  const [extraLabel, setExtraLabel] = useState('');
  const [extraAmount, setExtraAmount] = useState('');

  const bill = calculateSessionBill(session, stats);
  const { billing } = session;

  const updateBilling = (patch: Partial<BillingConfig>) => {
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      billing: {
        ...prev.billing,
        ...patch,
      },
    }));
  };

  const handleAddExtra = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(extraAmount);
    if (!extraLabel.trim() || Number.isNaN(amount) || amount <= 0) return;
    updateBilling({
      extraExpenses: [
        ...billing.extraExpenses,
        { id: generateId(), label: extraLabel.trim(), amount },
      ],
    });
    setExtraLabel('');
    setExtraAmount('');
  };

  const removeExtra = (id: string) => {
    updateBilling({
      extraExpenses: billing.extraExpenses.filter((item) => item.id !== id),
    });
  };

  const togglePaid = (playerId: string) => {
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, paid: !p.paid } : p,
      ),
    }));
  };

  const markAllPaid = () => {
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.map((p) => ({ ...p, paid: true })),
    }));
    onNotify('Đã đánh dấu tất cả đã đóng tiền');
  };

  const handleCopySummary = async () => {
    const text = buildShareSummaryText(session, bill);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Đã copy tin nhắn chia tiền!');
    } catch {
      onNotify('Không thể copy tự động trên trình duyệt này');
    }
  };

  const paidCount = bill.items.filter((i) => i.paid).length;
  const progressPct =
    bill.totalPlannedCollection > 0
      ? Math.min(
          100,
          Math.round(
            (bill.totalCollectedPaid / bill.totalPlannedCollection) * 100,
          ),
        )
      : 0;

  return (
    <>
      {session.isArchived && (
        <div
          className="card"
          role="status"
          style={{
            alignItems: 'center',
            display: 'flex',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <span>Buổi này đã kết thúc. Số tiền và trạng thái thu đã được khóa.</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleCopySummary}
          >
            <Copy size={16} />
            Copy gửi Zalo
          </button>
        </div>
      )}
      <fieldset
        className="list-stack"
        disabled={session.isArchived}
        style={{ border: 0, gap: 14, margin: 0, minWidth: 0, padding: 0 }}
      >
      {/* Tổng kết nhanh */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)',
          color: '#fff',
          border: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: '#a7f3d0', fontWeight: 600 }}>
              TỔNG CHI BUỔI ĐÁNH
            </div>
            <div
              className="tabular-nums"
              style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}
            >
              {formatVnd(bill.netTotal)}
            </div>
          </div>
          <span
            className="badge"
            style={{ background: 'rgba(255,255,255,0.18)', color: '#fff' }}
          >
            Đã đóng {paidCount}/{bill.items.length}
          </span>
        </div>

        <div
          style={{
            marginTop: 10,
            height: 7,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.2)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              background: '#bef264',
              transition: 'width 0.25s ease',
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 12.5,
            marginTop: 10,
            color: '#ecfdf5',
          }}
        >
          <span>
            Đã thu: <strong className="tabular-nums">{formatVnd(bill.totalCollectedPaid)}</strong>
          </span>
          <span>
            Còn thiếu: <strong className="tabular-nums">{formatVnd(bill.totalUnpaid)}</strong>
          </span>
        </div>
      </div>

      {/* Chi phí sân & cầu */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Receipt size={16} color="var(--primary)" />
            Chi phí sân, cầu & phụ phí
          </h2>
          <div className="segmented" style={{ width: 'auto' }}>
            <button
              type="button"
              className={`segmented-btn ${billing.courtInputMode === 'total' ? 'active' : ''}`}
              onClick={() => updateBilling({ courtInputMode: 'total' })}
            >
              Tổng sân
            </button>
            <button
              type="button"
              className={`segmented-btn ${billing.courtInputMode === 'hourly' ? 'active' : ''}`}
              onClick={() => updateBilling({ courtInputMode: 'hourly' })}
            >
              Theo giờ
            </button>
          </div>
        </div>

        {billing.courtInputMode === 'total' ? (
          <div style={{ marginBottom: 12 }}>
            <label className="field-label">Tiền thuê sân (VNĐ)</label>
            <input
              className="input tabular-nums"
              type="number"
              min={0}
              step={10000}
              value={billing.courtTotalAmount}
              onChange={(e) =>
                updateBilling({ courtTotalAmount: Number(e.target.value) })
              }
            />
          </div>
        ) : (
          <div className="grid-2" style={{ marginBottom: 12 }}>
            <div>
              <label className="field-label">Số giờ / sân</label>
              <input
                className="input tabular-nums"
                type="number"
                min={0}
                step={0.5}
                value={billing.courtHours}
                onChange={(e) =>
                  updateBilling({ courtHours: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="field-label">Giá 1 giờ / sân</label>
              <input
                className="input tabular-nums"
                type="number"
                min={0}
                step={10000}
                value={billing.courtHourlyRate}
                onChange={(e) =>
                  updateBilling({ courtHourlyRate: Number(e.target.value) })
                }
              />
            </div>
            <div
              style={{
                gridColumn: '1 / -1',
                fontSize: 12,
                color: 'var(--text-muted)',
              }}
            >
              {billing.courtHours} giờ × {formatVnd(billing.courtHourlyRate)} ×{' '}
              {session.courtCount} sân ={' '}
              <strong>{formatVnd(bill.courtFee)}</strong>
            </div>
          </div>
        )}

        {/* Tiền cầu */}
        <div className="grid-2" style={{ marginBottom: 12 }}>
          <div>
            <label className="field-label">Số quả cầu đã dùng</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  updateBilling({
                    shuttleCount: Math.max(0, billing.shuttleCount - 1),
                  })
                }
              >
                −
              </button>
              <input
                className="input tabular-nums"
                type="number"
                min={0}
                style={{ textAlign: 'center' }}
                value={billing.shuttleCount}
                onChange={(e) =>
                  updateBilling({
                    shuttleCount: Math.max(0, Number(e.target.value)),
                  })
                }
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  updateBilling({ shuttleCount: billing.shuttleCount + 1 })
                }
              >
                +
              </button>
            </div>
          </div>
          <div>
            <label className="field-label">Đơn giá / quả (VNĐ)</label>
            <input
              className="input tabular-nums"
              type="number"
              min={0}
              step={1000}
              value={billing.shuttlePrice}
              onChange={(e) =>
                updateBilling({ shuttlePrice: Number(e.target.value) })
              }
            />
          </div>
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-muted)',
            marginBottom: 12,
          }}
        >
          Tiền cầu: <strong>{formatVnd(bill.shuttleFee)}</strong>
        </div>

        {/* Phụ phí khác */}
        <div style={{ marginBottom: 12 }}>
          <span className="field-label">Phụ phí khác (nước, gửi xe...)</span>
          {billing.extraExpenses.length > 0 && (
            <div className="list-stack" style={{ marginBottom: 8 }}>
              {billing.extraExpenses.map((ex) => (
                <div key={ex.id} className="player-row">
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {ex.label}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong className="tabular-nums">
                      {formatVnd(ex.amount)}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => removeExtra(ex.id)}
                    >
                      <Trash2 size={15} color="var(--danger)" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <form
            onSubmit={handleAddExtra}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              style={{ flex: 1.4 }}
              type="text"
              placeholder="Tên khoản (VD: Nước)"
              value={extraLabel}
              onChange={(e) => setExtraLabel(e.target.value)}
            />
            <input
              className="input tabular-nums"
              style={{ flex: 1 }}
              type="number"
              min={0}
              step={5000}
              placeholder="Số tiền"
              value={extraAmount}
              onChange={(e) => setExtraAmount(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary btn-sm">
              <Plus size={16} />
            </button>
          </form>
        </div>

        {/* Quỹ / Giảm trừ */}
        <div>
          <label className="field-label">Trừ tiền quỹ / Tài trợ (VNĐ)</label>
          <input
            className="input tabular-nums"
            type="number"
            min={0}
            step={10000}
            value={billing.discountAmount}
            onChange={(e) =>
              updateBilling({ discountAmount: Number(e.target.value) })
            }
          />
        </div>
      </div>

      {/* Cách chia tiền */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Settings2 size={16} color="var(--primary)" />
            Quy tắc chia tiền
          </h2>
        </div>

        <div style={{ marginBottom: 12 }}>
          <span className="field-label">Cách chia</span>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${billing.splitMode === 'equal' ? 'active' : ''}`}
              onClick={() => updateBilling({ splitMode: 'equal' })}
            >
              Chia đều theo đầu người
            </button>
            <button
              type="button"
              className={`segmented-btn ${billing.splitMode === 'by_matches' ? 'active' : ''}`}
              onClick={() => updateBilling({ splitMode: 'by_matches' })}
            >
              Theo số trận đã đánh
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <span className="field-label">Tính phí khách Vãng lai</span>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${billing.guestPricingMode === 'same' ? 'active' : ''}`}
              onClick={() => updateBilling({ guestPricingMode: 'same' })}
            >
              Như cố định
            </button>
            <button
              type="button"
              className={`segmented-btn ${billing.guestPricingMode === 'fixed' ? 'active' : ''}`}
              onClick={() => updateBilling({ guestPricingMode: 'fixed' })}
            >
              Giá cố định
            </button>
            <button
              type="button"
              className={`segmented-btn ${billing.guestPricingMode === 'multiplier' ? 'active' : ''}`}
              onClick={() => updateBilling({ guestPricingMode: 'multiplier' })}
            >
              Hệ số (1.2x)
            </button>
          </div>

          {billing.guestPricingMode === 'fixed' && (
            <div style={{ marginTop: 8 }}>
              <label className="field-label">Mức thu mỗi khách vãng lai</label>
              <input
                className="input tabular-nums"
                type="number"
                min={0}
                step={5000}
                value={billing.guestFixedAmount}
                onChange={(e) =>
                  updateBilling({ guestFixedAmount: Number(e.target.value) })
                }
              />
            </div>
          )}

          {billing.guestPricingMode === 'multiplier' && (
            <div style={{ marginTop: 8 }}>
              <label className="field-label">Hệ số vãng lai (VD: 1.2)</label>
              <input
                className="input tabular-nums"
                type="number"
                min={0.5}
                max={3}
                step={0.1}
                value={billing.guestMultiplier}
                onChange={(e) =>
                  updateBilling({ guestMultiplier: Number(e.target.value) })
                }
              />
            </div>
          )}
        </div>

        <div className="grid-2">
          <div>
            <span className="field-label">Làm tròn tiền</span>
            <div className="segmented">
              {([1000, 5000, 1] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`segmented-btn ${billing.roundTo === r ? 'active' : ''}`}
                  onClick={() => updateBilling({ roundTo: r })}
                >
                  {r === 1 ? 'Không' : `${r / 1000}k`}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="field-label">STK / Ghi chú CK</label>
            <input
              className="input"
              type="text"
              placeholder="VD: VCB 123456 - Nam"
              value={billing.bankNote}
              onChange={(e) => updateBilling({ bankNote: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* Bảng thu tiền từng người */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Wallet size={16} color="var(--primary)" />
            Chi tiết từng người
          </h3>
          {bill.roundingDiff !== 0 && (
            <span className="badge badge-gray">
              Làm tròn: {bill.roundingDiff > 0 ? '+' : ''}
              {formatVnd(bill.roundingDiff)}
            </span>
          )}
        </div>

        {bill.items.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Chưa có người chơi để chia tiền.
          </p>
        ) : (
          <>
            <div className="list-stack" style={{ marginBottom: 12 }}>
              {bill.items.map((item) => (
                <button
                  key={item.playerId}
                  type="button"
                  className="player-row"
                  onClick={() => togglePaid(item.playerId)}
                  style={{
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    borderColor: item.paid ? '#a7f3d0' : undefined,
                    background: item.paid ? '#ecfdf5' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {item.paid ? (
                      <CheckCircle2 size={20} color="var(--primary)" />
                    ) : (
                      <Circle size={20} color="#94a3b8" />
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
                    <div
                      className="tabular-nums"
                      style={{
                        fontWeight: 800,
                        fontSize: 15,
                        color: item.paid ? 'var(--primary-dark)' : 'var(--text)',
                      }}
                    >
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
                </button>
              ))}
            </div>

            <div className="grid-2">
              {!session.isArchived && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleCopySummary}
                >
                  <Copy size={16} />
                  Copy gửi Zalo
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={markAllPaid}
              >
                <CheckCheck size={16} />
                Đóng tất cả
              </button>
            </div>
          </>
        )}
      </div>
      </fieldset>
    </>
  );
};

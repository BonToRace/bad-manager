import React, { useState } from 'react';
import {
  UserPlus,
  Users,
  Trash2,
  Edit3,
  Sparkles,
  Scale,
  PauseCircle,
  PlayCircle,
} from 'lucide-react';
import {
  BadmintonSession,
  PaymentRole,
  Player,
  PlayerStats,
} from '../types';
import { createSamplePlayers, generateId } from '../utils/storage';

interface PlayersTabProps {
  session: BadmintonSession;
  stats: Record<string, PlayerStats>;
  onUpdateSession: (updater: (prev: BadmintonSession) => BadmintonSession) => void;
  onNotify: (msg: string) => void;
}

const ROLE_LABELS: Record<PaymentRole, string> = {
  regular: 'Cố định',
  guest: 'Vãng lai',
  free: 'Miễn phí',
  custom: 'Mức riêng',
};

const SKILL_PRESETS = [
  { label: 'Mới (3)', value: 3 },
  { label: 'TB (5)', value: 5 },
  { label: 'Khá (7)', value: 7 },
  { label: 'Giỏi (9)', value: 9 },
];

export const PlayersTab: React.FC<PlayersTabProps> = ({
  session,
  stats,
  onUpdateSession,
  onNotify,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [skillInput, setSkillInput] = useState(5);
  const [genderInput, setGenderInput] = useState<'M' | 'F' | ''>('');
  const [roleInput, setRoleInput] = useState<PaymentRole>('regular');
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);

  const activePlayers = session.players.filter((p) => p.isActive);
  const activeMatchCounts = activePlayers.map(
    (p) => stats[p.id]?.matchesPlayed ?? 0,
  );
  const minMatches =
    activeMatchCounts.length > 0 ? Math.min(...activeMatchCounts) : 0;
  const maxMatches =
    activeMatchCounts.length > 0 ? Math.max(...activeMatchCounts) : 0;
  const matchDiff = maxMatches - minMatches;

  const handleAddPlayers = (e: React.FormEvent) => {
    e.preventDefault();
    const names = nameInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (names.length === 0) return;

    const newPlayers: Player[] = names.map((name) => ({
      id: generateId(),
      name,
      skill: skillInput,
      ...(genderInput ? { gender: genderInput } : {}),
      isActive: true,
      paymentRole: roleInput,
      paid: false,
    }));

    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: [...prev.players, ...newPlayers],
    }));

    setNameInput('');
    onNotify(`Đã thêm ${newPlayers.length} người chơi`);
  };

  const handleLoadSample = () => {
    const sample = createSamplePlayers();
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: [...prev.players, ...sample],
    }));
    onNotify('Đã thêm 8 người chơi mẫu');
  };

  const toggleActive = (playerId: string) => {
    const invalidatesPlan = (session.plannedMatches ?? []).some((match) =>
      [...match.teamA, ...match.teamB].includes(playerId),
    );
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.map((p) =>
        p.id === playerId ? { ...p, isActive: !p.isActive } : p,
      ),
      plannedMatches: (prev.plannedMatches ?? []).filter(
        (match) => ![...match.teamA, ...match.teamB].includes(playerId),
      ),
    }));
    if (invalidatesPlan) {
      onNotify('Đã bỏ trận dự kiến có người chơi vừa tạm nghỉ');
    }
  };

  const deletePlayer = (playerId: string) => {
    const isPlaying = stats[playerId]?.isCurrentlyPlaying;
    if (isPlaying) {
      onNotify('Người này đang thi đấu trên sân, hãy kết thúc hoặc hủy trận trước');
      return;
    }
    const removesPlan = (session.plannedMatches ?? []).some((match) =>
      [...match.teamA, ...match.teamB].includes(playerId),
    );
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.filter((p) => p.id !== playerId),
      plannedMatches: (prev.plannedMatches ?? []).filter(
        (match) => ![...match.teamA, ...match.teamB].includes(playerId),
      ),
    }));
    if (removesPlan) onNotify('Đã xóa trận dự kiến có người chơi vừa bị xóa');
  };

  const saveEditPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlayer || !editingPlayer.name.trim()) return;
    onUpdateSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      players: prev.players.map((p) =>
        p.id === editingPlayer.id
          ? { ...editingPlayer, name: editingPlayer.name.trim() }
          : p,
      ),
    }));
    setEditingPlayer(null);
  };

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
      {/* Thước đo công bằng */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Scale size={16} color="var(--primary)" />
            Độ cân bằng số trận
          </h2>
          <span
            className={`badge ${matchDiff <= 1 ? 'badge-green' : 'badge-amber'}`}
          >
            {activePlayers.length === 0
              ? 'Chưa có người'
              : matchDiff <= 1
                ? 'Rất đều (chênh ≤ 1)'
                : `Chênh ${matchDiff} trận`}
          </span>
        </div>
        <div className="grid-3">
          <div className="stat-tile">
            <div className="stat-tile-val tabular-nums">{activePlayers.length}</div>
            <div className="stat-tile-lbl">Đang có mặt</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-val tabular-nums">{minMatches}</div>
            <div className="stat-tile-lbl">Ít trận nhất</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-val tabular-nums">{maxMatches}</div>
            <div className="stat-tile-lbl">Nhiều trận nhất</div>
          </div>
        </div>
      </div>

      {/* Form thêm người */}
      <form className="card" onSubmit={handleAddPlayers}>
        <div className="card-header">
          <h2 className="card-title">
            <UserPlus size={16} color="var(--primary)" />
            Thêm người chơi
          </h2>
          {session.players.length === 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleLoadSample}
            >
              <Sparkles size={14} />
              Nhóm mẫu 8 người
            </button>
          )}
        </div>

        <div style={{ marginBottom: 10 }}>
          <label className="field-label" htmlFor="add-player-names">
            Tên người chơi (nhập nhiều tên cách nhau bởi dấu phẩy)
          </label>
          <input
            id="add-player-names"
            className="input"
            type="text"
            placeholder="VD: Minh Anh, Tuấn, Hương, Bảo..."
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: 10 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span className="field-label">Trình độ (1–10): {skillInput}</span>
          </div>
          <div className="chip-row" style={{ marginBottom: 6 }}>
            {SKILL_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className={`chip ${skillInput === preset.value ? 'active' : ''}`}
                onClick={() => setSkillInput(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={skillInput}
            onChange={(e) => setSkillInput(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--primary)' }}
          />
        </div>

        <div style={{ marginBottom: 10 }}>
          <span className="field-label">Giới tính (dùng để ưu tiên đôi nam nữ)</span>
          <div className="segmented">
            {([
              { value: '', label: 'Chưa chọn' },
              { value: 'M', label: 'Nam' },
              { value: 'F', label: 'Nữ' },
            ] as const).map((option) => (
              <button
                key={option.value || 'unspecified'}
                type="button"
                className={`segmented-btn ${genderInput === option.value ? 'active' : ''}`}
                onClick={() => setGenderInput(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <span className="field-label">Phân loại đóng tiền</span>
          <div className="segmented">
            {(['regular', 'guest', 'free'] as PaymentRole[]).map((role) => (
              <button
                key={role}
                type="button"
                className={`segmented-btn ${roleInput === role ? 'active' : ''}`}
                onClick={() => setRoleInput(role)}
              >
                {ROLE_LABELS[role]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!nameInput.trim()}
        >
          <UserPlus size={16} />
          Thêm vào buổi đánh
        </button>
      </form>

      {/* Danh sách người chơi */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Users size={16} color="var(--primary)" />
            Danh sách ({session.players.length})
          </h3>
          {session.players.length > 0 && session.players.length < 4 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleLoadSample}
            >
              + Thêm 8 mẫu
            </button>
          )}
        </div>

        {session.players.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Chưa có ai trong danh sách. Hãy nhập tên ở trên hoặc bấm &ldquo;Nhóm mẫu 8 người&rdquo; để dùng thử ngay.
          </p>
        ) : (
          <div className="list-stack">
            {session.players.map((p) => {
              const st = stats[p.id];
              return (
                <div
                  key={p.id}
                  className={`player-row ${!p.isActive ? 'inactive' : ''}`}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: 14.5 }}>
                        {p.name}
                      </span>
                      <span className="badge badge-green">Trình {p.skill}</span>
                      {p.gender && (
                        <span className="badge badge-gray">
                          {p.gender === 'M' ? 'Nam' : 'Nữ'}
                        </span>
                      )}
                      <span
                        className={`badge ${
                          p.paymentRole === 'guest'
                            ? 'badge-amber'
                            : p.paymentRole === 'free'
                              ? 'badge-lime'
                              : 'badge-gray'
                        }`}
                      >
                        {ROLE_LABELS[p.paymentRole]}
                      </span>
                      {st?.isCurrentlyPlaying && (
                        <span className="badge badge-green">Đang đánh</span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        marginTop: 3,
                      }}
                    >
                      Số trận: <strong>{st?.matchesPlayed ?? 0}</strong> · Thắng{' '}
                      {st?.wins ?? 0} / Thua {st?.losses ?? 0}
                      {!p.isActive && ' · Đang tạm nghỉ'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => toggleActive(p.id)}
                      title={p.isActive ? 'Tạm nghỉ' : 'Quay lại sân'}
                    >
                      {p.isActive ? (
                        <PauseCircle size={17} />
                      ) : (
                        <PlayCircle size={17} color="var(--primary)" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingPlayer({ ...p })}
                      title="Sửa thông tin"
                    >
                      <Edit3 size={16} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => deletePlayer(p.id)}
                      title="Xóa người chơi"
                    >
                      <Trash2 size={16} color="var(--danger)" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal sửa người chơi */}
      {editingPlayer && (
        <div
          className="modal-backdrop"
          onClick={() => setEditingPlayer(null)}
        >
          <form
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveEditPlayer}
          >
            <div className="card-header">
              <h3 className="card-title">Sửa người chơi</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingPlayer(null)}
              >
                Đóng
              </button>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field-label">Tên</label>
              <input
                className="input"
                type="text"
                value={editingPlayer.name}
                onChange={(e) =>
                  setEditingPlayer({ ...editingPlayer, name: e.target.value })
                }
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <span className="field-label">Giới tính</span>
              <div className="segmented">
                {([
                  { value: '', label: 'Chưa chọn' },
                  { value: 'M', label: 'Nam' },
                  { value: 'F', label: 'Nữ' },
                ] as const).map((option) => (
                  <button
                    key={option.value || 'unspecified'}
                    type="button"
                    className={`segmented-btn ${editingPlayer.gender === option.value ? 'active' : ''}`}
                    onClick={() =>
                      setEditingPlayer({
                        ...editingPlayer,
                        gender: option.value || undefined,
                      })
                    }
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field-label">
                Trình độ: {editingPlayer.skill}/10
              </label>
              <input
                type="range"
                min={1}
                max={10}
                value={editingPlayer.skill}
                onChange={(e) =>
                  setEditingPlayer({
                    ...editingPlayer,
                    skill: Number(e.target.value),
                  })
                }
                style={{ width: '100%', accentColor: 'var(--primary)' }}
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <span className="field-label">Vai trò tính tiền</span>
              <div className="segmented">
                {(
                  ['regular', 'guest', 'free', 'custom'] as PaymentRole[]
                ).map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={`segmented-btn ${editingPlayer.paymentRole === role ? 'active' : ''}`}
                    onClick={() =>
                      setEditingPlayer({ ...editingPlayer, paymentRole: role })
                    }
                  >
                    {ROLE_LABELS[role]}
                  </button>
                ))}
              </div>
            </div>

            {editingPlayer.paymentRole === 'custom' && (
              <div style={{ marginBottom: 12 }}>
                <label className="field-label">Số tiền riêng (VNĐ)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={1000}
                  value={editingPlayer.customAmount ?? 0}
                  onChange={(e) =>
                    setEditingPlayer({
                      ...editingPlayer,
                      customAmount: Number(e.target.value),
                    })
                  }
                />
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block">
              Lưu thay đổi
            </button>
          </form>
        </div>
      )}
      </fieldset>
    </>
  );
};

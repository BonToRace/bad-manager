import { useEffect, useState } from 'react';
import { HostAccountSummary, fetchHostAccounts, updateHostAccount } from '../utils/cloudApi';

interface HostManagementPanelProps {
  onClose: () => void;
}

export function HostManagementPanel({ onClose }: HostManagementPanelProps) {
  const [hosts, setHosts] = useState<HostAccountSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<{
    username: string;
    password: string;
  } | null>(null);

  const loadHosts = async () => {
    setLoading(true);
    const result = await fetchHostAccounts();
    setHosts(result.hosts ?? []);
    setError(result.error ?? null);
    setLoading(false);
  };

  useEffect(() => {
    void loadHosts();
  }, []);

  const updateHost = async (
    host: HostAccountSummary,
    changes: { plan?: 'free' | 'pro'; isActive?: boolean; newPassword?: string },
  ) => {
    setUpdatingId(host.id);
    setError(null);
    const result = await updateHostAccount(host.id, changes);
    if (result.host) {
      const updatedHost = result.host;
      setHosts((current) =>
        current.map((item) => (item.id === host.id ? updatedHost : item)),
      );
      if (changes.newPassword) {
        setTemporaryPassword({
          username: host.username,
          password: changes.newPassword,
        });
      }
    } else {
      setError(result.error ?? 'Không thể cập nhật host');
    }
    setUpdatingId(null);
  };

  const copyTemporaryPassword = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword.password);
    } catch {
      setError('Không thể sao chép mật khẩu tạm thời');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(event) => event.stopPropagation()}>
        <div className="card-header">
          <h3 className="card-title">Quản lý tài khoản Host</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
          Gói Free/Pro được admin cập nhật thủ công trong giai đoạn pilot; chưa thu phí hoặc giới hạn tính năng tự động.
        </p>

        {temporaryPassword && (
          <div
            className="card"
            style={{ marginBottom: 12, background: '#ecfdf5', borderColor: '#6ee7b7' }}
          >
            <strong style={{ fontSize: 13 }}>
              Mật khẩu tạm cho @{temporaryPassword.username}
            </strong>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <input
                className="input"
                readOnly
                value={temporaryPassword.password}
                aria-label="Mật khẩu tạm thời"
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void copyTemporaryPassword()}
              >
                Copy
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
              Hãy gửi riêng cho host; phiên đăng nhập cũ đã bị thu hồi.
            </div>
          </div>
        )}

        {error && (
          <div
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Đang tải danh sách...</p>
        ) : hosts.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Chưa có host đăng ký.</p>
        ) : (
          <div className="list-stack">
            {hosts.map((host) => (
              <div
                key={host.id}
                className="player-row"
                style={{ alignItems: 'center', flexWrap: 'wrap' }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>@{host.username}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    Tham gia {new Date(host.createdAt).toLocaleDateString('vi-VN')}
                    {' · '}
                    {host.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                  </div>
                </div>
                <select
                  className="input"
                  aria-label={`Gói của host ${host.username}`}
                  value={host.plan}
                  disabled={updatingId === host.id}
                  style={{ width: 92, padding: '7px 8px' }}
                  onChange={(event) =>
                    void updateHost(host, {
                      plan: event.target.value === 'pro' ? 'pro' : 'free',
                    })
                  }
                >
                  <option value="free">Free</option>
                  <option value="pro">Pro</option>
                </select>
                <button
                  type="button"
                  className={`btn btn-sm ${host.isActive ? 'btn-danger-soft' : 'btn-secondary'}`}
                  disabled={updatingId === host.id}
                  onClick={() => void updateHost(host, { isActive: !host.isActive })}
                >
                  {host.isActive ? 'Khóa' : 'Mở'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={updatingId === host.id}
                  onClick={() => {
                    if (!window.confirm(`Đặt lại mật khẩu cho @${host.username}?`)) return;
                    const password = crypto.randomUUID().replace(/-/g, '');
                    void updateHost(host, { newPassword: password });
                  }}
                >
                  Đặt lại mật khẩu
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

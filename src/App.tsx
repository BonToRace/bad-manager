import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Users,
  Wallet,
  Trophy,
  Edit3,
  MapPin,
  Cloud,
  HardDrive,
  UserCheck,
  UserPlus,
  LogOut,
  Eye,
  RefreshCw,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { BadmintonSession, Match, PublicSessionView } from './types';
import { computePlayerStats } from './utils/matchmaking';
import { buildPublicSessionView } from './utils/publicView';
import { calculateSessionBill, formatVnd } from './utils/billing';
import {
  AppState,
  createEmptySession,
  createNewSession,
  generateId,
  loadAppState,
  saveAppState,
  savePreferences,
} from './utils/storage';
import {
  changeManagerPassword,
  deleteSessionFromCloud,
  fetchCloudBootstrap,
  getSavedAuthUsername,
  loginManagerAccount,
  registerManagerAccount,
  saveAuthSession,
  saveSessionsToCloud,
  SyncBackend,
} from './utils/cloudApi';
import { CourtsTab } from './components/CourtsTab';
import { PlayersTab } from './components/PlayersTab';
import { BillingTab } from './components/BillingTab';
import { LeaderboardHistoryTab } from './components/LeaderboardHistoryTab';
import { PublicViewerPortal } from './components/PublicViewerPortal';
import { HostManagementPanel } from './components/HostManagementPanel';

type TabKey = 'courts' | 'players' | 'billing' | 'leaderboard';

export function App() {
  const [appState, setAppState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<TabKey>('courts');
  const [toast, setToast] = useState<string | null>(null);
  const [showSessionModal, setShowSessionModal] = useState(false);

  // Cloud D1 & Account Auth state
  const [syncBackend, setSyncBackend] = useState<SyncBackend>('checking');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'synced' | 'error'>('idle');
  const [accountConfigured, setAccountConfigured] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [adminUsername, setAdminUsername] = useState<string | null>(() =>
    getSavedAuthUsername() || null,
  );
  const [accountRole, setAccountRole] = useState<'admin' | 'host' | null>(null);
  const [hostUsername, setHostUsername] = useState<string | null>(null);
  const [cloudPublicView, setCloudPublicView] = useState<PublicSessionView | null>(null);
  const [previewGuestMode, setPreviewGuestMode] = useState(false);

  // Account Modal
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showHostManagement, setShowHostManagement] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsernameInput, setAuthUsernameInput] = useState('');
  const [authPasswordInput, setAuthPasswordInput] = useState('');
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const pendingSyncTimer = useRef<number | null>(null);
  const pendingSessionsMap = useRef<Map<string, BadmintonSession>>(new Map());
  const lastBootstrapError = useRef<string | null>(null);
  const latestStateRef = useRef(appState);
  latestStateRef.current = appState;

  const isPublicLocked =
    syncBackend === 'cloud' &&
    !isAuthenticated &&
    (accountConfigured || new URLSearchParams(window.location.search).has('host'));

  useEffect(() => {
    saveAppState(appState);
  }, [appState]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeSession = useMemo(() => {
    return (
      appState.sessions.find((s) => s.id === appState.activeSessionId) ??
      appState.sessions[0]
    );
  }, [appState]);

  const stats = useMemo(
    () => computePlayerStats(activeSession.players, activeSession.matches),
    [activeSession.players, activeSession.matches],
  );

  useEffect(() => {
    savePreferences({
      courtCount: activeSession.courtCount,
      matchFormat: activeSession.matchFormat,
      matchmakingMode: activeSession.matchmakingMode,
    });
  }, [
    activeSession.courtCount,
    activeSession.matchFormat,
    activeSession.matchmakingMode,
  ]);

  const syncFromCloud = useCallback(async () => {
    const boot = await fetchCloudBootstrap();
    if (boot.error) {
      if (lastBootstrapError.current !== boot.error) setToast(boot.error);
      lastBootstrapError.current = boot.error;
    } else {
      lastBootstrapError.current = null;
    }
    if (boot.backend === 'local') {
      setSyncBackend('local');
      setAccountConfigured(false);
      setIsAuthenticated(true);
      return;
    }

    setSyncBackend('cloud');
    setAccountConfigured(boot.accountConfigured);
    setCloudPublicView(boot.publicView);
    setAccountRole(boot.role);
    setHostUsername(boot.hostUsername);
    if (boot.adminUsername) {
      setAdminUsername(boot.adminUsername);
    }

    if (!boot.authenticated && boot.accountConfigured) {
      // Token hết hạn hoặc chưa đăng nhập
      saveAuthSession('', '');
      setAdminUsername(null);
      setIsAuthenticated(false);
      return;
    }

    if (boot.authenticated) {
      savePreferences(
        boot.preferences ?? {
          courtCount: 2,
          matchFormat: 'doubles',
          matchmakingMode: 'fair_mix',
        },
      );
    }

    if (boot.sessions.length > 0) {
      const nextActiveId =
        boot.activeSessionId &&
        boot.sessions.some((s) => s.id === boot.activeSessionId)
          ? boot.activeSessionId
          : boot.sessions[0].id;
      setAppState({
        activeSessionId: nextActiveId,
        sessions: boot.sessions,
      });
      setSyncStatus('synced');
      setIsAuthenticated(true);
    } else if (boot.authenticated) {
      const newSession = createNewSession('Buổi cầu lông mới');
      setAppState({ activeSessionId: newSession.id, sessions: [newSession] });
      const res = await saveSessionsToCloud({
        sessions: [newSession],
        activeSessionId: newSession.id,
        preferences: {
          courtCount: newSession.courtCount,
          matchFormat: newSession.matchFormat,
          matchmakingMode: newSession.matchmakingMode,
        },
      });
      setSyncStatus(res.ok ? 'synced' : 'error');
      setIsAuthenticated(true);
    } else {
      setSyncStatus('synced');
      setIsAuthenticated(false);
    }
  }, []);

  useEffect(() => {
    void syncFromCloud();
  }, [syncFromCloud]);

  // Tự động làm mới mỗi 15 giây khi ở cổng xem công khai trên Cloud
  useEffect(() => {
    if (!isPublicLocked) return;
    const timer = window.setInterval(() => {
      void syncFromCloud();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isPublicLocked, syncFromCloud]);

  const flushCloudQueue = useCallback(
    async (explicitActiveId?: string, replaceAll = false) => {
      if (syncBackend !== 'cloud' || isPublicLocked) return;
      const toSave = Array.from(pendingSessionsMap.current.values());
      if (toSave.length === 0 && !replaceAll) return;
      pendingSessionsMap.current.clear();

      setSyncStatus('saving');
      const current = latestStateRef.current;
      const currentActive =
        current.sessions.find(
          (s) => s.id === (explicitActiveId ?? current.activeSessionId),
        ) ?? current.sessions[0];

      const res = await saveSessionsToCloud({
        sessions: replaceAll ? current.sessions : toSave,
        activeSessionId: explicitActiveId ?? current.activeSessionId,
        preferences: currentActive
          ? {
              courtCount: currentActive.courtCount,
              matchFormat: currentActive.matchFormat,
              matchmakingMode: currentActive.matchmakingMode,
            }
          : undefined,
        replaceAll,
      });

      if (res.ok) {
        setSyncStatus('synced');
      } else {
        setSyncStatus('error');
        if (res.status === 401) {
          saveAuthSession('', '');
          setIsAuthenticated(false);
          setShowAuthModal(true);
        }
        setToast(res.error ?? 'Lỗi đồng bộ Cloudflare D1');
      }
    },
    [syncBackend, isPublicLocked],
  );

  const scheduleCloudSave = useCallback(
    (sessionsToQueue: BadmintonSession[], immediate = false, nextActiveId?: string) => {
      if (syncBackend !== 'cloud' || isPublicLocked) return;
      for (const s of sessionsToQueue) {
        pendingSessionsMap.current.set(s.id, s);
      }
      if (pendingSyncTimer.current) {
        window.clearTimeout(pendingSyncTimer.current);
        pendingSyncTimer.current = null;
      }
      if (immediate) {
        void flushCloudQueue(nextActiveId);
      } else {
        setSyncStatus('saving');
        pendingSyncTimer.current = window.setTimeout(() => {
          void flushCloudQueue(nextActiveId);
        }, 450);
      }
    },
    [syncBackend, isPublicLocked, flushCloudQueue],
  );

  const updateActiveSession = (
    updater: (prev: BadmintonSession) => BadmintonSession,
  ) => {
    if (activeSession.isArchived) {
      setToast('Buổi này đã kết thúc và đang ở chế độ chỉ xem');
      return;
    }

    setAppState((prev) => {
      let updatedSession: BadmintonSession | null = null;
      const nextSessions = prev.sessions.map((s) => {
        if (s.id === activeSession.id) {
          updatedSession = updater(s);
          return updatedSession;
        }
        return s;
      });
      if (updatedSession) {
        scheduleCloudSave([updatedSession], false, prev.activeSessionId);
      }
      return {
        ...prev,
        sessions: nextSessions,
      };
    });
  };

  const handleStartMatches = (
    lineups: Array<{
      courtNumber: number;
      teamA: string[];
      teamB: string[];
      plannedMatchId?: string;
    }>,
  ) => {
    updateActiveSession((prev) => {
      let nextSeq = prev.matches.reduce(
        (max, m) => Math.max(max, m.sequence),
        0,
      );
      const newMatches: Match[] = lineups.map((item) => {
        nextSeq += 1;
        return {
          id: generateId(),
          sequence: nextSeq,
          courtNumber: item.courtNumber,
          teamA: item.teamA,
          teamB: item.teamB,
          scoreA: 0,
          scoreB: 0,
          status: 'playing',
          startedAt: Date.now(),
        };
      });
      return {
        ...prev,
        updatedAt: Date.now(),
        matches: [...prev.matches, ...newMatches],
        plannedMatches: (prev.plannedMatches ?? []).filter(
          (match) =>
            !lineups.some((lineup) => lineup.plannedMatchId === match.id),
        ),
      };
    });
    setToast(
      lineups.length > 1
        ? `Đã ghép ${lineups.length} sân đấu!`
        : `Đã bắt đầu trận trên Sân ${lineups[0].courtNumber}!`,
    );
  };

  const handleFinishMatch = (matchId: string) => {
    updateActiveSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      matches: prev.matches.map((m) =>
        m.id === matchId
          ? { ...m, status: 'finished', finishedAt: Date.now() }
          : m,
      ),
    }));
    setToast('Đã lưu kết quả trận đấu');
  };

  const handleCancelMatch = (matchId: string) => {
    const wasFinished = activeSession.matches.some(
      (match) => match.id === matchId && match.status === 'finished',
    );
    updateActiveSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      matches: prev.matches.filter((match) => match.id !== matchId),
    }));
    setToast(
      wasFinished
        ? 'Đã xóa trận khỏi lịch sử, thống kê và chia tiền'
        : 'Đã hủy trận, kết quả sẽ không được lưu',
    );
  };

  const handleUpdateScore = (matchId: string, side: 'A' | 'B', value: number) => {
    updateActiveSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      matches: prev.matches.map((m) => {
        if (m.id !== matchId) return m;
        return side === 'A' ? { ...m, scoreA: value } : { ...m, scoreB: value };
      }),
    }));
  };

  const handleSwapMatchPlayers = (
    matchId: string,
    teamA: string[],
    teamB: string[],
  ) => {
    updateActiveSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      matches: prev.matches.map((m) =>
        m.id === matchId ? { ...m, teamA, teamB } : m,
      ),
    }));
  };

  const handleUpdateFinishedScore = (
    matchId: string,
    scoreA: number,
    scoreB: number,
  ) => {
    updateActiveSession((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      matches: prev.matches.map((m) =>
        m.id === matchId ? { ...m, scoreA, scoreB } : m,
      ),
    }));
    setToast('Đã cập nhật tỷ số');
  };

  const handleCreateSession = (title: string, carryOverPlayers: boolean) => {
    const cleanTitle =
      title.trim() ||
      `Đợt ${appState.sessions.length + 1} - ${new Date().toLocaleDateString('vi-VN')}`;
    const newSession = createNewSession(
      cleanTitle,
      carryOverPlayers ? activeSession.players : [],
      carryOverPlayers
        ? {
            courtInputMode: activeSession.billing.courtInputMode,
            courtTotalAmount: activeSession.billing.courtTotalAmount,
            courtHours: activeSession.billing.courtHours,
            courtHourlyRate: activeSession.billing.courtHourlyRate,
            shuttlePrice: activeSession.billing.shuttlePrice,
            guestPricingMode: activeSession.billing.guestPricingMode,
            guestFixedAmount: activeSession.billing.guestFixedAmount,
            guestMultiplier: activeSession.billing.guestMultiplier,
            roundTo: activeSession.billing.roundTo,
            bankNote: activeSession.billing.bankNote,
          }
        : undefined,
      carryOverPlayers ? activeSession.courtCount : undefined,
    );

    const now = Date.now();
    const archivedCurrent: BadmintonSession = activeSession.isArchived
      ? activeSession
      : {
          ...activeSession,
          isArchived: true,
          endedAt: now,
          updatedAt: now,
        };

    setAppState((prev) => ({
      activeSessionId: newSession.id,
      sessions: [
        newSession,
        ...prev.sessions.map((s) =>
          s.id === activeSession.id ? archivedCurrent : s,
        ),
      ],
    }));

    scheduleCloudSave([newSession, archivedCurrent], true, newSession.id);
    setToast(`Đã lưu "${activeSession.title}" & mở "${cleanTitle}"`);
  };

  const handleEndSession = () => {
    if (activeSession.isArchived) {
      setToast('Buổi này đã kết thúc và đang ở chế độ chỉ xem');
      return;
    }

    const bill = calculateSessionBill(activeSession, stats);
    const playingMatches = activeSession.matches.filter(
      (match) => match.status === 'playing',
    ).length;
    if (
      !window.confirm(
        `Trước khi chốt, hãy kiểm tra tab "Chia tiền"${playingMatches > 0 ? ` và hoàn tất hoặc hủy ${playingMatches} trận đang chơi` : ''}. Tổng chi hiện tại là ${formatVnd(bill.netTotal)}; số tiền và trạng thái đã thu được tự động lưu, không cần nút lưu riêng.\n\nKết thúc "${activeSession.title}" sẽ khóa buổi này ở chế độ chỉ xem và làm mới màn hình khách. Bạn vẫn có thể xóa buổi thủ công trong Lịch sử. Tiếp tục?`,
      )
    ) {
      return;
    }

    const now = Date.now();
    const archivedCurrent: BadmintonSession = {
      ...activeSession,
      isArchived: true,
      endedAt: activeSession.endedAt ?? now,
      updatedAt: now,
    };
    const emptySession = createEmptySession(
      activeSession.courtCount,
      activeSession.matchFormat,
      activeSession.matchmakingMode,
    );

    setAppState((prev) => ({
      activeSessionId: emptySession.id,
      sessions: [
        emptySession,
        ...prev.sessions.map((session) =>
          session.id === activeSession.id ? archivedCurrent : session,
        ),
      ],
    }));

    scheduleCloudSave([emptySession, archivedCurrent], true, emptySession.id);
    setToast('Đã kết thúc buổi; link khách đã được làm mới');
  };

  const handleDeleteSession = (id: string) => {
    setAppState((prev) => {
      const remaining = prev.sessions.filter((s) => s.id !== id);
      if (remaining.length === 0) return prev;
      return {
        activeSessionId:
          prev.activeSessionId === id ? remaining[0].id : prev.activeSessionId,
        sessions: remaining,
      };
    });
    if (syncBackend === 'cloud') {
      void deleteSessionFromCloud(id).then((res) => {
        if (!res.ok) {
          setToast(res.error ?? 'Lỗi xóa đợt trên D1');
          void syncFromCloud();
        }
      });
    }
    setToast('Đã xóa buổi đánh');
  };

  const handleSelectSession = (id: string) => {
    setAppState((prev) => {
      if (syncBackend === 'cloud') {
        const target = prev.sessions.find((s) => s.id === id);
        if (target && !target.isArchived) {
          scheduleCloudSave([target], true, id);
        }
      }
      return { ...prev, activeSessionId: id };
    });
    setToast('Đã chuyển buổi đánh');
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caulong-backup-${activeSession.date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Đã xuất file sao lưu JSON');
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as AppState;
      if (
        !parsed ||
        !Array.isArray(parsed.sessions) ||
        parsed.sessions.length === 0
      ) {
        setToast('File backup không hợp lệ');
        return;
      }
      const currentArchived = new Map(
        appState.sessions
          .filter((session) => session.isArchived)
          .map((session) => [session.id, session]),
      );
      const incomingIds = new Set(parsed.sessions.map((session) => session.id));
      const importedSessions = [
        ...parsed.sessions.map(
          (session) => currentArchived.get(session.id) ?? session,
        ),
        ...appState.sessions.filter(
          (session) => session.isArchived && !incomingIds.has(session.id),
        ),
      ];
      const requestedActiveId = parsed.activeSessionId || importedSessions[0].id;
      const nextActive =
        importedSessions.find(
          (session) =>
            session.id === requestedActiveId && !session.isArchived,
        )?.id ??
        importedSessions.find((session) => !session.isArchived)?.id ??
        requestedActiveId;
      setAppState({
        activeSessionId: nextActive,
        sessions: importedSessions,
      });
      if (syncBackend === 'cloud') {
        const cloudImportSessions = importedSessions.filter(
          (session) =>
            !session.isArchived || !currentArchived.has(session.id),
        );
        void saveSessionsToCloud({
          sessions: cloudImportSessions,
          activeSessionId: nextActive,
          replaceAll: true,
        }).then((res) => {
          setSyncStatus(res.ok ? 'synced' : 'error');
        });
      }
      setToast(`Đã khôi phục ${importedSessions.length} buổi đánh!`);
    } catch {
      setToast('Không đọc được file JSON');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    const res = await loginManagerAccount({
      username: authUsernameInput,
      password: authPasswordInput,
    });
    setAuthBusy(false);
    if (!res.ok || !res.token || !res.username) {
      setAuthError(res.error ?? 'Đăng nhập thất bại');
      return;
    }
    saveAuthSession(res.token, res.username);
    setAdminUsername(res.username);
    setAccountRole(res.role ?? null);
    setPreviewGuestMode(false);
    setAuthPasswordInput('');
    setShowAuthModal(false);
    setToast(`Xin chào @${res.username}!`);
    void syncFromCloud();
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    const res = await registerManagerAccount({
      username: authUsernameInput,
      password: authPasswordInput,
    });
    setAuthBusy(false);
    if (!res.ok || !res.token || !res.username) {
      setAuthError(res.error ?? 'Không thể tạo tài khoản');
      return;
    }
    saveAuthSession(res.token, res.username);
    setAccountConfigured(true);
    setAdminUsername(res.username);
    setAccountRole(res.role ?? null);
    setAuthPasswordInput('');
    setShowAuthModal(false);
    setToast(`Đã tạo Acc quản lý @${res.username}!`);
    void syncFromCloud();
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    const res = await changeManagerPassword({
      currentPassword: currentPasswordInput,
      newPassword: newPasswordInput,
    });
    setAuthBusy(false);
    if (!res.ok || !res.token || !res.username) {
      setAuthError(res.error ?? 'Không thể đổi mật khẩu');
      return;
    }
    saveAuthSession(res.token, res.username);
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setShowAuthModal(false);
    setToast('Đã đổi mật khẩu thành công!');
  };

  const handleLogout = () => {
    saveAuthSession('', '');
    setIsAuthenticated(false);
    setAdminUsername(null);
    setAccountRole(null);
    if (hostUsername) {
      window.history.replaceState(null, '', `/?host=${encodeURIComponent(hostUsername)}`);
      setCloudPublicView(buildPublicSessionView(activeSession));
    }
    setShowAuthModal(false);
    setToast('Đã đăng xuất Acc quản lý');
  };

  const playingMatches = activeSession.matches.filter(
    (m) => m.status === 'playing',
  );
  const playingCount = playingMatches.length;
  const maxPlayingCourt = playingMatches.reduce(
    (max, m) => Math.max(max, m.courtNumber),
    0,
  );

  const handleSetModalCourtCount = (rawValue: number) => {
    const next = Math.max(1, Math.min(20, Math.round(rawValue || 1)));
    if (next < maxPlayingCourt) {
      setToast(`Sân ${maxPlayingCourt} đang thi đấu, hãy kết thúc trận trước khi giảm`);
      return;
    }
    updateActiveSession((prev) => ({
      ...prev,
      courtCount: next,
      updatedAt: Date.now(),
    }));
  };

  const renderAuthModal = () =>
    showAuthModal ? (
      <div
        className="modal-backdrop"
        onClick={() => setShowAuthModal(false)}
      >
        <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="card-header">
            <h3 className="card-title">
              {isPublicLocked
                ? authMode === 'register'
                  ? 'Tạo tài khoản Host'
                  : 'Đăng nhập tài khoản'
                : !accountConfigured
                  ? 'Tài khoản Host'
                  : `Tài khoản @${adminUsername ?? 'admin'}`}
            </h3>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowAuthModal(false)}
            >
              Đóng
            </button>
          </div>

          {authError && (
            <div
              style={{
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                padding: '8px 10px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 12,
              }}
            >
              {authError}
            </div>
          )}

          {isPublicLocked && authMode === 'login' ? (
            <form onSubmit={handleLoginSubmit}>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
                Đăng nhập để quản lý buổi đánh. Người chơi chỉ cần mở link công khai, không cần tạo tài khoản.
              </p>
              <div style={{ marginBottom: 10 }}>
                <label className="field-label">Tên đăng nhập</label>
                <input
                  className="input"
                  type="text"
                  autoFocus
                  placeholder="VD: admin"
                  value={authUsernameInput}
                  onChange={(e) => setAuthUsernameInput(e.target.value)}
                />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label className="field-label">Mật khẩu</label>
                <input
                  className="input"
                  type="password"
                  placeholder="Nhập mật khẩu..."
                  value={authPasswordInput}
                  onChange={(e) => setAuthPasswordInput(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={
                  authBusy ||
                  !authUsernameInput.trim() ||
                  !authPasswordInput ||
                  authPasswordInput.length > 128
                }
              >
                {authBusy ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                style={{ marginTop: 8 }}
                onClick={() => {
                  setAuthError(null);
                  setAuthMode('register');
                }}
              >
                Tạo tài khoản Host mới
              </button>
            </form>
          ) : (isPublicLocked && authMode === 'register') || !accountConfigured ? (
            <form onSubmit={handleRegisterSubmit}>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
                Tạo tài khoản Host để quản lý các buổi đánh riêng. Người chơi không cần tài khoản; hãy chia sẻ link công khai sau khi đăng nhập.
              </p>
              <div style={{ marginBottom: 10 }}>
                <label className="field-label">Tên tài khoản (3-30 ký tự: a-z, 0-9, _ hoặc -)</label>
                <input
                  className="input"
                  type="text"
                  autoFocus
                  placeholder="VD: host_caulong"
                  value={authUsernameInput}
                  onChange={(e) => setAuthUsernameInput(e.target.value)}
                />
              </div>
              <div style={{ marginBottom: 12 }}>
                <label className="field-label">Mật khẩu (8-128 ký tự)</label>
                <input
                  className="input"
                  type="password"
                  placeholder="Nhập mật khẩu..."
                  value={authPasswordInput}
                  onChange={(e) => setAuthPasswordInput(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={
                  authBusy ||
                  !/^[a-z0-9_-]{3,30}$/i.test(authUsernameInput.trim()) ||
                  authPasswordInput.length < 8 ||
                  authPasswordInput.length > 128
                }
              >
                {authBusy ? 'Đang tạo...' : 'Tạo tài khoản Host'}
              </button>
              {isPublicLocked && (
                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    setAuthError(null);
                    setAuthMode('login');
                  }}
                >
                  Đã có tài khoản? Đăng nhập
                </button>
              )}
            </form>
          ) : (
            <div>
              <form onSubmit={handleChangePasswordSubmit} style={{ marginBottom: 12 }}>
                <div className="field-label" style={{ marginBottom: 8 }}>
                  Đổi mật khẩu tài khoản
                </div>
                <div style={{ marginBottom: 8 }}>
                  <input
                    className="input"
                    type="password"
                    placeholder="Mật khẩu hiện tại"
                    value={currentPasswordInput}
                    onChange={(e) => setCurrentPasswordInput(e.target.value)}
                  />
                </div>
                <div style={{ marginBottom: 10 }}>
                  <input
                    className="input"
                    type="password"
                    placeholder="Mật khẩu mới (8-128 ký tự)"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  disabled={
                    authBusy ||
                    !currentPasswordInput ||
                    newPasswordInput.length < 8 ||
                    newPasswordInput.length > 128
                  }
                >
                  {authBusy ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
                </button>
              </form>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                style={{ marginBottom: 8 }}
                onClick={() => {
                  setShowAuthModal(false);
                  setPreviewGuestMode(true);
                }}
              >
                <Eye size={15} />
                Xem thử giao diện Khách (Lịch & Chia tiền)
              </button>

              <button
                type="button"
                className="btn btn-danger-soft btn-block"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                Đăng xuất Acc
              </button>
            </div>
          )}
        </div>
      </div>
    ) : null;

  if (syncBackend === 'checking') {
    return (
      <div className="app-shell" style={{ padding: 24, textAlign: 'center' }}>
        Đang tải dữ liệu...
      </div>
    );
  }

  // Khi chưa đăng nhập Acc (trên Cloud D1) hoặc đang xem thử giao diện Khách:
  // Chỉ hiển thị 2 mục nhấn vào xem: Lịch thi đấu / Chia cặp & Chia tiền
  if (isPublicLocked || previewGuestMode) {
    const viewToShow = previewGuestMode
      ? buildPublicSessionView(activeSession)
      : cloudPublicView;

    return (
      <>
        {toast && <div className="toast">{toast}</div>}
        <PublicViewerPortal
          view={viewToShow}
          onRefresh={() => {
            void syncFromCloud();
            setToast('Đã cập nhật dữ liệu mới nhất');
          }}
          onOpenLogin={() => {
            setAuthError(null);
            setAuthMode('login');
            setShowAuthModal(true);
          }}
          onNotify={(msg) => setToast(msg)}
          isPreview={previewGuestMode}
          onExitPreview={() => setPreviewGuestMode(false)}
        />
        {renderAuthModal()}
      </>
    );
  }

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      <header className="top-header">
        <div className="top-header-row">
          <div className="brand-title">
            <div className="brand-badge">
              <img src="/icon.svg" alt="" width={24} height={24} />
            </div>
            <button
              type="button"
              className="session-title-btn"
              onClick={() => setShowSessionModal(true)}
            >
              <span className="session-title-main">
                {activeSession.title} <Edit3 size={12} style={{ opacity: 0.8 }} />
              </span>
              <span className="session-title-sub">
                {activeSession.date} · {activeSession.players.filter((p) => p.isActive).length}{' '}
                người sẵn sàng
              </span>
            </button>
          </div>

          <div className="header-pills">
            {syncBackend === 'cloud' ? (
              <>
                <button
                  type="button"
                  className="header-pill header-pill--icon-label"
                  aria-label="Làm mới dữ liệu từ D1"
                  onClick={() => {
                    void syncFromCloud();
                    setToast('Đã làm mới từ Cloudflare D1');
                  }}
                  title="Làm mới từ D1"
                >
                  {syncStatus === 'saving' ? (
                    <RefreshCw size={12} />
                  ) : (
                    <Cloud size={13} />
                  )}
                  <span>
                    {syncStatus === 'saving'
                      ? 'Lưu...'
                      : syncStatus === 'error'
                        ? 'Lỗi'
                        : 'D1'}
                  </span>
                </button>
                <button
                  type="button"
                  className="header-pill header-pill--icon-label"
                  title={accountConfigured ? `Tài khoản @${adminUsername ?? 'acc'}` : 'Tạo tài khoản'}
                  aria-label={accountConfigured ? `Tài khoản @${adminUsername ?? 'acc'}` : 'Tạo tài khoản'}
                  onClick={() => {
                    setAuthError(null);
                    setAuthMode('login');
                    setShowAuthModal(true);
                  }}
                >
                  {accountConfigured ? (
                    <>
                      <UserCheck size={12} />
                      <span>@{adminUsername ?? 'acc'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus size={12} />
                      <span>Tạo Acc</span>
                    </>
                  )}
                </button>
                {hostUsername && accountRole && (
                  <button
                    type="button"
                    className="header-pill header-pill--icon-label"
                    title="Sao chép link công khai cho người chơi"
                    aria-label="Chia sẻ link công khai"
                    onClick={() => {
                      const link = `${window.location.origin}/?host=${encodeURIComponent(hostUsername)}`;
                      void navigator.clipboard.writeText(link).then(
                        () => setToast('Đã sao chép link công khai cho người chơi'),
                        () => setToast('Không thể sao chép link tự động'),
                      );
                    }}
                  >
                    <Share2 size={12} />
                    <span>Chia sẻ</span>
                  </button>
                )}
                {accountRole === 'admin' && (
                  <button
                    type="button"
                    className="header-pill header-pill--icon-label"
                    onClick={() => setShowHostManagement(true)}
                    title="Quản lý tài khoản host"
                    aria-label="Quản lý tài khoản host"
                  >
                    <ShieldCheck size={12} />
                    <span>Hosts</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <span className="header-pill" title="Lưu trên trình duyệt">
                  <HardDrive size={12} />
                  Local
                </span>
                <button
                  type="button"
                  className="header-pill"
                  onClick={() => setPreviewGuestMode(true)}
                  title="Xem thử chế độ Khách (Lịch & Chia tiền)"
                >
                  <Eye size={12} />
                  <span>Khách</span>
                </button>
              </>
            )}

            <button
              type="button"
              className="header-pill"
              title={`${activeSession.courtCount} sân`}
              aria-label={`${activeSession.courtCount} sân, mở cài đặt buổi đánh`}
              onClick={() => setShowSessionModal(true)}
            >
              <MapPin size={13} />
              {activeSession.courtCount} sân
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {syncBackend === 'cloud' && !accountConfigured && (
          <div
            className="card"
            style={{
              background: '#ecfdf5',
              borderColor: '#6ee7b7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 12px',
            }}
          >
            <div style={{ fontSize: 12.5, color: '#065f46' }}>
              <strong>Chưa tạo Acc quản lý:</strong> Tạo tài khoản để khóa quyền sửa, chỉ cho khách nhấn xem Lịch & Chia tiền.
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flexShrink: 0 }}
              onClick={() => {
                setAuthError(null);
                setShowAuthModal(true);
              }}
            >
              <UserPlus size={13} />
              Tạo Acc
            </button>
          </div>
        )}

        {activeTab === 'courts' && (
          <CourtsTab
            session={activeSession}
            stats={stats}
            onUpdateSession={updateActiveSession}
            onStartMatches={handleStartMatches}
            onFinishMatch={handleFinishMatch}
            onCancelMatch={handleCancelMatch}
            onUpdateScore={handleUpdateScore}
            onSwapMatchPlayers={handleSwapMatchPlayers}
            onGoToPlayersTab={() => setActiveTab('players')}
            onNotify={(msg) => setToast(msg)}
            onSaveWaveAndNew={handleCreateSession}
            onEndSession={handleEndSession}
          />
        )}

        {activeTab === 'players' && (
          <PlayersTab
            session={activeSession}
            stats={stats}
            onUpdateSession={updateActiveSession}
            onNotify={(msg) => setToast(msg)}
          />
        )}

        {activeTab === 'billing' && (
          <BillingTab
            session={activeSession}
            stats={stats}
            onUpdateSession={updateActiveSession}
            onNotify={(msg) => setToast(msg)}
          />
        )}

        {activeTab === 'leaderboard' && (
          <LeaderboardHistoryTab
            sessions={appState.sessions}
            activeSession={activeSession}
            stats={stats}
            onSelectSession={handleSelectSession}
            onCreateSession={handleCreateSession}
            onDeleteSession={handleDeleteSession}
            onUpdateMatchScore={handleUpdateFinishedScore}
            onDeleteMatch={handleCancelMatch}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Điều hướng chính">
        <div className="bottom-nav-inner">
          <button
            type="button"
            className={`nav-item ${activeTab === 'courts' ? 'active' : ''}`}
            onClick={() => setActiveTab('courts')}
          >
            <LayoutGrid size={20} />
            <span>
              Sân đấu{playingCount > 0 ? ` (${playingCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'players' ? 'active' : ''}`}
            onClick={() => setActiveTab('players')}
          >
            <Users size={20} />
            <span>Người ({activeSession.players.length})</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'billing' ? 'active' : ''}`}
            onClick={() => setActiveTab('billing')}
          >
            <Wallet size={20} />
            <span>Chia tiền</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('leaderboard')}
          >
            <Trophy size={20} />
            <span>Xếp hạng</span>
          </button>
        </div>
      </nav>

      {/* Modal thiết lập nhanh buổi đánh */}
      {showSessionModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowSessionModal(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h3 className="card-title">Thiết lập buổi đánh</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowSessionModal(false)}
              >
                Đóng
              </button>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field-label">Tên buổi đánh</label>
              <input
                className="input"
                type="text"
                value={activeSession.title}
                onChange={(e) =>
                  updateActiveSession((prev) => ({
                    ...prev,
                    title: e.target.value,
                    updatedAt: Date.now(),
                  }))
                }
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="field-label">Ngày</label>
              <input
                className="input"
                type="date"
                value={activeSession.date}
                onChange={(e) =>
                  updateActiveSession((prev) => ({
                    ...prev,
                    date: e.target.value,
                    updatedAt: Date.now(),
                  }))
                }
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <span className="field-label">Số lượng sân thuê (1–20)</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={activeSession.courtCount <= Math.max(1, maxPlayingCourt)}
                  onClick={() => handleSetModalCourtCount(activeSession.courtCount - 1)}
                >
                  −
                </button>
                <input
                  className="input tabular-nums"
                  type="number"
                  min={Math.max(1, maxPlayingCourt)}
                  max={20}
                  value={activeSession.courtCount}
                  onChange={(e) => handleSetModalCourtCount(Number(e.target.value))}
                  style={{ width: 80, textAlign: 'center', fontWeight: 700 }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={activeSession.courtCount >= 20}
                  onClick={() => handleSetModalCourtCount(activeSession.courtCount + 1)}
                >
                  +
                </button>
              </div>
              <div className="chip-row">
                {[1, 2, 3, 4, 5, 6].map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={`chip ${activeSession.courtCount === num ? 'active' : ''}`}
                    onClick={() => handleSetModalCourtCount(num)}
                  >
                    {num} sân
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setShowSessionModal(false)}
            >
              Xong
            </button>
          </div>
        </div>
      )}

      {renderAuthModal()}
      {showHostManagement && (
        <HostManagementPanel onClose={() => setShowHostManagement(false)} />
      )}
    </div>
  );
}

export default App;

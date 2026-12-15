import { BadmintonSession, BillingConfig, MatchmakingMode, Player } from '../types';

const STORAGE_KEY = 'badminton_pro_state_v1';
const PREFS_KEY = 'badminton_pro_prefs_v1';

export interface UserPreferences {
  courtCount: number;
  matchFormat: 'doubles' | 'singles';
  matchmakingMode: MatchmakingMode;
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserPreferences>;
      return {
        courtCount:
          typeof parsed.courtCount === 'number' && parsed.courtCount >= 1
            ? Math.min(20, Math.round(parsed.courtCount))
            : 2,
        matchFormat: parsed.matchFormat === 'singles' ? 'singles' : 'doubles',
        matchmakingMode:
          parsed.matchmakingMode === 'balanced_teams' ||
          parsed.matchmakingMode === 'skill_tier'
            ? parsed.matchmakingMode
            : 'fair_mix',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    courtCount: 2,
    matchFormat: 'doubles',
    matchmakingMode: 'fair_mix',
  };
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export interface AppState {
  activeSessionId: string;
  sessions: BadmintonSession[];
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export function createDefaultBilling(): BillingConfig {
  return {
    courtInputMode: 'total',
    courtTotalAmount: 400000,
    courtHours: 2,
    courtHourlyRate: 100000,
    shuttleCount: 6,
    shuttlePrice: 25000,
    extraExpenses: [],
    discountAmount: 0,
    splitMode: 'equal',
    guestPricingMode: 'same',
    guestFixedAmount: 70000,
    guestMultiplier: 1.2,
    roundTo: 1000,
    bankNote: '',
  };
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createNewSession(
  title = 'Buổi đánh cầu lông',
  carryOverPlayers: Player[] = [],
  prevBilling?: Partial<BillingConfig>,
  prevCourtCount?: number,
): BadmintonSession {
  const now = Date.now();
  const prefs = loadPreferences();
  const players: Player[] = carryOverPlayers.map((p) => ({
    ...p,
    isActive: true,
    paid: false,
  }));

  return {
    id: generateId(),
    title,
    date: getTodayDateStr(),
    courtCount: prevCourtCount ?? prefs.courtCount,
    matchFormat: prefs.matchFormat,
    matchmakingMode: prefs.matchmakingMode,
    players,
    matches: [],
    billing: {
      ...createDefaultBilling(),
      ...(prevBilling ?? {}),
      shuttleCount: 0,
      extraExpenses: [],
      discountAmount: 0,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptySession(
  courtCount: number,
  matchFormat?: BadmintonSession['matchFormat'],
  matchmakingMode?: MatchmakingMode,
): BadmintonSession {
  const now = Date.now();
  return {
    id: generateId(),
    title: 'Chưa bắt đầu buổi đánh',
    date: getTodayDateStr(),
    courtCount,
    matchFormat: matchFormat ?? 'doubles',
    matchmakingMode: matchmakingMode ?? 'fair_mix',
    players: [],
    matches: [],
    plannedMatches: [],
    billing: {
      ...createDefaultBilling(),
      courtInputMode: 'total',
      courtTotalAmount: 0,
      courtHours: 0,
      courtHourlyRate: 0,
      shuttleCount: 0,
      shuttlePrice: 0,
      extraExpenses: [],
      discountAmount: 0,
      bankNote: '',
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createSamplePlayers(): Player[] {
  const presets: Array<{ name: string; skill: number; gender: 'M' | 'F'; role: Player['paymentRole'] }> = [
    { name: 'Minh Anh', skill: 7, gender: 'M', role: 'regular' },
    { name: 'Tuấn Kiệt', skill: 8, gender: 'M', role: 'regular' },
    { name: 'Hương Giang', skill: 5, gender: 'F', role: 'regular' },
    { name: 'Quốc Bảo', skill: 6, gender: 'M', role: 'regular' },
    { name: 'Thanh Trúc', skill: 4, gender: 'F', role: 'regular' },
    { name: 'Hoàng Nam', skill: 7, gender: 'M', role: 'regular' },
    { name: 'Khánh Linh', skill: 5, gender: 'F', role: 'guest' },
    { name: 'Đức Thịnh', skill: 6, gender: 'M', role: 'regular' },
  ];

  return presets.map((p) => ({
    id: generateId(),
    name: p.name,
    skill: p.skill,
    gender: p.gender,
    isActive: true,
    paymentRole: p.role,
    paid: false,
  }));
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (
        parsed &&
        Array.isArray(parsed.sessions) &&
        parsed.sessions.length > 0
      ) {
        const hasActive = parsed.sessions.some(
          (s) => s.id === parsed.activeSessionId,
        );
        return {
          activeSessionId: hasActive
            ? parsed.activeSessionId
            : parsed.sessions[0].id,
          sessions: parsed.sessions,
        };
      }
    }
  } catch {
    // fallback below
  }

  const initialSession = createNewSession('Buổi tối thứ 3');
  return {
    activeSessionId: initialSession.id,
    sessions: [initialSession],
  };
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

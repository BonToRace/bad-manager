export type MatchmakingMode = 'fair_mix' | 'balanced_teams' | 'skill_tier';

export type PaymentRole = 'regular' | 'guest' | 'free' | 'custom';

export type SplitMode = 'equal' | 'by_matches';

export interface Player {
  id: string;
  name: string;
  /** Trình độ từ 1 đến 10 */
  skill: number;
  gender?: 'M' | 'F';
  /** Đang có mặt / sẵn sàng ghép trận */
  isActive: boolean;
  /** Vai trò tính tiền */
  paymentRole: PaymentRole;
  /** Số tiền tùy chỉnh nếu paymentRole === 'custom' */
  customAmount?: number;
  /** Đã thanh toán hay chưa */
  paid: boolean;
}

export interface Match {
  id: string;
  /** Số thứ tự trận trong buổi */
  sequence: number;
  /** Số sân (1, 2, 3...) */
  courtNumber: number;
  /** Danh sách ID 2 người đội A (hoặc 1 người nếu đánh đơn) */
  teamA: string[];
  /** Danh sách ID 2 người đội B (hoặc 1 người nếu đánh đơn) */
  teamB: string[];
  scoreA: number;
  scoreB: number;
  status: 'playing' | 'finished';
  startedAt: number;
  finishedAt?: number;
}

export interface PlannedMatch {
  id: string;
  teamA: string[];
  teamB: string[];
}

export interface ExtraExpense {
  id: string;
  label: string;
  amount: number;
}

export interface BillingConfig {
  /** Cách nhập tiền sân: tổng trực tiếp hoặc tính theo giờ */
  courtInputMode: 'total' | 'hourly';
  courtTotalAmount: number;
  courtHours: number;
  courtHourlyRate: number;
  /** Số lượng cầu & đơn giá */
  shuttleCount: number;
  shuttlePrice: number;
  /** Các phụ phí khác (nước, gửi xe...) */
  extraExpenses: ExtraExpense[];
  /** Tiền trừ quỹ / tài trợ */
  discountAmount: number;
  /** Chế độ chia: đều hoặc theo số trận */
  splitMode: SplitMode;
  /** Cách tính cho khách vãng lai */
  guestPricingMode: 'same' | 'fixed' | 'multiplier';
  guestFixedAmount: number;
  guestMultiplier: number;
  /** Làm tròn đến 1.000đ hoặc 5.000đ hoặc không làm tròn (1) */
  roundTo: 1 | 1000 | 5000;
  /** Ghi chú chuyển khoản (STK, ngân hàng...) */
  bankNote: string;
}

export interface BadmintonSession {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  courtCount: number;
  matchFormat: 'doubles' | 'singles';
  matchmakingMode: MatchmakingMode;
  players: Player[];
  matches: Match[];
  plannedMatches?: PlannedMatch[];
  billing: BillingConfig;
  createdAt: number;
  updatedAt: number;
  endedAt?: number;
  isArchived?: boolean;
}

export interface PlayerStats {
  playerId: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  pointsFor: number;
  pointsAgainst: number;
  lastPlayedSequence: number;
  isCurrentlyPlaying: boolean;
}

export interface PlayerBillItem {
  playerId: string;
  playerName: string;
  paymentRole: PaymentRole;
  matchesPlayed: number;
  amount: number;
  paid: boolean;
  note: string;
}

export interface PublicCourtMatch {
  id: string;
  sequence: number;
  courtNumber: number;
  teamANames: string[];
  teamBNames: string[];
  scoreA: number;
  scoreB: number;
  status: 'playing' | 'finished';
  finishedAt?: number;
}

export interface PublicPlannedMatch {
  id: string;
  teamANames: string[];
  teamBNames: string[];
}

export interface PublicWaitingPlayer {
  id: string;
  name: string;
  matchesPlayed: number;
}

export interface PublicSessionView {
  sessionId: string;
  title: string;
  date: string;
  courtCount: number;
  matchFormat: 'doubles' | 'singles';
  playingMatches: PublicCourtMatch[];
  upcomingMatches: PublicPlannedMatch[];
  finishedMatches: PublicCourtMatch[];
  waitingQueue: PublicWaitingPlayer[];
  billing: {
    courtFee: number;
    shuttleFee: number;
    shuttleCount: number;
    extraFee: number;
    discountAmount: number;
    netTotal: number;
    totalCollectedPaid: number;
    totalUnpaid: number;
    bankNote: string;
    items: PlayerBillItem[];
  };
}

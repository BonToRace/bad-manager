import { BadmintonSession, PlayerBillItem, PlayerStats } from '../types';

export interface BillSummary {
  courtFee: number;
  shuttleFee: number;
  extraFee: number;
  grossTotal: number;
  discountAmount: number;
  netTotal: number;
  items: PlayerBillItem[];
  totalPlannedCollection: number;
  totalCollectedPaid: number;
  totalUnpaid: number;
  roundingDiff: number;
}

export function roundMoney(value: number, roundTo: 1 | 1000 | 5000): number {
  if (value <= 0) return 0;
  if (roundTo === 1) return Math.round(value);
  return Math.round(value / roundTo) * roundTo;
}

export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + 'đ';
}

export function calculateSessionBill(
  session: BadmintonSession,
  stats: Record<string, PlayerStats>,
): BillSummary {
  const { billing, players } = session;

  const courtFee =
    billing.courtInputMode === 'hourly'
      ? Math.max(0, billing.courtHours * billing.courtHourlyRate * session.courtCount)
      : Math.max(0, billing.courtTotalAmount);

  const shuttleFee = Math.max(0, billing.shuttleCount * billing.shuttlePrice);
  const extraFee = billing.extraExpenses.reduce(
    (sum, item) => sum + Math.max(0, item.amount || 0),
    0,
  );

  const grossTotal = courtFee + shuttleFee + extraFee;
  const discountAmount = Math.max(0, billing.discountAmount || 0);
  const netTotal = Math.max(0, grossTotal - discountAmount);

  const rawAmounts = new Map<string, { amount: number; note: string }>();
  let fixedAssignedTotal = 0;

  // 1. Xử lý người miễn phí và tùy chỉnh trước
  for (const p of players) {
    if (p.paymentRole === 'free') {
      rawAmounts.set(p.id, { amount: 0, note: 'Miễn phí' });
    } else if (p.paymentRole === 'custom') {
      const custom = Math.max(0, p.customAmount ?? 0);
      rawAmounts.set(p.id, { amount: custom, note: 'Mức riêng' });
      fixedAssignedTotal += custom;
    }
  }

  let poolToSplit = Math.max(0, netTotal - fixedAssignedTotal);

  const regulars = players.filter((p) => p.paymentRole === 'regular');
  const guests = players.filter((p) => p.paymentRole === 'guest');

  // 2. Xử lý khách vãng lai nếu dùng giá cố định
  if (billing.guestPricingMode === 'fixed' && guests.length > 0) {
    const guestFee = Math.max(0, billing.guestFixedAmount || 0);
    for (const g of guests) {
      rawAmounts.set(g.id, {
        amount: guestFee,
        note: `Vãng lai cố định`,
      });
      fixedAssignedTotal += guestFee;
    }
    poolToSplit = Math.max(0, netTotal - fixedAssignedTotal);
  }

  // 3. Chia phần còn lại
  const remainingPlayers =
    billing.guestPricingMode === 'fixed'
      ? regulars
      : [...regulars, ...guests];

  if (remainingPlayers.length > 0) {
    if (billing.splitMode === 'by_matches') {
      const weights = remainingPlayers.map((p) => {
        const matches = stats[p.id]?.matchesPlayed ?? 0;
        const mult =
          p.paymentRole === 'guest' && billing.guestPricingMode === 'multiplier'
            ? Math.max(0.1, billing.guestMultiplier || 1)
            : 1;
        return { player: p, matches, weight: matches * mult };
      });

      const totalWeight = weights.reduce((s, w) => s + w.weight, 0);

      if (totalWeight > 0) {
        for (const w of weights) {
          const share = (poolToSplit * w.weight) / totalWeight;
          const rolePrefix =
            w.player.paymentRole === 'guest' ? 'Vãng lai · ' : '';
          rawAmounts.set(w.player.id, {
            amount: share,
            note: `${rolePrefix}${w.matches} trận`,
          });
        }
      } else {
        // Chưa có trận nào -> chia đều tạm tính
        const perPerson = poolToSplit / remainingPlayers.length;
        for (const p of remainingPlayers) {
          rawAmounts.set(p.id, {
            amount: perPerson,
            note: p.paymentRole === 'guest' ? 'Vãng lai (tạm chia đều)' : 'Tạm chia đều',
          });
        }
      }
    } else {
      // Chia đều
      const weights = remainingPlayers.map((p) => {
        const mult =
          p.paymentRole === 'guest' && billing.guestPricingMode === 'multiplier'
            ? Math.max(0.1, billing.guestMultiplier || 1)
            : 1;
        return { player: p, weight: mult };
      });

      const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
      for (const w of weights) {
        const share = totalWeight > 0 ? (poolToSplit * w.weight) / totalWeight : 0;
        let note = 'Chia đều';
        if (w.player.paymentRole === 'guest') {
          note =
            billing.guestPricingMode === 'multiplier'
              ? `Vãng lai (${billing.guestMultiplier}x)`
              : 'Vãng lai chia đều';
        }
        rawAmounts.set(w.player.id, { amount: share, note });
      }
    }
  }

  const items: PlayerBillItem[] = players.map((p) => {
    const entry = rawAmounts.get(p.id) ?? { amount: 0, note: '' };
    const rounded =
      p.paymentRole === 'free' || p.paymentRole === 'custom'
        ? Math.round(entry.amount)
        : roundMoney(entry.amount, billing.roundTo);

    return {
      playerId: p.id,
      playerName: p.name,
      paymentRole: p.paymentRole,
      matchesPlayed: stats[p.id]?.matchesPlayed ?? 0,
      amount: rounded,
      paid: p.paid,
      note: entry.note,
    };
  });

  const totalPlannedCollection = items.reduce((s, i) => s + i.amount, 0);
  const totalCollectedPaid = items
    .filter((i) => i.paid)
    .reduce((s, i) => s + i.amount, 0);
  const totalUnpaid = totalPlannedCollection - totalCollectedPaid;
  const roundingDiff = totalPlannedCollection - netTotal;

  return {
    courtFee,
    shuttleFee,
    extraFee,
    grossTotal,
    discountAmount,
    netTotal,
    items,
    totalPlannedCollection,
    totalCollectedPaid,
    totalUnpaid,
    roundingDiff,
  };
}

export function buildShareSummaryText(
  session: BadmintonSession,
  bill: BillSummary,
): string {
  const lines: string[] = [];
  lines.push(`🏸 TỔNG KẾT TIỀN CẦU LÔNG: ${session.title}`);
  lines.push(`📅 Ngày: ${session.date} · ${session.matches.filter((m) => m.status === 'finished').length} trận`);
  lines.push(`------------------`);
  lines.push(`• Tiền sân: ${formatVnd(bill.courtFee)}`);
  lines.push(
    `• Tiền cầu (${session.billing.shuttleCount} quả): ${formatVnd(bill.shuttleFee)}`,
  );
  if (bill.extraFee > 0) {
    lines.push(`• Phụ phí khác: ${formatVnd(bill.extraFee)}`);
  }
  if (bill.discountAmount > 0) {
    lines.push(`• Quỹ / Giảm trừ: -${formatVnd(bill.discountAmount)}`);
  }
  lines.push(`💰 TỔNG CHI: ${formatVnd(bill.netTotal)}`);
  lines.push(`------------------`);

  const sorted = [...bill.items].sort((a, b) => Number(a.paid) - Number(b.paid));
  for (const item of sorted) {
    const status = item.paid ? '✅' : '⏳';
    lines.push(
      `${status} ${item.playerName}: ${formatVnd(item.amount)} (${item.matchesPlayed} trận - ${item.note})`,
    );
  }

  if (session.billing.bankNote.trim()) {
    lines.push(`------------------`);
    lines.push(`🏦 CK: ${session.billing.bankNote.trim()}`);
  }

  return lines.join('\n');
}

import type {
  CategoryBreakdownItem,
  DayBreakdownItem,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  MemberBalance,
  SettlementPaymentRecord,
  SettlementTransfer,
  TripAnalytics,
  TripMember,
} from './types.js';

const ALL_CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

/**
 * Extracts a YYYY-MM-DD calendar date key from a date or ISO datetime string.
 */
export function toDateKey(dateStr: string): string {
  if (!dateStr) return '';
  return dateStr.slice(0, 10);
}

function hasTimeComponent(dateStr: string): boolean {
  return dateStr.includes('T') && dateStr.length > 10;
}

/**
 * Determines whether a member was active/eligible for an expense on `expenseDate`.
 *
 * Rules:
 * - Late joiner: if a member joined on Day 3, they are NOT eligible by default for Day 1 or Day 2 expenses.
 * - Early leaver: if a member left on Day 3, they are NOT eligible by default for Day 4+ expenses.
 * - If `expenseDate` includes an explicit timestamp and `joinedAt`/`leftAt` includes an explicit timestamp,
 *   timestamps are compared directly. When `expenseDate` is date-only (`YYYY-MM-DD`), calendar dates are
 *   compared so a Day 4 joiner is eligible for all Day 4 date-only expenses and ineligible for Day 1-3.
 */
export function isMemberEligibleForExpense(
  member: Pick<TripMember, 'joinedAt' | 'leftAt'>,
  expenseDate: string
): boolean {
  const expKey = toDateKey(expenseDate);
  const joinKey = toDateKey(member.joinedAt);

  if (hasTimeComponent(expenseDate) && hasTimeComponent(member.joinedAt)) {
    if (new Date(expenseDate).getTime() < new Date(member.joinedAt).getTime()) {
      return false;
    }
  } else if (expKey < joinKey) {
    return false;
  }

  if (member.leftAt) {
    const leftKey = toDateKey(member.leftAt);
    if (hasTimeComponent(expenseDate) && hasTimeComponent(member.leftAt)) {
      if (new Date(expenseDate).getTime() > new Date(member.leftAt).getTime()) {
        return false;
      }
    } else if (expKey > leftKey) {
      return false;
    }
  }

  return true;
}

/**
 * Returns default eligible member IDs for a new expense on `expenseDate`.
 */
export function getEligibleMemberIds(
  members: TripMember[],
  expenseDate: string
): string[] {
  return members
    .filter((m) => isMemberEligibleForExpense(m, expenseDate))
    .map((m) => m.id);
}

/**
 * Deterministic equal split in integer minor units (paise/cents).
 * Guarantees that the sum of returned split amounts equals `amountMinor` exactly.
 * Any remainder minor units (+1) are distributed deterministically to the first `remainder`
 * participants sorted by `memberId`.
 */
export function computeEqualSplits(
  amountMinor: number,
  participantIds: string[]
): ExpenseSplit[] {
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length === 0) {
    throw new Error('At least one participant is required to split an expense.');
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units.');
  }

  const sortedIds = [...uniqueIds].sort((a, b) => a.localeCompare(b));
  const count = sortedIds.length;
  const baseShare = Math.floor(amountMinor / count);
  const remainder = amountMinor % count;

  const shareMap = new Map<string, number>();
  sortedIds.forEach((id, index) => {
    shareMap.set(id, baseShare + (index < remainder ? 1 : 0));
  });

  // Return in original unique selection order for clean UI display
  return uniqueIds.map((id) => ({
    memberId: id,
    amountMinor: shareMap.get(id) ?? 0,
  }));
}

/**
 * Validates exact split amounts so they are non-negative integers and sum exactly to `amountMinor`.
 */
export function validateExactSplits(
  amountMinor: number,
  splits: ExpenseSplit[]
): ExpenseSplit[] {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units.');
  }
  if (splits.length === 0) {
    throw new Error('At least one participant split is required.');
  }

  const seen = new Set<string>();
  let total = 0;

  for (const split of splits) {
    if (seen.has(split.memberId)) {
      throw new Error('Duplicate member in expense splits.');
    }
    seen.add(split.memberId);

    if (!Number.isInteger(split.amountMinor) || split.amountMinor < 0) {
      throw new Error('Each split amount must be a non-negative integer.');
    }
    total += split.amountMinor;
  }

  if (total !== amountMinor) {
    throw new Error(
      `Split total (${total}) does not match expense total (${amountMinor}).`
    );
  }

  return splits.filter((s) => s.amountMinor > 0);
}

/**
 * Computes running paid, consumed, and net balance for every trip member.
 * Note: When the payer is also part of the split, their own share increases `totalConsumedMinor`,
 * so `netBalanceMinor = totalPaidMinor - totalConsumedMinor` naturally excludes their own share
 * from what others owe them.
 */
export function computeMemberBalances(
  members: TripMember[],
  expenses: Expense[]
): MemberBalance[] {
  const paidMap = new Map<string, number>();
  const consumedMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    consumedMap.set(m.id, 0);
  }

  for (const expense of expenses) {
    paidMap.set(
      expense.paidByMemberId,
      (paidMap.get(expense.paidByMemberId) ?? 0) + expense.amountMinor
    );

    for (const split of expense.splits) {
      consumedMap.set(
        split.memberId,
        (consumedMap.get(split.memberId) ?? 0) + split.amountMinor
      );
    }
  }

  return members.map((m) => {
    const totalPaidMinor = paidMap.get(m.id) ?? 0;
    const totalConsumedMinor = consumedMap.get(m.id) ?? 0;
    return {
      memberId: m.id,
      name: m.name,
      role: m.role,
      isActive: m.isActive,
      joinedAt: m.joinedAt,
      leftAt: m.leftAt,
      avatarColor: m.avatarColor,
      totalPaidMinor,
      totalConsumedMinor,
      netBalanceMinor: totalPaidMinor - totalConsumedMinor,
    };
  });
}

/**
 * Counts how many direct pairwise debts exist before debt simplification
 * (useful to display how many transactions the simplifier eliminated).
 */
export function countRawPairwiseDebts(expenses: Expense[]): number {
  const edges = new Set<string>();
  for (const expense of expenses) {
    for (const split of expense.splits) {
      if (split.memberId !== expense.paidByMemberId && split.amountMinor > 0) {
        edges.add(`${split.memberId}->${expense.paidByMemberId}`);
      }
    }
  }
  return edges.size;
}

/**
 * Minimizes the number of settlement transfers using exact-match pairing followed by
 * greedy largest-creditor / largest-debtor matching.
 *
 * Handles circular debts (A -> B -> C -> A) cleanly: net balances cancel to 0, yielding 0 transfers.
 */
export function simplifyDebts(
  balances: MemberBalance[],
  membersById: Map<string, TripMember>,
  recordedPayments: SettlementPaymentRecord[] = []
): SettlementTransfer[] {
  const creditors: Array<{ memberId: string; amount: number }> = [];
  const debtors: Array<{ memberId: string; amount: number }> = [];

  for (const b of balances) {
    if (b.netBalanceMinor > 0) {
      creditors.push({ memberId: b.memberId, amount: b.netBalanceMinor });
    } else if (b.netBalanceMinor < 0) {
      debtors.push({ memberId: b.memberId, amount: -b.netBalanceMinor });
    }
  }

  const paidLookup = new Map<string, SettlementPaymentRecord>();
  for (const p of recordedPayments) {
    paidLookup.set(`${p.fromMemberId}->${p.toMemberId}:${p.amountMinor}`, p);
  }

  const transfers: SettlementTransfer[] = [];

  const pushTransfer = (fromId: string, toId: string, amountMinor: number) => {
    const from = membersById.get(fromId);
    const to = membersById.get(toId);
    const payment = paidLookup.get(`${fromId}->${toId}:${amountMinor}`);
    transfers.push({
      fromMemberId: fromId,
      fromName: from?.name ?? 'Unknown',
      fromColor: from?.avatarColor ?? '#64748b',
      toMemberId: toId,
      toName: to?.name ?? 'Unknown',
      toColor: to?.avatarColor ?? '#64748b',
      toUpiId: to?.upiId ?? null,
      amountMinor,
      isPaid: payment?.isPaid ?? false,
      paidAt: payment?.paidAt ?? null,
    });
  };

  // Pass 1: Match exact opposite balances first (reduces splits when exact subsets match)
  creditors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  debtors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  for (const debtor of debtors) {
    if (debtor.amount === 0) continue;
    const exactCreditor = creditors.find((c) => c.amount === debtor.amount);
    if (exactCreditor) {
      pushTransfer(debtor.memberId, exactCreditor.memberId, debtor.amount);
      exactCreditor.amount = 0;
      debtor.amount = 0;
    }
  }

  // Pass 2: Greedy settlement for remaining non-zero balances
  const remCreditors = creditors
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  const remDebtors = debtors
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  let ci = 0;
  let di = 0;

  while (ci < remCreditors.length && di < remDebtors.length) {
    const creditor = remCreditors[ci];
    const debtor = remDebtors[di];

    const settleAmount = Math.min(creditor.amount, debtor.amount);
    if (settleAmount > 0) {
      pushTransfer(debtor.memberId, creditor.memberId, settleAmount);
      creditor.amount -= settleAmount;
      debtor.amount -= settleAmount;
    }

    if (creditor.amount === 0) ci++;
    if (debtor.amount === 0) di++;
  }

  return transfers;
}

/**
 * Computes full deterministic end-of-trip (and live) analytics.
 */
export function computeTripAnalytics(
  members: TripMember[],
  expenses: Expense[],
  recordedPayments: SettlementPaymentRecord[] = []
): TripAnalytics {
  const totalCostMinor = expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  const memberBalances = computeMemberBalances(members, expenses);
  const membersById = new Map(members.map((m) => [m.id, m]));
  const settlementTransfers = simplifyDebts(
    memberBalances,
    membersById,
    recordedPayments
  );

  // Category breakdown
  const catTotals = new Map<ExpenseCategory, { amountMinor: number; count: number }>();
  for (const cat of ALL_CATEGORIES) {
    catTotals.set(cat, { amountMinor: 0, count: 0 });
  }
  for (const e of expenses) {
    const prev = catTotals.get(e.category) ?? { amountMinor: 0, count: 0 };
    catTotals.set(e.category, {
      amountMinor: prev.amountMinor + e.amountMinor,
      count: prev.count + 1,
    });
  }

  const categoryBreakdown: CategoryBreakdownItem[] = ALL_CATEGORIES.map((category) => {
    const entry = catTotals.get(category)!;
    return {
      category,
      amountMinor: entry.amountMinor,
      percentage:
        totalCostMinor > 0
          ? Math.round((entry.amountMinor / totalCostMinor) * 1000) / 10
          : 0,
      count: entry.count,
    };
  })
    .filter((item) => item.amountMinor > 0 || expenses.length === 0)
    .sort((a, b) => b.amountMinor - a.amountMinor);

  // Day-wise spending trend
  const dayMap = new Map<string, { amountMinor: number; count: number }>();
  for (const e of expenses) {
    const day = toDateKey(e.expenseDate);
    const prev = dayMap.get(day) ?? { amountMinor: 0, count: 0 };
    dayMap.set(day, {
      amountMinor: prev.amountMinor + e.amountMinor,
      count: prev.count + 1,
    });
  }
  const dayBreakdown: DayBreakdownItem[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => ({
      date,
      amountMinor: info.amountMinor,
      count: info.count,
    }));

  const participantCount = Math.max(members.length, 1);
  const perPersonAverageMinor = Math.round(totalCostMinor / participantCount);

  return {
    totalCostMinor,
    perPersonAverageMinor,
    expenseCount: expenses.length,
    memberBalances,
    settlementTransfers,
    categoryBreakdown,
    dayBreakdown,
    rawPairwiseTransferCount: countRawPairwiseDebts(expenses),
    simplifiedTransferCount: settlementTransfers.length,
  };
}

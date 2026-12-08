import assert from 'node:assert/strict';
import test from 'node:test';
import { toMinorUnits, formatMoney } from '../src/shared/currency.js';
import {
  computeEqualSplits,
  computeMemberBalances,
  computeShareSplits,
  computeTripAnalytics,
  getEligibleMemberIds,
  isMemberEligibleForExpense,
  simplifyDebts,
  validateExactSplits,
} from '../src/shared/finance.js';
import type { Expense, TripMember } from '../src/shared/types.js';

const makeMember = (
  id: string,
  name: string,
  joinedAt: string,
  leftAt: string | null = null,
  role: 'admin' | 'member' = 'member'
): TripMember => ({
  id,
  tripId: 't1',
  name,
  role,
  joinedAt,
  leftAt,
  isActive: leftAt === null,
  avatarColor: '#2563eb',
});

test('Edge Case 1 & 2: Late joiner, early leaver, and short-stay window eligibility', () => {
  const aman = makeMember('m1', 'Aman', '2026-12-01T08:00:00Z', null, 'admin');
  const neha = makeMember('m4', 'Neha', '2026-12-04T09:00:00Z', null, 'member');
  const raj = makeMember('m5', 'Raj', '2026-12-01T08:00:00Z', '2026-12-03T18:00:00Z');
  const maya = makeMember('m6', 'Maya', '2026-12-02T10:00:00Z', '2026-12-04T16:00:00Z');

  // Day 1 expense: only Aman & Raj eligible
  assert.deepEqual(getEligibleMemberIds([aman, neha, raj, maya], '2026-12-01'), ['m1', 'm5']);

  // Day 2 expense: Aman, Raj, Maya eligible (Neha not joined yet)
  assert.deepEqual(getEligibleMemberIds([aman, neha, raj, maya], '2026-12-02'), ['m1', 'm5', 'm6']);

  // Day 4 expense: Aman, Neha, Maya eligible (Raj left Day 3)
  assert.deepEqual(getEligibleMemberIds([aman, neha, raj, maya], '2026-12-04'), ['m1', 'm4', 'm6']);

  // Day 5 expense: Aman & Neha eligible (Raj & Maya both left)
  assert.deepEqual(getEligibleMemberIds([aman, neha, raj, maya], '2026-12-05'), ['m1', 'm4']);

  // Timestamp precision on same day
  assert.equal(isMemberEligibleForExpense(neha, '2026-12-04T08:30:00Z'), false);
  assert.equal(isMemberEligibleForExpense(neha, '2026-12-04T09:30:00Z'), true);
});

test('Edge Case 3 & 4: Partial split, payer-in-split, payer-only, and payer-excluded', () => {
  const m1 = makeMember('m1', 'Aman', '2026-12-01', null, 'admin');
  const m2 = makeMember('m2', 'Riya', '2026-12-01');
  const m3 = makeMember('m3', 'Karan', '2026-12-01');

  // Case A: Aman pays 30000 split between Aman & Riya (Karan excluded)
  const exp1: Expense = {
    id: 'e1',
    tripId: 't1',
    stopId: null,
    title: 'Dinner',
    amountMinor: 30000,
    category: 'food',
    expenseDate: '2026-12-01',
    paidByMemberId: 'm1',
    splitType: 'equal',
    isFixedUpfront: false,
    adminOverrideApplied: false,
    notes: '',
    createdByMemberId: 'm1',
    createdAt: '',
    updatedAt: '',
    version: 1,
    splits: computeEqualSplits(30000, ['m1', 'm2']),
  };

  let balances = new Map(computeMemberBalances([m1, m2, m3], [exp1]).map((b) => [b.memberId, b]));
  assert.equal(balances.get('m1')?.netBalanceMinor, 15000);
  assert.equal(balances.get('m2')?.netBalanceMinor, -15000);
  assert.equal(balances.get('m3')?.netBalanceMinor, 0);

  // Case B: Aman pays 5000 solely for himself (own share cancels out completely)
  const exp2: Expense = {
    ...exp1,
    id: 'e2',
    amountMinor: 5000,
    splits: computeEqualSplits(5000, ['m1']),
  };
  balances = new Map(computeMemberBalances([m1, m2, m3], [exp2]).map((b) => [b.memberId, b]));
  assert.equal(balances.get('m1')?.netBalanceMinor, 0);

  // Case C: Aman pays 20000 solely for Riya & Karan (Aman NOT in split)
  const exp3: Expense = {
    ...exp1,
    id: 'e3',
    amountMinor: 20000,
    splits: computeEqualSplits(20000, ['m2', 'm3']),
  };
  balances = new Map(computeMemberBalances([m1, m2, m3], [exp3]).map((b) => [b.memberId, b]));
  assert.equal(balances.get('m1')?.netBalanceMinor, 20000);
  assert.equal(balances.get('m2')?.netBalanceMinor, -10000);
  assert.equal(balances.get('m3')?.netBalanceMinor, -10000);
});

test('Edge Case 5: Odd amounts rounding & currency minor units add up exactly', () => {
  // ₹100.00 (10000 paise) / 3
  const splits3 = computeEqualSplits(10000, ['a', 'b', 'c']);
  assert.equal(splits3.reduce((s, x) => s + x.amountMinor, 0), 10000);
  assert.deepEqual(
    splits3.map((s) => s.amountMinor).sort((x, y) => y - x),
    [3334, 3333, 3333]
  );

  // ₹1.00 (100 paise) / 7
  const splits7 = computeEqualSplits(100, ['1', '2', '3', '4', '5', '6', '7']);
  assert.equal(splits7.reduce((s, x) => s + x.amountMinor, 0), 100);

  // 1 paisa among 3 -> [1, 0, 0]
  const splits1 = computeEqualSplits(1, ['a', 'b', 'c']);
  assert.equal(splits1.reduce((s, x) => s + x.amountMinor, 0), 1);

  // JPY (0 minor digits): ¥1000 / 3
  const yenMinor = toMinorUnits(1000, 'JPY');
  assert.equal(yenMinor, 1000);
  const yenSplits = computeEqualSplits(yenMinor, ['a', 'b', 'c']);
  assert.equal(yenSplits.reduce((s, x) => s + x.amountMinor, 0), 1000);
  assert.match(formatMoney(1000, 'JPY'), /1,000/);

  // Exact split validation errors
  assert.throws(() =>
    validateExactSplits(1000, [
      { memberId: 'a', amountMinor: 600 },
      { memberId: 'b', amountMinor: 399 },
    ])
  );
  assert.throws(() =>
    validateExactSplits(1000, [
      { memberId: 'a', amountMinor: 1100 },
      { memberId: 'b', amountMinor: -100 },
    ])
  );
  assert.throws(() =>
    validateExactSplits(1000, [
      { memberId: 'a', amountMinor: 500 },
      { memberId: 'a', amountMinor: 500 },
    ])
  );
});

test('Edge Case 6: Circular debts (3-way & 4-way) and complex graph simplification', () => {
  const a = makeMember('a', 'Aman', '2026-12-01');
  const b = makeMember('b', 'Riya', '2026-12-01');
  const c = makeMember('c', 'Karan', '2026-12-01');
  const d = makeMember('d', 'Neha', '2026-12-01');
  const members = [a, b, c, d];

  const makeExactExp = (id: string, payer: string, target: string, amount: number): Expense => ({
    id,
    tripId: 't1',
    stopId: null,
    title: `${payer}->${target}`,
    amountMinor: amount,
    category: 'food',
    expenseDate: '2026-12-01',
    paidByMemberId: payer,
    splitType: 'exact',
    isFixedUpfront: false,
    adminOverrideApplied: false,
    notes: '',
    createdByMemberId: payer,
    createdAt: '',
    updatedAt: '',
    version: 1,
    splits: [{ memberId: target, amountMinor: amount }],
  });

  // 4-way full cycle A->B->C->D->A cancels to 0 transfers
  const fullCycle = [
    makeExactExp('e1', 'a', 'b', 1000),
    makeExactExp('e2', 'b', 'c', 1000),
    makeExactExp('e3', 'c', 'd', 1000),
    makeExactExp('e4', 'd', 'a', 1000),
  ];
  assert.equal(computeTripAnalytics(members, fullCycle).settlementTransfers.length, 0);

  // Partial 3-way cycle A->B (1000), B->C (1000), C->A (400) => C pays A 600
  const partialCycle = [
    makeExactExp('e1', 'a', 'b', 1000),
    makeExactExp('e2', 'b', 'c', 1000),
    makeExactExp('e3', 'c', 'a', 400),
  ];
  const analytics = computeTripAnalytics([a, b, c], partialCycle);
  assert.equal(analytics.settlementTransfers.length, 1);
  assert.equal(analytics.settlementTransfers[0].fromMemberId, 'c');
  assert.equal(analytics.settlementTransfers[0].toMemberId, 'a');
  assert.equal(analytics.settlementTransfers[0].amountMinor, 600);
});

test('Debt simplifier enforces exact-pair matching & zero-sum invariant', () => {
  const members = [
    makeMember('m1', 'Aman', '2026-12-01'),
    makeMember('m2', 'Riya', '2026-12-01'),
    makeMember('m3', 'Karan', '2026-12-01'),
    makeMember('m4', 'Neha', '2026-12-04'),
  ];
  // Exact opposing pairs: (m1 +500, m3 -500) and (m2 +300, m4 -300) -> 2 clean transfers
  const balances = [
    { memberId: 'm1', ...members[0], totalPaidMinor: 500, totalConsumedMinor: 0, netBalanceMinor: 500 },
    { memberId: 'm2', ...members[1], totalPaidMinor: 300, totalConsumedMinor: 0, netBalanceMinor: 300 },
    { memberId: 'm3', ...members[2], totalPaidMinor: 0, totalConsumedMinor: 500, netBalanceMinor: -500 },
    { memberId: 'm4', ...members[3], totalPaidMinor: 0, totalConsumedMinor: 300, netBalanceMinor: -300 },
  ];

  const transfers = simplifyDebts(
    balances,
    new Map(members.map((m) => [m.id, m]))
  );
  assert.equal(transfers.length, 2);
  assert.equal(transfers.reduce((s, t) => s + t.amountMinor, 0), 800);
});

test('Shares / Percentage split rounding & Stop-wise spend aggregation', () => {
  // 2:1:1 shares on ₹100.01 (10001 paise) => 5001, 2500, 2500 (exact sum 10001)
  const shareSplits = computeShareSplits(10001, [
    { memberId: 'a', weight: 2 },
    { memberId: 'b', weight: 1 },
    { memberId: 'c', weight: 1 },
  ]);
  assert.equal(shareSplits.reduce((s, x) => s + x.amountMinor, 0), 10001);
  assert.equal(shareSplits.find((s) => s.memberId === 'a')?.amountMinor, 5001);
  assert.equal(shareSplits.find((s) => s.memberId === 'b')?.amountMinor, 2500);

  // Percentage weights 60% / 40% on ₹999 (99900 paise)
  const pctSplits = computeShareSplits(99900, [
    { memberId: 'a', weight: 60 },
    { memberId: 'b', weight: 40 },
  ]);
  assert.equal(pctSplits.reduce((s, x) => s + x.amountMinor, 0), 99900);
  assert.equal(pctSplits.find((s) => s.memberId === 'a')?.amountMinor, 59940);
  assert.equal(pctSplits.find((s) => s.memberId === 'b')?.amountMinor, 39960);

  // Stop-wise spend aggregation
  const m1 = makeMember('m1', 'Aman', '2026-12-01');
  const stops = [
    {
      id: 'st1',
      tripId: 't1',
      orderIndex: 0,
      name: 'Jaipur',
      stopType: 'origin' as const,
      arrivalAt: null,
      departureAt: null,
      durationMinutes: null,
      notes: '',
      lat: null,
      lng: null,
      version: 1,
    },
  ];
  const expenses: Expense[] = [
    {
      id: 'e1',
      tripId: 't1',
      stopId: 'st1',
      title: 'Hotel',
      amountMinor: 50000,
      category: 'stay',
      expenseDate: '2026-12-01',
      paidByMemberId: 'm1',
      splitType: 'equal',
      isFixedUpfront: false,
      adminOverrideApplied: false,
      notes: '',
      createdByMemberId: 'm1',
      createdAt: '',
      updatedAt: '',
      version: 1,
      splits: [{ memberId: 'm1', amountMinor: 50000 }],
    },
  ];
  const analytics = computeTripAnalytics([m1], expenses, [], stops);
  assert.equal(analytics.stopBreakdown[0].stopName, 'Jaipur');
  assert.equal(analytics.stopBreakdown[0].amountMinor, 50000);
});

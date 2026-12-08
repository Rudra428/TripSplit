import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Lock, MapPin, Minus, Plus, ShieldAlert } from 'lucide-react';
import { api } from '../../api/client.js';
import {
  formatMoney,
  getCurrencyMeta,
  toMajorUnits,
  toMinorUnits,
} from '../../../shared/currency.js';
import {
  computeEqualSplits,
  computeShareSplits,
  isMemberEligibleForExpense,
} from '../../../shared/finance.js';
import type {
  Expense,
  ExpenseCategory,
  SplitType,
  TripMember,
  TripSnapshot,
} from '../../../shared/types.js';
import { EXPENSE_CATEGORIES, formatShortDate } from '../../utils/format.js';
import { Avatar, Badge, Button, Modal } from '../ui/Primitives.js';

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  editingExpense: Expense | null;
  onSnapshotUpdate: (snapshot: TripSnapshot) => void;
}

export function ExpenseModal({
  open,
  onClose,
  snapshot,
  activeMember,
  editingExpense,
  onSnapshotUpdate,
}: ExpenseModalProps) {
  const { trip, members, stops } = snapshot;
  const currency = trip.baseCurrency;
  const currencyMeta = getCurrencyMeta(currency);
  const isAdmin = activeMember?.role === 'admin';

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [stopId, setStopId] = useState<string>('');
  const [expenseDate, setExpenseDate] = useState(trip.startDate);
  const [paidByMemberId, setPaidByMemberId] = useState(
    activeMember?.id ?? members[0]?.id ?? ''
  );
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [shareInputs, setShareInputs] = useState<Record<string, string>>({});
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [isFixedUpfront, setIsFixedUpfront] = useState(false);
  const [adminOverride, setAdminOverride] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingExpense) {
      setTitle(editingExpense.title);
      setAmountInput(String(toMajorUnits(editingExpense.amountMinor, currency)));
      setCategory(editingExpense.category);
      setStopId(editingExpense.stopId ?? '');
      setExpenseDate(editingExpense.expenseDate.slice(0, 10));
      setPaidByMemberId(editingExpense.paidByMemberId);
      setSplitType(editingExpense.splitType);
      setIsFixedUpfront(editingExpense.isFixedUpfront);
      setAdminOverride(editingExpense.adminOverrideApplied);
      setNotes(editingExpense.notes);

      const ids = editingExpense.splits.map((s) => s.memberId);
      setSelectedIds(ids);

      const exactMap: Record<string, string> = {};
      const shareMap: Record<string, string> = {};
      const minShare = Math.max(
        1,
        Math.min(...editingExpense.splits.map((s) => s.amountMinor))
      );
      for (const s of editingExpense.splits) {
        exactMap[s.memberId] = String(toMajorUnits(s.amountMinor, currency));
        shareMap[s.memberId] =
          editingExpense.splitType === 'shares'
            ? String(Math.max(1, Math.round((s.amountMinor / minShare) * 10) / 10))
            : '1';
      }
      setExactInputs(exactMap);
      setShareInputs(shareMap);
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const defaultDate =
        today >= trip.startDate && today <= trip.endDate ? today : trip.startDate;
      setTitle('');
      setAmountInput('');
      setCategory('food');
      setStopId('');
      setExpenseDate(defaultDate);
      setPaidByMemberId(activeMember?.id ?? members[0]?.id ?? '');
      setSplitType('equal');
      setIsFixedUpfront(false);
      setAdminOverride(false);
      setNotes('');

      const eligible = members
        .filter((m) => isMemberEligibleForExpense(m, defaultDate))
        .map((m) => m.id);
      setSelectedIds(eligible.length > 0 ? eligible : members.map((m) => m.id));
      const initialShares: Record<string, string> = {};
      for (const m of members) initialShares[m.id] = '1';
      setShareInputs(initialShares);
      setExactInputs({});
    }
  }, [open, editingExpense, trip.startDate, trip.endDate, activeMember, members, currency]);

  function handleDateChange(nextDate: string) {
    setExpenseDate(nextDate);
    if (!editingExpense && !adminOverride) {
      const eligible = members
        .filter((m) => isMemberEligibleForExpense(m, nextDate))
        .map((m) => m.id);
      setSelectedIds(eligible);
    }
  }

  const eligibilityMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const m of members) {
      map.set(m.id, isMemberEligibleForExpense(m, expenseDate));
    }
    return map;
  }, [members, expenseDate]);

  const hasIneligibleSelected = selectedIds.some(
    (id) => eligibilityMap.get(id) === false
  );

  const amountMinor = useMemo(() => {
    const num = Number(amountInput);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return toMinorUnits(num, currency);
  }, [amountInput, currency]);

  const equalPreview = useMemo(() => {
    if (splitType !== 'equal' || amountMinor <= 0 || selectedIds.length === 0) {
      return new Map<string, number>();
    }
    const splits = computeEqualSplits(amountMinor, selectedIds);
    return new Map(splits.map((s) => [s.memberId, s.amountMinor]));
  }, [splitType, amountMinor, selectedIds]);

  const sharePreview = useMemo(() => {
    if (splitType !== 'shares' || amountMinor <= 0 || selectedIds.length === 0) {
      return new Map<string, number>();
    }
    const weights = selectedIds
      .map((id) => ({
        memberId: id,
        weight: Math.max(0, Number(shareInputs[id] ?? 1) || 0),
      }))
      .filter((w) => w.weight > 0);
    if (weights.length === 0) return new Map<string, number>();
    const splits = computeShareSplits(amountMinor, weights);
    return new Map(splits.map((s) => [s.memberId, s.amountMinor]));
  }, [splitType, amountMinor, selectedIds, shareInputs]);

  const totalSharesWeight = useMemo(() => {
    return selectedIds.reduce(
      (sum, id) => sum + Math.max(0, Number(shareInputs[id] ?? 1) || 0),
      0
    );
  }, [selectedIds, shareInputs]);

  const exactSumMinor = useMemo(() => {
    return selectedIds.reduce((sum, id) => {
      const val = Number(exactInputs[id] || 0);
      if (!Number.isFinite(val) || val < 0) return sum;
      return sum + toMinorUnits(val, currency);
    }, 0);
  }, [selectedIds, exactInputs, currency]);

  function toggleParticipant(memberId: string) {
    const eligible = eligibilityMap.get(memberId) ?? true;
    if (!eligible && !isFixedUpfront && !adminOverride) {
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  }

  function stepShare(memberId: string, delta: number) {
    const current = Number(shareInputs[memberId] ?? 1) || 0;
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    setShareInputs((prev) => ({ ...prev, [memberId]: String(next) }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (amountMinor <= 0) {
      setError('Please enter a valid expense amount greater than 0.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one person to split this expense among.');
      return;
    }

    let shareSplits;
    if (splitType === 'shares') {
      shareSplits = selectedIds.map((id) => ({
        memberId: id,
        weight: Math.max(0, Number(shareInputs[id] ?? 1) || 0),
      }));
      if (shareSplits.every((s) => s.weight <= 0)) {
        setError('At least one participant must have a share greater than 0.');
        return;
      }
    }

    let exactSplits;
    if (splitType === 'exact') {
      exactSplits = selectedIds.map((id) => ({
        memberId: id,
        amountMinor: toMinorUnits(Number(exactInputs[id] || 0), currency),
      }));
      if (exactSumMinor !== amountMinor) {
        setError(
          `Exact split sum (${formatMoney(exactSumMinor, currency)}) must equal total (${formatMoney(amountMinor, currency)}).`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        title,
        amountMinor,
        category,
        stopId: stopId || null,
        expenseDate,
        paidByMemberId,
        splitType,
        participantMemberIds: splitType === 'equal' ? selectedIds : undefined,
        shareSplits,
        exactSplits,
        isFixedUpfront,
        adminOverride: hasIneligibleSelected ? adminOverride : false,
        notes,
        actorMemberId: activeMember?.id,
        expectedVersion: editingExpense?.version,
      };

      const res = editingExpense
        ? await api.updateExpense(trip.id, editingExpense.id, payload)
        : await api.createExpense(trip.id, payload);

      onSnapshotUpdate(res.snapshot);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
      subtitle="Late joiners & early leavers are filtered automatically by date."
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Title & Amount */}
        <div className="grid sm:grid-cols-5 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Expense Title *
            </label>
            <input
              required
              type="text"
              placeholder="e.g. Jaipur Dinner or Scooter Rental"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount ({currencyMeta.symbol}) *
            </label>
            <input
              required
              type="number"
              min="0.01"
              step={currencyMeta.minorDigits === 0 ? '1' : '0.01'}
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Category Pills */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Category
          </label>
          <div className="flex flex-wrap gap-1.5">
            {Object.values(EXPENSE_CATEGORIES).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                  category === c.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Date, Paid By & Optional Stop Link */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Expense Date *
            </label>
            <input
              required
              type="date"
              value={expenseDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Paid By *
            </label>
            <select
              value={paidByMemberId}
              onChange={(e) => setPaidByMemberId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {!m.isActive ? '(Left)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Route Stop (optional)
            </label>
            <div className="relative">
              <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={stopId}
                onChange={(e) => setStopId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 pl-7 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">General Trip</option>
                {stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.orderIndex + 1}. {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Fixed upfront & Split Type */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-xl p-3 border border-slate-200/80">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isFixedUpfront}
              onChange={(e) => setIsFixedUpfront(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Fixed / upfront cost
          </label>

          <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5">
            {(['equal', 'shares', 'exact'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSplitType(st)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer capitalize transition-colors ${
                  splitType === st
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Split Participants with Late-Joiner / Early-Leaver Protection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Split Among ({selectedIds.length} selected)
            </label>
            {splitType === 'shares' && (
              <span className="text-xs text-slate-500">
                Total shares: <strong className="text-slate-800">{totalSharesWeight}</strong>
              </span>
            )}
            {splitType === 'exact' && amountMinor > 0 && (
              <span
                className={`text-xs font-semibold ${
                  exactSumMinor === amountMinor
                    ? 'text-emerald-600'
                    : 'text-amber-600'
                }`}
              >
                Allocated: {formatMoney(exactSumMinor, currency)} /{' '}
                {formatMoney(amountMinor, currency)}
              </span>
            )}
          </div>

          {/* Admin Override Toggle if any members are ineligible by date */}
          {members.some((m) => eligibilityMap.get(m.id) === false) &&
            !isFixedUpfront && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Members outside active dates on{' '}
                    <strong>{formatShortDate(expenseDate)}</strong> are excluded by
                    default.
                  </span>
                </div>
                {isAdmin ? (
                  <label className="inline-flex items-center gap-1.5 font-semibold shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminOverride}
                      onChange={(e) => setAdminOverride(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600"
                    />
                    Admin Override
                  </label>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 shrink-0">
                    <Lock className="w-3 h-3" />
                    Admin only
                  </span>
                )}
              </div>
            )}

          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {members.map((m) => {
              const eligible = eligibilityMap.get(m.id) ?? true;
              const locked = !eligible && !isFixedUpfront && !adminOverride;
              const checked = selectedIds.includes(m.id);
              const equalShare = equalPreview.get(m.id);
              const weightedShare = sharePreview.get(m.id);

              return (
                <div
                  key={m.id}
                  onClick={() => !locked && toggleParticipant(m.id)}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all ${
                    locked
                      ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                      : checked
                        ? 'bg-indigo-50/50 border-indigo-300 cursor-pointer'
                        : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => {}}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <Avatar name={m.name} color={m.avatarColor} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900">
                          {m.name}
                        </span>
                        {m.id === paidByMemberId && (
                          <Badge className="bg-slate-100 text-slate-700 border-slate-200">
                            Payer
                          </Badge>
                        )}
                        {!eligible && (
                          <Badge className="bg-amber-50 text-amber-700 border-amber-200">
                            {expenseDate < m.joinedAt.slice(0, 10)
                              ? `Joined ${formatShortDate(m.joinedAt)}`
                              : `Left ${formatShortDate(m.leftAt)}`}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  {splitType === 'equal' ? (
                    <span className="text-xs font-semibold text-slate-700 shrink-0">
                      {checked && equalShare !== undefined
                        ? formatMoney(equalShare, currency)
                        : '—'}
                    </span>
                  ) : splitType === 'shares' ? (
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
                        <button
                          type="button"
                          disabled={!checked}
                          onClick={() => stepShare(m.id, -0.5)}
                          className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          aria-label="Decrease share"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          disabled={!checked}
                          value={shareInputs[m.id] ?? '1'}
                          onChange={(e) =>
                            setShareInputs((prev) => ({
                              ...prev,
                              [m.id]: e.target.value,
                            }))
                          }
                          className="w-11 text-center text-xs font-bold text-slate-900 focus:outline-none disabled:bg-slate-100"
                        />
                        <button
                          type="button"
                          disabled={!checked}
                          onClick={() => stepShare(m.id, 0.5)}
                          className="p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          aria-label="Increase share"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-xs font-semibold text-slate-700 w-16 text-right">
                        {checked && weightedShare !== undefined
                          ? formatMoney(weightedShare, currency, { compact: true })
                          : '—'}
                      </span>
                    </div>
                  ) : (
                    <input
                      type="number"
                      min="0"
                      step={currencyMeta.minorDigits === 0 ? '1' : '0.01'}
                      disabled={!checked}
                      placeholder="0.00"
                      value={exactInputs[m.id] ?? ''}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setExactInputs((prev) => ({
                          ...prev,
                          [m.id]: e.target.value,
                        }))
                      }
                      className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs text-right font-semibold bg-white disabled:bg-slate-100"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Notes (optional)
          </label>
          <input
            type="text"
            placeholder="Receipt note, split reason..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? 'Saving...'
              : editingExpense
                ? 'Update Expense'
                : 'Save Expense'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

import { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  MapPin,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client.js';
import { formatMoney } from '../../../shared/currency.js';
import type {
  Expense,
  ExpenseCategory,
  TripMember,
  TripSnapshot,
} from '../../../shared/types.js';
import { EXPENSE_CATEGORIES, formatShortDate } from '../../utils/format.js';
import { Avatar, Badge, Button, Card, EmptyState } from '../ui/Primitives.js';
import { ExpenseModal } from './ExpenseModal.js';

interface ExpensesTabProps {
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  onSnapshotUpdate: (snapshot: TripSnapshot) => void;
  onError: (msg: string) => void;
}

export function ExpensesTab({
  snapshot,
  activeMember,
  onSnapshotUpdate,
  onError,
}: ExpensesTabProps) {
  const { trip, members, expenses, analytics } = snapshot;
  const currency = trip.baseCurrency;
  const isClosed = trip.status === 'closed';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );
  const stopMap = useMemo(
    () => new Map(snapshot.stops.map((s) => [s.id, s])),
    [snapshot.stops]
  );

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (categoryFilter !== 'all' && e.category !== categoryFilter) {
          return false;
        }
        if (
          searchQuery.trim() &&
          !e.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      })
      .slice()
      .reverse();
  }, [expenses, categoryFilter, searchQuery]);

  async function handleDelete(expense: Expense) {
    try {
      const res = await api.deleteExpense(
        trip.id,
        expense.id,
        activeMember?.name
      );
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete expense.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Live Running Balances Strip (Req 4.4) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
            Live Running Balances
          </h2>
          <span className="text-xs text-slate-500">
            Total Spend:{' '}
            <strong className="text-slate-900">
              {formatMoney(analytics.totalCostMinor, currency)}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {analytics.memberBalances.map((b) => {
            const isPositive = b.netBalanceMinor > 0;
            const isNegative = b.netBalanceMinor < 0;
            return (
              <Card key={b.memberId} className="p-3.5">
                <div className="flex items-center gap-2">
                  <Avatar name={b.name} color={b.avatarColor} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {b.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Paid {formatMoney(b.totalPaidMinor, currency, { compact: true })}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-baseline justify-between">
                  <span className="text-[11px] text-slate-500">
                    {isPositive ? 'Is owed' : isNegative ? 'Owes' : 'Settled'}
                  </span>
                  <span
                    className={`text-sm font-extrabold ${
                      isPositive
                        ? 'text-emerald-600'
                        : isNegative
                          ? 'text-rose-600'
                          : 'text-slate-600'
                    }`}
                  >
                    {formatMoney(b.netBalanceMinor, currency, { showSign: true })}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search expenses..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ExpenseCategory)
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All Categories</option>
            {Object.values(EXPENSE_CATEGORIES).map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={`/api/trips/${trip.id}/export.csv`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>

          {!isClosed && (
            <Button
              onClick={() => {
                setEditingExpense(null);
                setModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              Add Expense
            </Button>
          )}
        </div>
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <EmptyState
          icon={<Receipt className="w-6 h-6" />}
          title="No expenses logged yet"
          description="Add upfront bookings or day-to-day shared expenses. Late joiners and early leavers are automatically respected."
          action={
            !isClosed ? (
              <Button
                onClick={() => {
                  setEditingExpense(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                Add First Expense
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((exp) => {
            const payer = memberMap.get(exp.paidByMemberId);
            const catMeta = EXPENSE_CATEGORIES[exp.category];
            const linkedStop = exp.stopId ? stopMap.get(exp.stopId) : undefined;
            return (
              <Card
                key={exp.id}
                className="p-4 hover:border-indigo-200 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        {exp.title}
                      </h3>
                      <Badge className={catMeta.badgeClass}>
                        {catMeta.label}
                      </Badge>
                      {linkedStop && (
                        <Badge className="bg-teal-50 text-teal-700 border-teal-200">
                          <MapPin className="w-3 h-3" />
                          {linkedStop.name}
                        </Badge>
                      )}
                      {exp.isFixedUpfront && (
                        <Badge className="bg-slate-100 text-slate-700 border-slate-200">
                          Fixed Upfront
                        </Badge>
                      )}
                      {exp.splitType === 'shares' && (
                        <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                          Shares Split
                        </Badge>
                      )}
                      {exp.splitType === 'exact' && (
                        <Badge className="bg-violet-50 text-violet-700 border-violet-200">
                          Exact Split
                        </Badge>
                      )}
                      {exp.adminOverrideApplied && (
                        <Badge className="bg-amber-50 text-amber-700 border-amber-200">
                          <ShieldAlert className="w-3 h-3" />
                          Admin Override
                        </Badge>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{formatShortDate(exp.expenseDate)}</span>
                      <span>·</span>
                      <span>
                        Paid by{' '}
                        <strong className="text-slate-800">
                          {payer?.name ?? 'Unknown'}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Split among {exp.splits.length}{' '}
                        {exp.splits.length === 1 ? 'person' : 'people'}
                      </span>
                    </div>

                    {/* Split Pills */}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {exp.splits.map((s) => {
                        const m = memberMap.get(s.memberId);
                        return (
                          <span
                            key={s.memberId}
                            className="inline-flex items-center gap-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5 text-slate-700"
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{
                                backgroundColor: m?.avatarColor ?? '#64748b',
                              }}
                            />
                            {m?.name ?? 'Unknown'}:{' '}
                            <strong className="text-slate-900">
                              {formatMoney(s.amountMinor, currency)}
                            </strong>
                          </span>
                        );
                      })}
                    </div>

                    {exp.notes && (
                      <p className="text-xs text-slate-500 italic pt-0.5">
                        {exp.notes}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0 space-y-2">
                    <div className="text-base sm:text-lg font-extrabold text-slate-900">
                      {formatMoney(exp.amountMinor, currency)}
                    </div>
                    {!isClosed && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExpense(exp);
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Edit expense"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                          title="Delete expense"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Mobile Floating Quick-Add Expense Button */}
      {!isClosed && (
        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setModalOpen(true);
          }}
          className="sm:hidden fixed right-4 bottom-20 z-20 inline-flex items-center gap-1.5 px-4 py-3 rounded-full bg-indigo-600 text-white text-sm font-bold shadow-lg shadow-indigo-600/30 active:scale-95 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      )}

      <ExpenseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        snapshot={snapshot}
        activeMember={activeMember}
        editingExpense={editingExpense}
        onSnapshotUpdate={onSnapshotUpdate}
      />
    </div>
  );
}

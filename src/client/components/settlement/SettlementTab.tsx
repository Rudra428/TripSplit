import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  MapPin,
  Printer,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api/client.js';
import { formatMoney, toMajorUnits } from '../../../shared/currency.js';
import type {
  SettlementTransfer,
  TripMember,
  TripSnapshot,
} from '../../../shared/types.js';
import { EXPENSE_CATEGORIES, formatShortDate } from '../../utils/format.js';
import { Avatar, Badge, Button, Card } from '../ui/Primitives.js';

interface SettlementTabProps {
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  onSnapshotUpdate: (snapshot: TripSnapshot) => void;
  onCloseTrip: () => void;
  onError: (msg: string) => void;
}

export function SettlementTab({
  snapshot,
  activeMember,
  onSnapshotUpdate,
  onCloseTrip,
  onError,
}: SettlementTabProps) {
  const { trip, analytics } = snapshot;
  const currency = trip.baseCurrency;
  const isClosed = trip.status === 'closed';
  const isAdmin = activeMember?.role === 'admin';
  const [copiedSummary, setCopiedSummary] = useState(false);

  const categoryChartData = analytics.categoryBreakdown
    .filter((c) => c.amountMinor > 0)
    .map((c) => ({
      name: EXPENSE_CATEGORIES[c.category].label,
      value: toMajorUnits(c.amountMinor, currency),
      amountMinor: c.amountMinor,
      percentage: c.percentage,
      color: EXPENSE_CATEGORIES[c.category].color,
    }));

  const dayChartData = analytics.dayBreakdown.map((d) => ({
    day: formatShortDate(d.date),
    amount: toMajorUnits(d.amountMinor, currency),
    amountMinor: d.amountMinor,
    count: d.count,
  }));

  const memberComparisonData = analytics.memberBalances.map((m) => ({
    name: m.name,
    Paid: toMajorUnits(m.totalPaidMinor, currency),
    Consumed: toMajorUnits(m.totalConsumedMinor, currency),
  }));

  async function handleTogglePaid(transfer: SettlementTransfer) {
    try {
      const res = await api.toggleSettlement(trip.id, {
        fromMemberId: transfer.fromMemberId,
        toMemberId: transfer.toMemberId,
        amountMinor: transfer.amountMinor,
        isPaid: !transfer.isPaid,
        actorName: activeMember?.name,
      });
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  function copySettlementSummary() {
    const lines = [
      `*${trip.name} — TripSplit Settlement*`,
      `Total Spend: ${formatMoney(analytics.totalCostMinor, currency)}`,
      '',
      '*Settlement Plan (Minimised):*',
      ...(analytics.settlementTransfers.length === 0
        ? ['Everyone is already settled!']
        : analytics.settlementTransfers.map(
            (t) =>
              `• ${t.fromName} pays ${t.toName}: ${formatMoney(t.amountMinor, currency)}${t.isPaid ? ' [PAID]' : ''}`
          )),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  }

  const savingsCount = Math.max(
    analytics.rawPairwiseTransferCount - analytics.simplifiedTransferCount,
    0
  );

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <Card
        className={`p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 ${
          isClosed
            ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200'
            : 'bg-gradient-to-r from-indigo-50 to-slate-50 border-indigo-200'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <Badge
              className={
                isClosed
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-indigo-600 text-white border-indigo-600'
              }
            >
              {isClosed ? 'Final Settlement' : 'Live Preview'}
            </Badge>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {isClosed
                ? 'Trip Closed — Final Cost Analysis & Settlement'
                : 'End-of-Trip Analytics & Settlement Preview'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {isClosed
              ? `Closed ${trip.closedAt ? formatShortDate(trip.closedAt) : ''}. All numbers are deterministically computed in integer minor units.`
              : 'Close the trip when finished to lock expenses and finalize settlements.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button size="sm" variant="outline" onClick={copySettlementSummary} className="whitespace-nowrap">
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Summary
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.print()}
            className="whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </Button>
          {!isClosed && isAdmin && (
            <Button size="sm" variant="secondary" onClick={onCloseTrip} className="whitespace-nowrap">
              <Lock className="w-3.5 h-3.5" />
              Close Trip
            </Button>
          )}
        </div>
      </Card>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500">Total Trip Cost</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {formatMoney(analytics.totalCostMinor, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {analytics.expenseCount} expense(s)
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500">
            Per-Person Average
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1">
            {formatMoney(analytics.perPersonAverageMinor, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {analytics.memberBalances.length} group members
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500">
            Settlement Transfers
          </div>
          <div className="text-2xl font-extrabold text-teal-700 mt-1">
            {analytics.simplifiedTransferCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {savingsCount > 0
              ? `Reduced from ${analytics.rawPairwiseTransferCount} raw debts`
              : 'Minimal transaction plan'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs font-medium text-slate-500">
            Settlement Progress
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {
              analytics.settlementTransfers.filter((t) => t.isPaid).length
            }{' '}
            / {analytics.settlementTransfers.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Transfers marked paid
          </div>
        </Card>
      </div>

      {/* Minimised Settlement Plan */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              Minimised Settlement Plan (Debt Simplification)
            </h3>
            <p className="text-xs text-slate-500">
              Circular debts (A→B→C→A) and redundant pairwise transfers are
              automatically cancelled out.
            </p>
          </div>
        </div>

        {analytics.settlementTransfers.length === 0 ? (
          <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center text-sm font-semibold text-emerald-800">
            All balances are zero — everyone is completely settled!
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {analytics.settlementTransfers.map((t) => {
              const upiUrl = t.toUpiId
                ? `upi://pay?pa=${encodeURIComponent(t.toUpiId)}&pn=${encodeURIComponent(t.toName)}&am=${toMajorUnits(t.amountMinor, currency)}&cu=${currency}&tn=${encodeURIComponent(trip.name)}`
                : null;
              return (
                <div
                  key={`${t.fromMemberId}-${t.toMemberId}-${t.amountMinor}`}
                  className={`p-3.5 sm:p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                    t.isPaid
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <Avatar name={t.fromName} color={t.fromColor} size="sm" />
                      <span className="text-sm font-bold text-slate-900">
                        {t.fromName}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <Avatar name={t.toName} color={t.toColor} size="sm" />
                      <span className="text-sm font-bold text-slate-900">
                        {t.toName}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t border-slate-200/70 sm:border-0">
                    <span
                      className={`text-base font-extrabold ${
                        t.isPaid
                          ? 'line-through text-slate-400'
                          : 'text-indigo-700'
                      }`}
                    >
                      {formatMoney(t.amountMinor, currency)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {upiUrl && !t.isPaid && currency === 'INR' && (
                        <a
                          href={upiUrl}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 no-print"
                        >
                          UPI
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleTogglePaid(t)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer no-print whitespace-nowrap ${
                          t.isPaid
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t.isPaid ? 'Paid' : 'Mark Paid'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Charts Row: Category Breakdown & Day-wise Spending Trend */}
      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <h3 className="text-base font-bold text-slate-900 mb-1">
            Category-wise Breakdown
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Where the group spent its budget
          </p>

          {categoryChartData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-sm text-slate-400">
              No expense data yet
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4 items-center">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {categoryChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) =>
                        formatMoney(
                          Math.round(val * (currency === 'JPY' ? 1 : 100)),
                          currency
                        )
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {categoryChartData.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="font-medium text-slate-700">
                        {c.name}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-slate-900">
                        {formatMoney(c.amountMinor, currency, { compact: true })}
                      </span>{' '}
                      <span className="text-slate-400">({c.percentage}%)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-bold text-slate-900 mb-1">
            Day-wise Spending Trend
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Daily expense volume over the trip
          </p>
          {dayChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400">
              No expense data yet
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dayChartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} interval={0} />
                  <YAxis width={48} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val: number) =>
                      formatMoney(
                        Math.round(val * (currency === 'JPY' ? 1 : 100)),
                        currency
                      )
                    }
                  />
                  <Bar
                    dataKey="amount"
                    fill="#4f46e5"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Stop-wise Spend Breakdown (when expenses are linked to route stops) */}
      {analytics.stopBreakdown.some((s) => s.stopId !== null) && (
        <Card className="p-5 space-y-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-600" />
              Spend by Route Stop
            </h3>
            <p className="text-xs text-slate-500">
              How much the group spent at each city or stop along the route
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {analytics.stopBreakdown.map((s) => (
              <div
                key={s.stopId ?? 'general'}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/70"
              >
                <div className="text-xs font-semibold text-slate-600 truncate">
                  {s.stopName}
                </div>
                <div className="text-base font-extrabold text-slate-900 mt-1">
                  {formatMoney(s.amountMinor, currency, { compact: true })}
                </div>
                <div className="text-[11px] text-slate-500">
                  {s.count} {s.count === 1 ? 'expense' : 'expenses'}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Paid vs Consumed Comparison Chart & Detailed Table */}
      <Card className="p-5 space-y-5">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Who Paid vs. Who Consumed
          </h3>
          <p className="text-xs text-slate-500">
            Individual contribution vs. actual fair share (accounting for late
            joiners &amp; partial splits)
          </p>
        </div>

        {memberComparisonData.length > 0 && (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={memberComparisonData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis width={48} tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(val: number) =>
                    formatMoney(
                      Math.round(val * (currency === 'JPY' ? 1 : 100)),
                      currency
                    )
                  }
                />
                <Legend />
                <Bar
                  dataKey="Paid"
                  fill="#0d9488"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="Consumed"
                  fill="#6366f1"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Mobile Stacked Cards */}
        <div className="sm:hidden space-y-2.5">
          {analytics.memberBalances.map((b) => (
            <div
              key={b.memberId}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Avatar name={b.name} color={b.avatarColor} size="sm" />
                  <span className="font-bold text-sm text-slate-900">
                    {b.name}
                  </span>
                </div>
                <span
                  className={`text-sm font-extrabold ${
                    b.netBalanceMinor > 0
                      ? 'text-emerald-600'
                      : b.netBalanceMinor < 0
                        ? 'text-rose-600'
                        : 'text-slate-500'
                  }`}
                >
                  {formatMoney(b.netBalanceMinor, currency, { showSign: true })}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-600">
                <span>
                  Paid:{' '}
                  <strong className="text-slate-900">
                    {formatMoney(b.totalPaidMinor, currency)}
                  </strong>
                </span>
                <span>
                  Consumed:{' '}
                  <strong className="text-slate-900">
                    {formatMoney(b.totalConsumedMinor, currency)}
                  </strong>
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Member</th>
                <th className="py-2.5 px-4 text-right">Paid Out-of-Pocket</th>
                <th className="py-2.5 px-4 text-right">Actually Consumed</th>
                <th className="py-2.5 pl-4 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.memberBalances.map((b) => (
                <tr key={b.memberId}>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2">
                      <Avatar name={b.name} color={b.avatarColor} size="sm" />
                      <span className="font-semibold text-slate-900">
                        {b.name}
                      </span>
                      {!b.isActive && (
                        <Badge className="bg-slate-100 text-slate-600 border-slate-200">
                          Left
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-slate-700">
                    {formatMoney(b.totalPaidMinor, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-slate-700">
                    {formatMoney(b.totalConsumedMinor, currency)}
                  </td>
                  <td
                    className={`py-3 pl-4 text-right font-bold ${
                      b.netBalanceMinor > 0
                        ? 'text-emerald-600'
                        : b.netBalanceMinor < 0
                          ? 'text-rose-600'
                          : 'text-slate-500'
                    }`}
                  >
                    {formatMoney(b.netBalanceMinor, currency, {
                      showSign: true,
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

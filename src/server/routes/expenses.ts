import { Router } from 'express';
import { getDb } from '../db/schema.js';
import {
  StoreError,
  createExpense,
  deleteExpense,
  getTripSnapshotById,
  toggleSettlementPayment,
  updateExpense,
} from '../db/store.js';
import { broadcastTripUpdate } from '../realtime/sse.js';
import { toMajorUnits } from '../../shared/currency.js';
import {
  VALID_CATEGORIES,
  VALID_SPLIT_TYPES,
  isValidDateString,
} from '../../shared/validation.js';
import type { ExpenseCategory, SplitType } from '../../shared/types.js';

export const expensesRouter = Router();

function validateExpensePayload(body: Record<string, unknown>) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const amountMinor = Number(body.amountMinor);
  const category = body.category as ExpenseCategory;
  const expenseDate = typeof body.expenseDate === 'string' ? body.expenseDate : '';
  const paidByMemberId =
    typeof body.paidByMemberId === 'string' ? body.paidByMemberId : '';
  const splitType = body.splitType as SplitType;

  if (!title) throw new StoreError('Expense title is required.', 400);
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new StoreError('Expense amount must be greater than zero.', 400);
  }
  if (!VALID_CATEGORIES.includes(category)) {
    throw new StoreError('Invalid expense category.', 400);
  }
  if (!isValidDateString(expenseDate)) {
    throw new StoreError('Valid expense date is required.', 400);
  }
  if (!paidByMemberId) {
    throw new StoreError('Please select who paid for this expense.', 400);
  }
  if (!VALID_SPLIT_TYPES.includes(splitType)) {
    throw new StoreError('Split type must be "equal" or "exact".', 400);
  }

  return {
    title,
    amountMinor,
    category,
    expenseDate,
    paidByMemberId,
    splitType,
    stopId: typeof body.stopId === 'string' && body.stopId ? body.stopId : null,
    participantMemberIds: Array.isArray(body.participantMemberIds)
      ? (body.participantMemberIds as string[])
      : undefined,
    shareSplits: Array.isArray(body.shareSplits)
      ? (body.shareSplits as Array<{ memberId: string; weight: number }>)
      : undefined,
    exactSplits: Array.isArray(body.exactSplits)
      ? (body.exactSplits as Array<{ memberId: string; amountMinor: number }>)
      : undefined,
    isFixedUpfront: Boolean(body.isFixedUpfront),
    adminOverride: Boolean(body.adminOverride),
    notes: typeof body.notes === 'string' ? body.notes : '',
    actorMemberId:
      typeof body.actorMemberId === 'string' ? body.actorMemberId : undefined,
    expectedVersion:
      typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined,
  };
}

expensesRouter.post('/:tripId/expenses', (req, res, next) => {
  try {
    const input = validateExpensePayload(req.body ?? {});
    const db = getDb();
    const snapshot = createExpense(db, req.params.tripId, input);
    broadcastTripUpdate(
      snapshot.trip.id,
      'expense_added',
      snapshot.trip.version
    );
    res.status(201).json({ snapshot });
  } catch (err) {
    next(err);
  }
});

expensesRouter.patch('/:tripId/expenses/:expenseId', (req, res, next) => {
  try {
    const input = validateExpensePayload(req.body ?? {});
    const db = getDb();
    const snapshot = updateExpense(
      db,
      req.params.tripId,
      req.params.expenseId,
      input
    );
    broadcastTripUpdate(
      snapshot.trip.id,
      'expense_updated',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

expensesRouter.delete('/:tripId/expenses/:expenseId', (req, res, next) => {
  try {
    const actorName =
      typeof req.query.actorName === 'string' ? req.query.actorName : undefined;
    const db = getDb();
    const snapshot = deleteExpense(
      db,
      req.params.tripId,
      req.params.expenseId,
      actorName
    );
    broadcastTripUpdate(
      snapshot.trip.id,
      'expense_deleted',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

expensesRouter.post('/:tripId/settlements/toggle', (req, res, next) => {
  try {
    const { fromMemberId, toMemberId, amountMinor, isPaid, actorName } =
      req.body ?? {};
    if (!fromMemberId || !toMemberId || !Number.isInteger(amountMinor)) {
      throw new StoreError('Invalid settlement payment payload.', 400);
    }
    const db = getDb();
    const snapshot = toggleSettlementPayment(db, req.params.tripId, {
      fromMemberId,
      toMemberId,
      amountMinor,
      isPaid: Boolean(isPaid),
      actorName,
    });
    broadcastTripUpdate(
      snapshot.trip.id,
      'settlement_marked',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

expensesRouter.get('/:tripId/export.csv', (req, res, next) => {
  try {
    const db = getDb();
    const snapshot = getTripSnapshotById(db, req.params.tripId);
    if (!snapshot) {
      throw new StoreError('Trip not found.', 404);
    }

    const memberMap = new Map(snapshot.members.map((m) => [m.id, m.name]));
    const stopMap = new Map(snapshot.stops.map((s) => [s.id, s.name]));
    const currency = snapshot.trip.baseCurrency;

    const escapeCsv = (val: string) =>
      `"${String(val).replace(/"/g, '""')}"`;

    const headers = [
      'Date',
      'Title',
      'Category',
      'Stop',
      `Amount (${currency})`,
      'Paid By',
      'Split Type',
      'Fixed Upfront',
      'Split Breakdown',
      'Notes',
    ];

    const rows = snapshot.expenses.map((e) => {
      const splitSummary = e.splits
        .map(
          (s) =>
            `${memberMap.get(s.memberId) ?? 'Unknown'}: ${toMajorUnits(s.amountMinor, currency)}`
        )
        .join(' | ');
      return [
        escapeCsv(e.expenseDate),
        escapeCsv(e.title),
        escapeCsv(e.category),
        escapeCsv(e.stopId ? (stopMap.get(e.stopId) ?? 'General') : 'General'),
        String(toMajorUnits(e.amountMinor, currency)),
        escapeCsv(memberMap.get(e.paidByMemberId) ?? 'Unknown'),
        escapeCsv(e.splitType),
        e.isFixedUpfront ? 'Yes' : 'No',
        escapeCsv(splitSummary),
        escapeCsv(e.notes),
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${snapshot.trip.joinCode}-expenses.csv"`
    );
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

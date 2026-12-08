import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeEqualSplits,
  computeShareSplits,
  computeTripAnalytics,
  isMemberEligibleForExpense,
  validateExactSplits,
} from '../../shared/finance.js';
import { estimateLegMetrics } from '../../shared/geo.js';
import type {
  ActivityLog,
  CurrencyCode,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  RouteLeg,
  RouteStop,
  SettlementPaymentRecord,
  SplitType,
  TravelMode,
  Trip,
  TripMember,
  TripRole,
  TripSnapshot,
} from '../../shared/types.js';
import { normalizeJoinCode, pickAvatarColor } from '../../shared/validation.js';
import { runInTransaction } from './schema.js';

export class StoreError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 6; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TRIP-${part.slice(0, 3)}${part.slice(3)}`;
}

function mapTrip(row: Record<string, unknown>): Trip {
  return {
    id: String(row.id),
    joinCode: String(row.join_code),
    name: String(row.name),
    origin: String(row.origin),
    destination: String(row.destination),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    baseCurrency: String(row.base_currency) as CurrencyCode,
    status: String(row.status) as Trip['status'],
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    closedAt: row.closed_at ? String(row.closed_at) : null,
  };
}

function mapMember(row: Record<string, unknown>): TripMember {
  return {
    id: String(row.id),
    tripId: String(row.trip_id),
    name: String(row.name),
    role: String(row.role) as TripRole,
    joinedAt: String(row.joined_at),
    leftAt: row.left_at ? String(row.left_at) : null,
    isActive: Number(row.is_active) === 1,
    avatarColor: String(row.avatar_color),
    upiId: row.upi_id ? String(row.upi_id) : null,
  };
}

function mapStop(row: Record<string, unknown>): RouteStop {
  return {
    id: String(row.id),
    tripId: String(row.trip_id),
    orderIndex: Number(row.order_index),
    name: String(row.name),
    stopType: String(row.stop_type) as RouteStop['stopType'],
    arrivalAt: row.arrival_at ? String(row.arrival_at) : null,
    departureAt: row.departure_at ? String(row.departure_at) : null,
    durationMinutes:
      row.duration_minutes !== null && row.duration_minutes !== undefined
        ? Number(row.duration_minutes)
        : null,
    notes: String(row.notes ?? ''),
    lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
    lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
    version: Number(row.version),
  };
}

function mapLeg(row: Record<string, unknown>): RouteLeg {
  return {
    id: String(row.id),
    tripId: String(row.trip_id),
    fromStopId: String(row.from_stop_id),
    toStopId: String(row.to_stop_id),
    travelMode: String(row.travel_mode) as TravelMode,
    estimatedMinutes:
      row.estimated_minutes !== null && row.estimated_minutes !== undefined
        ? Number(row.estimated_minutes)
        : null,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    notes: String(row.notes ?? ''),
  };
}

function bumpTripVersion(db: DatabaseSync, tripId: string): number {
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE trips SET version = version + 1, updated_at = ? WHERE id = ?'
  ).run(now, tripId);
  const row = db
    .prepare('SELECT version FROM trips WHERE id = ?')
    .get(tripId) as { version: number } | undefined;
  return row?.version ?? 1;
}

function logActivity(
  db: DatabaseSync,
  tripId: string,
  actorName: string,
  actionType: ActivityLog['actionType'],
  summary: string
): void {
  db.prepare(
    `INSERT INTO activities (id, trip_id, actor_name, action_type, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), tripId, actorName, actionType, summary, new Date().toISOString());
}

function getOrderedStops(db: DatabaseSync, tripId: string): RouteStop[] {
  const rows = db
    .prepare('SELECT * FROM stops WHERE trip_id = ? ORDER BY order_index ASC')
    .all(tripId) as Record<string, unknown>[];
  return rows.map(mapStop);
}

/**
 * Reconciles `stops` ordering/types (`origin`, `stop`, `destination`) and rebuilds `legs`
 * between consecutive stops while preserving existing travel modes for unchanged pairs.
 */
function syncStopsAndLegs(
  db: DatabaseSync,
  tripId: string,
  orderedStopIds: string[],
  fallbackMode: TravelMode = 'car'
): void {
  const existingStops = getOrderedStops(db, tripId);
  const stopMap = new Map(existingStops.map((s) => [s.id, s]));

  if (orderedStopIds.length < 2) {
    throw new StoreError('A trip route must have at least an origin and a destination.', 400);
  }

  // Update order_index & stop_type
  const updateStopStmt = db.prepare(
    'UPDATE stops SET order_index = ?, stop_type = ?, version = version + 1 WHERE id = ? AND trip_id = ?'
  );

  orderedStopIds.forEach((stopId, idx) => {
    if (!stopMap.has(stopId)) {
      throw new StoreError(`Stop ${stopId} not found in trip.`, 404);
    }
    const stopType: RouteStop['stopType'] =
      idx === 0
        ? 'origin'
        : idx === orderedStopIds.length - 1
          ? 'destination'
          : 'stop';
    updateStopStmt.run(idx, stopType, stopId, tripId);
  });

  // Sync trip origin/destination names to match first and last stops
  const firstStop = stopMap.get(orderedStopIds[0])!;
  const lastStop = stopMap.get(orderedStopIds[orderedStopIds.length - 1])!;
  db.prepare('UPDATE trips SET origin = ?, destination = ? WHERE id = ?').run(
    firstStop.name,
    lastStop.name,
    tripId
  );

  // Preserve existing leg settings by (fromStopId -> toStopId)
  const existingLegs = (
    db.prepare('SELECT * FROM legs WHERE trip_id = ?').all(tripId) as Record<
      string,
      unknown
    >[]
  ).map(mapLeg);

  const legLookup = new Map<string, RouteLeg>();
  for (const leg of existingLegs) {
    legLookup.set(`${leg.fromStopId}->${leg.toStopId}`, leg);
  }

  db.prepare('DELETE FROM legs WHERE trip_id = ?').run(tripId);

  const insertLegStmt = db.prepare(
    `INSERT INTO legs (id, trip_id, from_stop_id, to_stop_id, travel_mode, estimated_minutes, distance_km, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (let i = 0; i < orderedStopIds.length - 1; i++) {
    const fromId = orderedStopIds[i];
    const toId = orderedStopIds[i + 1];
    const fromStop = stopMap.get(fromId)!;
    const toStop = stopMap.get(toId)!;
    const prev = legLookup.get(`${fromId}->${toId}`);
    const mode = prev?.travelMode ?? fallbackMode;
    const estimated =
      prev?.estimatedMinutes != null && prev?.distanceKm != null
        ? { estimatedMinutes: prev.estimatedMinutes, distanceKm: prev.distanceKm }
        : estimateLegMetrics(fromStop, toStop, mode);

    insertLegStmt.run(
      prev?.id ?? randomUUID(),
      tripId,
      fromId,
      toId,
      mode,
      prev?.estimatedMinutes ?? estimated?.estimatedMinutes ?? null,
      prev?.distanceKm ?? estimated?.distanceKm ?? null,
      prev?.notes ?? ''
    );
  }
}

export function getTripSnapshotById(
  db: DatabaseSync,
  tripId: string
): TripSnapshot | null {
  const tripRow = db
    .prepare('SELECT * FROM trips WHERE id = ?')
    .get(tripId) as Record<string, unknown> | undefined;
  if (!tripRow) return null;

  const trip = mapTrip(tripRow);
  const members = (
    db
      .prepare('SELECT * FROM members WHERE trip_id = ? ORDER BY joined_at ASC, rowid ASC')
      .all(tripId) as Record<string, unknown>[]
  ).map(mapMember);

  const stops = getOrderedStops(db, tripId);
  const legs = (
    db.prepare('SELECT * FROM legs WHERE trip_id = ?').all(tripId) as Record<
      string,
      unknown
    >[]
  ).map(mapLeg);

  const expenseRows = db
    .prepare(
      'SELECT * FROM expenses WHERE trip_id = ? ORDER BY expense_date ASC, created_at ASC'
    )
    .all(tripId) as Record<string, unknown>[];

  const splitRows = db
    .prepare(
      `SELECT es.expense_id, es.member_id, es.amount_minor
       FROM expense_splits es
       JOIN expenses e ON e.id = es.expense_id
       WHERE e.trip_id = ?`
    )
    .all(tripId) as Array<{
    expense_id: string;
    member_id: string;
    amount_minor: number;
  }>;

  const splitsByExpense = new Map<string, ExpenseSplit[]>();
  for (const s of splitRows) {
    const list = splitsByExpense.get(s.expense_id) ?? [];
    list.push({ memberId: s.member_id, amountMinor: Number(s.amount_minor) });
    splitsByExpense.set(s.expense_id, list);
  }

  const expenses: Expense[] = expenseRows.map((r) => ({
    id: String(r.id),
    tripId: String(r.trip_id),
    stopId: r.stop_id ? String(r.stop_id) : null,
    title: String(r.title),
    amountMinor: Number(r.amount_minor),
    category: String(r.category) as ExpenseCategory,
    expenseDate: String(r.expense_date),
    paidByMemberId: String(r.paid_by_member_id),
    splitType: String(r.split_type) as SplitType,
    isFixedUpfront: Number(r.is_fixed_upfront) === 1,
    adminOverrideApplied: Number(r.admin_override_applied) === 1,
    notes: String(r.notes ?? ''),
    createdByMemberId: r.created_by_member_id ? String(r.created_by_member_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    version: Number(r.version),
    splits: splitsByExpense.get(String(r.id)) ?? [],
  }));

  const settlementPayments: SettlementPaymentRecord[] = (
    db
      .prepare('SELECT * FROM settlement_payments WHERE trip_id = ?')
      .all(tripId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    tripId: String(r.trip_id),
    fromMemberId: String(r.from_member_id),
    toMemberId: String(r.to_member_id),
    amountMinor: Number(r.amount_minor),
    isPaid: Number(r.is_paid) === 1,
    paidAt: r.paid_at ? String(r.paid_at) : null,
  }));

  const activities: ActivityLog[] = (
    db
      .prepare(
        'SELECT * FROM activities WHERE trip_id = ? ORDER BY created_at DESC LIMIT 60'
      )
      .all(tripId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    tripId: String(r.trip_id),
    actorName: String(r.actor_name),
    actionType: String(r.action_type) as ActivityLog['actionType'],
    summary: String(r.summary),
    createdAt: String(r.created_at),
  }));

  const analytics = computeTripAnalytics(
    members,
    expenses,
    settlementPayments,
    stops
  );

  return {
    trip,
    members,
    stops,
    legs,
    expenses,
    settlementPayments,
    activities,
    analytics,
  };
}

export function getTripSnapshotByCode(
  db: DatabaseSync,
  joinCode: string
): TripSnapshot | null {
  const normalized = normalizeJoinCode(joinCode);
  const row = db
    .prepare('SELECT id FROM trips WHERE UPPER(join_code) = ?')
    .get(normalized) as { id: string } | undefined;
  if (!row) return null;
  return getTripSnapshotById(db, row.id);
}

export function listTripSummaries(db: DatabaseSync) {
  const rows = db
    .prepare(
      `SELECT t.*,
        (SELECT COUNT(*) FROM members m WHERE m.trip_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM stops s WHERE s.trip_id = t.id) AS stop_count,
        (SELECT COALESCE(SUM(e.amount_minor), 0) FROM expenses e WHERE e.trip_id = t.id) AS total_cost_minor
       FROM trips t
       ORDER BY t.updated_at DESC
       LIMIT 20`
    )
    .all() as Record<string, unknown>[];

  return rows.map((r) => ({
    ...mapTrip(r),
    memberCount: Number(r.member_count),
    stopCount: Number(r.stop_count),
    totalCostMinor: Number(r.total_cost_minor),
  }));
}

export interface CreateTripInput {
  name: string;
  origin: string;
  destination: string;
  originLat?: number | null;
  originLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  creatorName: string;
  initialTravelMode?: TravelMode;
  joinCode?: string;
}

export function createTrip(
  db: DatabaseSync,
  input: CreateTripInput
): { snapshot: TripSnapshot; creatorMemberId: string } {
  return runInTransaction(db, () => {
    const tripId = randomUUID();
    const creatorId = randomUUID();
    const originId = randomUUID();
    const destId = randomUUID();
    const legId = randomUUID();
    const now = new Date().toISOString();

    let joinCode = input.joinCode
      ? normalizeJoinCode(input.joinCode)
      : generateJoinCode();
    while (
      db.prepare('SELECT 1 FROM trips WHERE join_code = ?').get(joinCode)
    ) {
      joinCode = generateJoinCode();
    }

    db.prepare(
      `INSERT INTO trips (id, join_code, name, origin, destination, start_date, end_date, base_currency, status, version, created_at, updated_at, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, NULL)`
    ).run(
      tripId,
      joinCode,
      input.name.trim(),
      input.origin.trim(),
      input.destination.trim(),
      input.startDate,
      input.endDate,
      input.baseCurrency,
      now,
      now
    );

    const joinedAt = `${input.startDate}T08:00:00.000Z`;
    db.prepare(
      `INSERT INTO members (id, trip_id, name, role, joined_at, left_at, is_active, avatar_color, upi_id)
       VALUES (?, ?, ?, 'admin', ?, NULL, 1, ?, NULL)`
    ).run(creatorId, tripId, input.creatorName.trim(), joinedAt, pickAvatarColor(0));

    const originLat = input.originLat ?? null;
    const originLng = input.originLng ?? null;
    const destLat = input.destinationLat ?? null;
    const destLng = input.destinationLng ?? null;
    const initialMode = input.initialTravelMode ?? 'car';
    const initialMetrics = estimateLegMetrics(
      { lat: originLat, lng: originLng },
      { lat: destLat, lng: destLng },
      initialMode
    );

    db.prepare(
      `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
       VALUES (?, ?, 0, ?, 'origin', ?, ?, NULL, 'Trip starting point', ?, ?, 1)`
    ).run(originId, tripId, input.origin.trim(), `${input.startDate}T08:00`, `${input.startDate}T09:00`, originLat, originLng);

    db.prepare(
      `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
       VALUES (?, ?, 1, ?, 'destination', ?, ?, NULL, 'Final destination', ?, ?, 1)`
    ).run(destId, tripId, input.destination.trim(), `${input.endDate}T16:00`, `${input.endDate}T18:00`, destLat, destLng);

    db.prepare(
      `INSERT INTO legs (id, trip_id, from_stop_id, to_stop_id, travel_mode, estimated_minutes, distance_km, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, '')`
    ).run(
      legId,
      tripId,
      originId,
      destId,
      initialMode,
      initialMetrics?.estimatedMinutes ?? null,
      initialMetrics?.distanceKm ?? null
    );

    logActivity(
      db,
      tripId,
      input.creatorName.trim(),
      'trip_created',
      `${input.creatorName.trim()} created "${input.name.trim()}" (${input.origin.trim()} → ${input.destination.trim()})`
    );

    return {
      snapshot: getTripSnapshotById(db, tripId)!,
      creatorMemberId: creatorId,
    };
  });
}

export function joinTrip(
  db: DatabaseSync,
  joinCode: string,
  input: { name: string; joinedAt?: string; role?: TripRole; upiId?: string | null }
): { snapshot: TripSnapshot; member: TripMember } {
  return runInTransaction(db, () => {
    const normalized = normalizeJoinCode(joinCode);
    const tripRow = db
      .prepare('SELECT id, status FROM trips WHERE UPPER(join_code) = ?')
      .get(normalized) as { id: string; status: string } | undefined;

    if (!tripRow) {
      throw new StoreError('Trip not found for this join code.', 404, 'TRIP_NOT_FOUND');
    }

    const existingCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM members WHERE trip_id = ?')
        .get(tripRow.id) as { cnt: number }
    ).cnt;

    const memberId = randomUUID();
    const joinedAt = input.joinedAt?.trim() || new Date().toISOString();
    const role: TripRole = input.role === 'admin' ? 'admin' : 'member';
    const color = pickAvatarColor(existingCount);

    db.prepare(
      `INSERT INTO members (id, trip_id, name, role, joined_at, left_at, is_active, avatar_color, upi_id)
       VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`
    ).run(
      memberId,
      tripRow.id,
      input.name.trim(),
      role,
      joinedAt,
      color,
      input.upiId?.trim() || null
    );

    bumpTripVersion(db, tripRow.id);
    logActivity(
      db,
      tripRow.id,
      input.name.trim(),
      'member_joined',
      `${input.name.trim()} joined the trip (${joinedAt.slice(0, 10)})`
    );

    const snapshot = getTripSnapshotById(db, tripRow.id)!;
    const member = snapshot.members.find((m) => m.id === memberId)!;
    return { snapshot, member };
  });
}

export function updateMember(
  db: DatabaseSync,
  tripId: string,
  memberId: string,
  input: {
    actorMemberId?: string;
    isActive?: boolean;
    leftAt?: string | null;
    joinedAt?: string;
    role?: TripRole;
    upiId?: string | null;
  }
): TripSnapshot {
  return runInTransaction(db, () => {
    const memberRow = db
      .prepare('SELECT * FROM members WHERE id = ? AND trip_id = ?')
      .get(memberId, tripId) as Record<string, unknown> | undefined;

    if (!memberRow) {
      throw new StoreError('Member not found.', 404);
    }

    const actorRow = input.actorMemberId
      ? (db
          .prepare('SELECT * FROM members WHERE id = ? AND trip_id = ?')
          .get(input.actorMemberId, tripId) as Record<string, unknown> | undefined)
      : undefined;

    const actorName = actorRow ? String(actorRow.name) : 'Trip Admin';
    if (actorRow && String(actorRow.role) !== 'admin' && actorRow.id !== memberId) {
      throw new StoreError(
        'Only a Trip Admin can manage other members.',
        403,
        'FORBIDDEN'
      );
    }

    const member = mapMember(memberRow);
    const nextIsActive =
      input.isActive !== undefined ? input.isActive : member.isActive;
    const nextLeftAt =
      input.leftAt !== undefined
        ? input.leftAt
        : nextIsActive
          ? null
          : member.leftAt ?? new Date().toISOString();
    const nextJoinedAt = input.joinedAt ?? member.joinedAt;
    const nextRole = input.role ?? member.role;
    const nextUpiId = input.upiId !== undefined ? input.upiId : member.upiId ?? null;

    if (
      member.role === 'admin' &&
      member.isActive &&
      (nextRole !== 'admin' || !nextIsActive)
    ) {
      const adminCount = (
        db
          .prepare(
            "SELECT COUNT(*) as cnt FROM members WHERE trip_id = ? AND role = 'admin' AND is_active = 1"
          )
          .get(tripId) as { cnt: number }
      ).cnt;
      if (adminCount <= 1) {
        throw new StoreError(
          'At least one active Trip Admin must remain on the trip.',
          400
        );
      }
    }

    db.prepare(
      `UPDATE members
       SET is_active = ?, left_at = ?, joined_at = ?, role = ?, upi_id = ?
       WHERE id = ? AND trip_id = ?`
    ).run(
      nextIsActive ? 1 : 0,
      nextLeftAt,
      nextJoinedAt,
      nextRole,
      nextUpiId,
      memberId,
      tripId
    );

    bumpTripVersion(db, tripId);

    if (member.isActive && !nextIsActive) {
      logActivity(
        db,
        tripId,
        actorName,
        'member_left',
        `${member.name} marked as left/inactive from ${nextLeftAt?.slice(0, 10)}`
      );
    } else if (!member.isActive && nextIsActive) {
      logActivity(
        db,
        tripId,
        actorName,
        'member_rejoined',
        `${member.name} rejoined as active member`
      );
    } else if (member.role !== nextRole) {
      logActivity(
        db,
        tripId,
        actorName,
        'member_role_changed',
        `${member.name}'s role changed to ${nextRole}`
      );
    }

    return getTripSnapshotById(db, tripId)!;
  });
}

export function addStop(
  db: DatabaseSync,
  tripId: string,
  input: {
    name: string;
    insertAfterStopId?: string | null;
    arrivalAt?: string | null;
    departureAt?: string | null;
    durationMinutes?: number | null;
    notes?: string;
    lat?: number | null;
    lng?: number | null;
    travelMode?: TravelMode;
    actorName?: string;
  }
): TripSnapshot {
  return runInTransaction(db, () => {
    const stops = getOrderedStops(db, tripId);
    const newStopId = randomUUID();

    db.prepare(
      `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
       VALUES (?, ?, ?, ?, 'stop', ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      newStopId,
      tripId,
      stops.length,
      input.name.trim(),
      input.arrivalAt ?? null,
      input.departureAt ?? null,
      input.durationMinutes ?? null,
      input.notes?.trim() ?? '',
      input.lat ?? null,
      input.lng ?? null
    );

    const ids = stops.map((s) => s.id);
    if (input.insertAfterStopId) {
      const idx = ids.indexOf(input.insertAfterStopId);
      if (idx >= 0) {
        ids.splice(idx + 1, 0, newStopId);
      } else {
        ids.splice(Math.max(ids.length - 1, 0), 0, newStopId);
      }
    } else {
      // By default, insert right before the destination so origin & destination stay anchored unless reordered
      ids.splice(Math.max(ids.length - 1, 0), 0, newStopId);
    }

    syncStopsAndLegs(db, tripId, ids, input.travelMode ?? 'car');

    if (input.travelMode) {
      // Set travel mode on the leg entering the new stop and recalculate metrics
      db.prepare(
        'UPDATE legs SET travel_mode = ? WHERE trip_id = ? AND to_stop_id = ?'
      ).run(input.travelMode, tripId, newStopId);
    }

    // Recalculate auto distance & time for incoming/outgoing legs of the newly inserted stop
    const refreshedStops = getOrderedStops(db, tripId);
    const stopById = new Map(refreshedStops.map((s) => [s.id, s]));
    const touchedLegs = (
      db
        .prepare(
          'SELECT * FROM legs WHERE trip_id = ? AND (from_stop_id = ? OR to_stop_id = ?)'
        )
        .all(tripId, newStopId, newStopId) as Record<string, unknown>[]
    ).map(mapLeg);

    for (const l of touchedLegs) {
      const fromS = stopById.get(l.fromStopId);
      const toS = stopById.get(l.toStopId);
      if (fromS && toS) {
        const metrics = estimateLegMetrics(fromS, toS, l.travelMode);
        if (metrics) {
          db.prepare(
            'UPDATE legs SET distance_km = ?, estimated_minutes = ? WHERE id = ?'
          ).run(metrics.distanceKm, metrics.estimatedMinutes, l.id);
        }
      }
    }

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      input.actorName?.trim() || 'Member',
      'stop_added',
      `Added stop "${input.name.trim()}" to the route`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function updateStop(
  db: DatabaseSync,
  tripId: string,
  stopId: string,
  input: {
    name?: string;
    arrivalAt?: string | null;
    departureAt?: string | null;
    durationMinutes?: number | null;
    notes?: string;
    lat?: number | null;
    lng?: number | null;
    expectedVersion?: number;
    actorName?: string;
  }
): TripSnapshot {
  return runInTransaction(db, () => {
    const row = db
      .prepare('SELECT * FROM stops WHERE id = ? AND trip_id = ?')
      .get(stopId, tripId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new StoreError('Stop not found.', 404);
    }

    const current = mapStop(row);
    if (
      input.expectedVersion !== undefined &&
      current.version !== input.expectedVersion
    ) {
      throw new StoreError(
        'This stop was modified by another member. Refreshing latest route.',
        409,
        'VERSION_CONFLICT'
      );
    }

    const nextName = input.name?.trim() || current.name;
    db.prepare(
      `UPDATE stops
       SET name = ?, arrival_at = ?, departure_at = ?, duration_minutes = ?, notes = ?, lat = ?, lng = ?, version = version + 1
       WHERE id = ? AND trip_id = ?`
    ).run(
      nextName,
      input.arrivalAt !== undefined ? input.arrivalAt : current.arrivalAt,
      input.departureAt !== undefined ? input.departureAt : current.departureAt,
      input.durationMinutes !== undefined
        ? input.durationMinutes
        : current.durationMinutes,
      input.notes !== undefined ? input.notes : current.notes,
      input.lat !== undefined ? input.lat : current.lat,
      input.lng !== undefined ? input.lng : current.lng,
      stopId,
      tripId
    );

    const ordered = getOrderedStops(db, tripId);
    const stopById = new Map(ordered.map((s) => [s.id, s]));
    if (ordered[0]?.id === stopId) {
      db.prepare('UPDATE trips SET origin = ? WHERE id = ?').run(nextName, tripId);
    }
    if (ordered[ordered.length - 1]?.id === stopId) {
      db.prepare('UPDATE trips SET destination = ? WHERE id = ?').run(
        nextName,
        tripId
      );
    }

    // If coordinates were set/updated, refresh connected legs' auto distance & time
    if (input.lat !== undefined || input.lng !== undefined) {
      const connectedLegs = (
        db
          .prepare(
            'SELECT * FROM legs WHERE trip_id = ? AND (from_stop_id = ? OR to_stop_id = ?)'
          )
          .all(tripId, stopId, stopId) as Record<string, unknown>[]
      ).map(mapLeg);

      for (const l of connectedLegs) {
        const fromS = stopById.get(l.fromStopId);
        const toS = stopById.get(l.toStopId);
        if (fromS && toS) {
          const metrics = estimateLegMetrics(fromS, toS, l.travelMode);
          if (metrics) {
            db.prepare(
              'UPDATE legs SET distance_km = ?, estimated_minutes = ? WHERE id = ?'
            ).run(metrics.distanceKm, metrics.estimatedMinutes, l.id);
          }
        }
      }
    }

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      input.actorName?.trim() || 'Member',
      'stop_updated',
      `Updated stop "${nextName}"`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function reorderStops(
  db: DatabaseSync,
  tripId: string,
  orderedStopIds: string[],
  actorName?: string
): TripSnapshot {
  return runInTransaction(db, () => {
    const existing = getOrderedStops(db, tripId);
    if (existing.length !== orderedStopIds.length) {
      throw new StoreError('Ordered stop list does not match current trip stops.', 400);
    }
    syncStopsAndLegs(db, tripId, orderedStopIds);
    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actorName?.trim() || 'Member',
      'stop_reordered',
      'Reordered route stops'
    );
    return getTripSnapshotById(db, tripId)!;
  });
}

export function deleteStop(
  db: DatabaseSync,
  tripId: string,
  stopId: string,
  actorName?: string
): TripSnapshot {
  return runInTransaction(db, () => {
    const existing = getOrderedStops(db, tripId);
    if (existing.length <= 2) {
      throw new StoreError(
        'Cannot remove stop: a trip requires at least an origin and a destination.',
        400
      );
    }
    const target = existing.find((s) => s.id === stopId);
    if (!target) {
      throw new StoreError('Stop not found.', 404);
    }

    const remainingIds = existing.filter((s) => s.id !== stopId).map((s) => s.id);
    db.prepare('DELETE FROM stops WHERE id = ? AND trip_id = ?').run(stopId, tripId);
    syncStopsAndLegs(db, tripId, remainingIds);

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actorName?.trim() || 'Member',
      'stop_removed',
      `Removed stop "${target.name}" from route`
    );
    return getTripSnapshotById(db, tripId)!;
  });
}

export function updateLeg(
  db: DatabaseSync,
  tripId: string,
  legId: string,
  input: {
    travelMode?: TravelMode;
    estimatedMinutes?: number | null;
    distanceKm?: number | null;
    notes?: string;
    actorName?: string;
  }
): TripSnapshot {
  return runInTransaction(db, () => {
    const row = db
      .prepare('SELECT * FROM legs WHERE id = ? AND trip_id = ?')
      .get(legId, tripId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new StoreError('Route leg not found.', 404);
    }
    const leg = mapLeg(row);
    const nextMode = input.travelMode ?? leg.travelMode;
    const stops = getOrderedStops(db, tripId);
    const fromStop = stops.find((s) => s.id === leg.fromStopId);
    const toStop = stops.find((s) => s.id === leg.toStopId);

    const modeChanged =
      input.travelMode !== undefined && input.travelMode !== leg.travelMode;
    const autoMetrics =
      fromStop && toStop ? estimateLegMetrics(fromStop, toStop, nextMode) : null;

    const nextEstimatedMinutes =
      input.estimatedMinutes !== undefined
        ? input.estimatedMinutes
        : modeChanged && autoMetrics
          ? autoMetrics.estimatedMinutes
          : leg.estimatedMinutes ?? autoMetrics?.estimatedMinutes ?? null;

    const nextDistanceKm =
      input.distanceKm !== undefined
        ? input.distanceKm
        : modeChanged && autoMetrics
          ? autoMetrics.distanceKm
          : leg.distanceKm ?? autoMetrics?.distanceKm ?? null;

    db.prepare(
      `UPDATE legs SET travel_mode = ?, estimated_minutes = ?, distance_km = ?, notes = ?
       WHERE id = ? AND trip_id = ?`
    ).run(
      nextMode,
      nextEstimatedMinutes,
      nextDistanceKm,
      input.notes !== undefined ? input.notes : leg.notes,
      legId,
      tripId
    );

    const fromName = fromStop?.name ?? 'Stop';
    const toName = toStop?.name ?? 'Stop';

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      input.actorName?.trim() || 'Member',
      'leg_updated',
      `Changed ${fromName} → ${toName} travel mode to ${nextMode}`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export interface UpsertExpenseInput {
  title: string;
  amountMinor: number;
  category: ExpenseCategory;
  expenseDate: string;
  paidByMemberId: string;
  splitType: SplitType;
  stopId?: string | null;
  participantMemberIds?: string[];
  shareSplits?: Array<{ memberId: string; weight: number }>;
  exactSplits?: ExpenseSplit[];
  isFixedUpfront?: boolean;
  adminOverride?: boolean;
  notes?: string;
  actorMemberId?: string;
  expectedVersion?: number;
}

function resolveExpenseSplits(
  db: DatabaseSync,
  tripId: string,
  input: UpsertExpenseInput
): { splits: ExpenseSplit[]; adminOverrideApplied: boolean; actorName: string } {
  const members = (
    db.prepare('SELECT * FROM members WHERE trip_id = ?').all(tripId) as Record<
      string,
      unknown
    >[]
  ).map(mapMember);
  const memberMap = new Map(members.map((m) => [m.id, m]));

  if (!memberMap.has(input.paidByMemberId)) {
    throw new StoreError('Payer is not a member of this trip.', 400);
  }

  const actor = input.actorMemberId ? memberMap.get(input.actorMemberId) : undefined;
  const actorName = actor?.name ?? memberMap.get(input.paidByMemberId)?.name ?? 'Member';

  if (input.stopId) {
    const validStop = db
      .prepare('SELECT id FROM stops WHERE id = ? AND trip_id = ?')
      .get(input.stopId, tripId);
    if (!validStop) {
      throw new StoreError('Selected stop does not belong to this trip.', 400);
    }
  }

  let splits: ExpenseSplit[];
  if (input.splitType === 'equal') {
    const ids = input.participantMemberIds ?? [];
    splits = computeEqualSplits(input.amountMinor, ids);
  } else if (input.splitType === 'shares') {
    splits = computeShareSplits(input.amountMinor, input.shareSplits ?? []);
  } else {
    splits = validateExactSplits(input.amountMinor, input.exactSplits ?? []);
  }

  let hasIneligibleMember = false;
  for (const split of splits) {
    const member = memberMap.get(split.memberId);
    if (!member) {
      throw new StoreError('Split participant is not a member of this trip.', 400);
    }
    if (!isMemberEligibleForExpense(member, input.expenseDate)) {
      hasIneligibleMember = true;
    }
  }

  let adminOverrideApplied = false;
  if (hasIneligibleMember && !input.isFixedUpfront) {
    if (!input.adminOverride) {
      throw new StoreError(
        'Selected participant(s) were not active on this expense date (late joiner or early leaver). Enable Admin Override to include them explicitly.',
        400,
        'ELIGIBILITY_VIOLATION'
      );
    }
    if (actor && actor.role !== 'admin') {
      throw new StoreError(
        'Only a Trip Admin can override late-joiner or early-leaver eligibility.',
        403,
        'FORBIDDEN'
      );
    }
    adminOverrideApplied = true;
  }

  return { splits, adminOverrideApplied, actorName };
}

export function createExpense(
  db: DatabaseSync,
  tripId: string,
  input: UpsertExpenseInput
): TripSnapshot {
  return runInTransaction(db, () => {
    const trip = db
      .prepare('SELECT status FROM trips WHERE id = ?')
      .get(tripId) as { status: string } | undefined;
    if (!trip) throw new StoreError('Trip not found.', 404);
    if (trip.status === 'closed') {
      throw new StoreError(
        'Trip is closed. Reopen the trip to add or modify expenses.',
        400
      );
    }

    const { splits, adminOverrideApplied, actorName } = resolveExpenseSplits(
      db,
      tripId,
      input
    );

    const expenseId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO expenses (
        id, trip_id, stop_id, title, amount_minor, category, expense_date, paid_by_member_id,
        split_type, is_fixed_upfront, admin_override_applied, notes,
        created_by_member_id, created_at, updated_at, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      expenseId,
      tripId,
      input.stopId ?? null,
      input.title.trim(),
      input.amountMinor,
      input.category,
      input.expenseDate,
      input.paidByMemberId,
      input.splitType,
      input.isFixedUpfront ? 1 : 0,
      adminOverrideApplied ? 1 : 0,
      input.notes?.trim() ?? '',
      input.actorMemberId ?? input.paidByMemberId,
      now,
      now
    );

    const splitStmt = db.prepare(
      'INSERT INTO expense_splits (expense_id, member_id, amount_minor) VALUES (?, ?, ?)'
    );
    for (const s of splits) {
      splitStmt.run(expenseId, s.memberId, s.amountMinor);
    }

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actorName,
      'expense_added',
      `${actorName} added expense "${input.title.trim()}"`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function updateExpense(
  db: DatabaseSync,
  tripId: string,
  expenseId: string,
  input: UpsertExpenseInput
): TripSnapshot {
  return runInTransaction(db, () => {
    const existing = db
      .prepare('SELECT version FROM expenses WHERE id = ? AND trip_id = ?')
      .get(expenseId, tripId) as { version: number } | undefined;
    if (!existing) throw new StoreError('Expense not found.', 404);

    if (
      input.expectedVersion !== undefined &&
      existing.version !== input.expectedVersion
    ) {
      throw new StoreError(
        'This expense was edited by someone else at the same time. Please review the latest version.',
        409,
        'VERSION_CONFLICT'
      );
    }

    const { splits, adminOverrideApplied, actorName } = resolveExpenseSplits(
      db,
      tripId,
      input
    );

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE expenses
       SET stop_id = ?, title = ?, amount_minor = ?, category = ?, expense_date = ?,
           paid_by_member_id = ?, split_type = ?, is_fixed_upfront = ?,
           admin_override_applied = ?, notes = ?, updated_at = ?, version = version + 1
       WHERE id = ? AND trip_id = ?`
    ).run(
      input.stopId ?? null,
      input.title.trim(),
      input.amountMinor,
      input.category,
      input.expenseDate,
      input.paidByMemberId,
      input.splitType,
      input.isFixedUpfront ? 1 : 0,
      adminOverrideApplied ? 1 : 0,
      input.notes?.trim() ?? '',
      now,
      expenseId,
      tripId
    );

    db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(expenseId);
    const splitStmt = db.prepare(
      'INSERT INTO expense_splits (expense_id, member_id, amount_minor) VALUES (?, ?, ?)'
    );
    for (const s of splits) {
      splitStmt.run(expenseId, s.memberId, s.amountMinor);
    }

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actorName,
      'expense_updated',
      `${actorName} updated expense "${input.title.trim()}"`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function deleteExpense(
  db: DatabaseSync,
  tripId: string,
  expenseId: string,
  actorName?: string
): TripSnapshot {
  return runInTransaction(db, () => {
    const existing = db
      .prepare('SELECT title FROM expenses WHERE id = ? AND trip_id = ?')
      .get(expenseId, tripId) as { title: string } | undefined;
    if (!existing) throw new StoreError('Expense not found.', 404);

    db.prepare('DELETE FROM expenses WHERE id = ? AND trip_id = ?').run(
      expenseId,
      tripId
    );

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actorName?.trim() || 'Member',
      'expense_deleted',
      `Deleted expense "${existing.title}"`
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function setTripStatus(
  db: DatabaseSync,
  tripId: string,
  status: 'active' | 'closed',
  actorMemberId?: string
): TripSnapshot {
  return runInTransaction(db, () => {
    const actor = actorMemberId
      ? (db
          .prepare('SELECT name, role FROM members WHERE id = ? AND trip_id = ?')
          .get(actorMemberId, tripId) as { name: string; role: string } | undefined)
      : undefined;

    if (actor && actor.role !== 'admin') {
      throw new StoreError('Only a Trip Admin can close or reopen the trip.', 403);
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE trips SET status = ?, closed_at = ? WHERE id = ?').run(
      status,
      status === 'closed' ? now : null,
      tripId
    );

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      actor?.name ?? 'Trip Admin',
      status === 'closed' ? 'trip_closed' : 'trip_reopened',
      status === 'closed'
        ? 'Trip closed — final settlement generated'
        : 'Trip reopened for edits'
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

export function toggleSettlementPayment(
  db: DatabaseSync,
  tripId: string,
  input: {
    fromMemberId: string;
    toMemberId: string;
    amountMinor: number;
    isPaid: boolean;
    actorName?: string;
  }
): TripSnapshot {
  return runInTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id FROM settlement_payments
         WHERE trip_id = ? AND from_member_id = ? AND to_member_id = ? AND amount_minor = ?`
      )
      .get(tripId, input.fromMemberId, input.toMemberId, input.amountMinor) as
      | { id: string }
      | undefined;

    const paidAt = input.isPaid ? new Date().toISOString() : null;

    if (existing) {
      db.prepare(
        'UPDATE settlement_payments SET is_paid = ?, paid_at = ? WHERE id = ?'
      ).run(input.isPaid ? 1 : 0, paidAt, existing.id);
    } else {
      db.prepare(
        `INSERT INTO settlement_payments (id, trip_id, from_member_id, to_member_id, amount_minor, is_paid, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        randomUUID(),
        tripId,
        input.fromMemberId,
        input.toMemberId,
        input.amountMinor,
        input.isPaid ? 1 : 0,
        paidAt
      );
    }

    bumpTripVersion(db, tripId);
    logActivity(
      db,
      tripId,
      input.actorName?.trim() || 'Member',
      'settlement_marked',
      input.isPaid
        ? 'Marked a settlement transfer as paid'
        : 'Marked a settlement transfer as pending'
    );

    return getTripSnapshotById(db, tripId)!;
  });
}

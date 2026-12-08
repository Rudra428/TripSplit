import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { initializeSchema } from '../src/server/db/schema.js';
import {
  StoreError,
  addStop,
  createExpense,
  createTrip,
  deleteStop,
  joinTrip,
  reorderStops,
  setTripStatus,
  toggleSettlementPayment,
  updateExpense,
  updateLeg,
  updateMember,
  updateStop,
} from '../src/server/db/store.js';

function makeTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  return db;
}

test('Section 9 End-to-End Scenario: Rajasthan Trip (multi-stop, late joiner, upfront, settlement)', () => {
  const db = makeTestDb();

  // 1. Aman creates Rajasthan Trip (Day 1-6) Delhi -> Udaipur
  const { snapshot: s1, creatorMemberId: amanId } = createTrip(db, {
    name: 'Rajasthan Trip',
    origin: 'New Delhi',
    destination: 'Udaipur',
    originLat: 28.6139,
    originLng: 77.209,
    destinationLat: 24.5854,
    destinationLng: 73.7125,
    startDate: '2026-12-01',
    endDate: '2026-12-06',
    baseCurrency: 'INR',
    creatorName: 'Aman',
    initialTravelMode: 'train',
  });
  const tripId = s1.trip.id;

  // Add Jaipur and Pushkar
  const s2 = addStop(db, tripId, {
    name: 'Jaipur',
    insertAfterStopId: s1.stops[0].id,
    lat: 26.9124,
    lng: 75.7873,
    travelMode: 'train',
    actorName: 'Aman',
  });
  const jaipurId = s2.stops[1].id;
  const s3 = addStop(db, tripId, {
    name: 'Pushkar',
    insertAfterStopId: jaipurId,
    lat: 26.4897,
    lng: 74.5511,
    travelMode: 'car',
    actorName: 'Aman',
  });

  // Update Pushkar -> Udaipur leg to bus
  const pushkarId = s3.stops[2].id;
  const pushkarToUdaipurLeg = s3.legs.find((l) => l.fromStopId === pushkarId)!;
  updateLeg(db, tripId, pushkarToUdaipurLeg.id, {
    travelMode: 'bus',
    actorName: 'Aman',
  });

  // Invite Riya and Karan on Day 1
  const { member: riya } = joinTrip(db, s1.trip.joinCode, {
    name: 'Riya',
    joinedAt: '2026-12-01T08:05:00.000Z',
  });
  const { member: karan } = joinTrip(db, s1.trip.joinCode, {
    name: 'Karan',
    joinedAt: '2026-12-01T08:10:00.000Z',
  });

  // 3. Aman adds Jaipur hotel booking (₹9,000 = 900000 paise) upfront
  createExpense(db, tripId, {
    title: 'Jaipur Hotel Booking',
    amountMinor: 900000,
    category: 'stay',
    expenseDate: '2026-12-01',
    paidByMemberId: amanId,
    splitType: 'equal',
    participantMemberIds: [amanId, riya.id, karan.id],
    isFixedUpfront: true,
    actorMemberId: amanId,
  });

  // 4. Riya pays ₹2,400 dinner on Day 2 split equally among all 3
  createExpense(db, tripId, {
    title: 'Jaipur Dinner',
    amountMinor: 240000,
    category: 'food',
    expenseDate: '2026-12-02',
    paidByMemberId: riya.id,
    splitType: 'equal',
    participantMemberIds: [amanId, riya.id, karan.id],
    actorMemberId: riya.id,
  });

  // 5. Day 3: Insert Ajmer between Jaipur and Pushkar
  const afterAjmer = addStop(db, tripId, {
    name: 'Ajmer',
    insertAfterStopId: jaipurId,
    lat: 26.4499,
    lng: 74.6399,
    travelMode: 'car',
    actorName: 'Karan',
  });
  assert.deepEqual(
    afterAjmer.stops.map((s) => s.name),
    ['New Delhi', 'Jaipur', 'Ajmer', 'Pushkar', 'Udaipur']
  );

  // 6. Day 4: Neha joins via link
  const { member: neha } = joinTrip(db, s1.trip.joinCode, {
    name: 'Neha',
    joinedAt: '2026-12-04T09:00:00.000Z',
  });

  // 7. Karan pays ₹1,200 scooter rental on Day 4 split among all four
  createExpense(db, tripId, {
    title: 'Scooter Rental',
    amountMinor: 120000,
    category: 'transport',
    expenseDate: '2026-12-04',
    paidByMemberId: karan.id,
    splitType: 'equal',
    participantMemberIds: [amanId, riya.id, karan.id, neha.id],
    actorMemberId: karan.id,
  });

  // 9. Day 6: Admin closes trip
  const closed = setTripStatus(db, tripId, 'closed', amanId);
  assert.equal(closed.trip.status, 'closed');
  assert.equal(closed.analytics.totalCostMinor, 1260000); // ₹12,600

  const byId = new Map(closed.analytics.memberBalances.map((b) => [b.memberId, b]));
  assert.equal(byId.get(amanId)?.netBalanceMinor, 490000); // +₹4,900
  assert.equal(byId.get(riya.id)?.netBalanceMinor, -170000); // -₹1,700
  assert.equal(byId.get(karan.id)?.netBalanceMinor, -290000); // -₹2,900
  assert.equal(byId.get(neha.id)?.netBalanceMinor, -30000); // -₹300 (only scooter!)

  assert.equal(closed.analytics.settlementTransfers.length, 3);
  assert.equal(
    closed.analytics.settlementTransfers.reduce((s, t) => s + t.amountMinor, 0),
    490000
  );

  // Mark one transfer paid
  const t0 = closed.analytics.settlementTransfers[0];
  const afterPay = toggleSettlementPayment(db, tripId, {
    fromMemberId: t0.fromMemberId,
    toMemberId: t0.toMemberId,
    amountMinor: t0.amountMinor,
    isPaid: true,
    actorName: 'Aman',
  });
  assert.equal(afterPay.analytics.settlementTransfers[0].isPaid, true);
});

test('Edge Case 8 & 9: Stop reordering, deleting, travel mode switch & auto metrics', () => {
  const db = makeTestDb();
  const { snapshot: created } = createTrip(db, {
    name: 'Route Edits',
    origin: 'New Delhi',
    destination: 'Jaipur',
    originLat: 28.6139,
    originLng: 77.209,
    destinationLat: 26.9124,
    destinationLng: 75.7873,
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    baseCurrency: 'INR',
    creatorName: 'Aman',
    initialTravelMode: 'car',
  });

  const tripId = created.trip.id;
  const initialLeg = created.legs[0];
  assert.ok((initialLeg.distanceKm ?? 0) > 200);
  assert.ok((initialLeg.estimatedMinutes ?? 0) > 200);

  // Switch leg mode to flight -> updates mode & drastically reduces travel time
  const afterFlight = updateLeg(db, tripId, initialLeg.id, {
    travelMode: 'flight',
    actorName: 'Aman',
  });
  assert.equal(afterFlight.legs[0].travelMode, 'flight');
  assert.ok((afterFlight.legs[0].estimatedMinutes ?? 9999) < (initialLeg.estimatedMinutes ?? 0));

  // Add Agra stop, reorder so Agra becomes origin, verify trip.origin updates
  const withAgra = addStop(db, tripId, {
    name: 'Agra',
    insertAfterStopId: created.stops[0].id,
    lat: 27.1767,
    lng: 78.0081,
    travelMode: 'train',
  });
  const agraId = withAgra.stops[1].id;
  const delhiId = withAgra.stops[0].id;
  const jaipurId = withAgra.stops[2].id;

  const reordered = reorderStops(db, tripId, [agraId, delhiId, jaipurId], 'Aman');
  assert.equal(reordered.trip.origin, 'Agra');
  assert.equal(reordered.stops[0].stopType, 'origin');
  assert.equal(reordered.stops[1].stopType, 'stop');
  assert.equal(reordered.stops[2].stopType, 'destination');

  // Cannot delete when only 2 stops remain
  const afterDelete = deleteStop(db, tripId, delhiId, 'Aman');
  assert.equal(afterDelete.stops.length, 2);
  assert.throws(() => deleteStop(db, tripId, agraId, 'Aman'), StoreError);
});

test('Edge Case 7 & Security Guards: Concurrency, early leaver, closed trip & sole Admin protection', () => {
  const db = makeTestDb();
  const { snapshot: created, creatorMemberId } = createTrip(db, {
    name: 'Goa Trip',
    origin: 'Mumbai',
    destination: 'Goa',
    startDate: '2026-12-01',
    endDate: '2026-12-05',
    baseCurrency: 'INR',
    creatorName: 'Aman',
  });
  const tripId = created.trip.id;

  const { member: raj } = joinTrip(db, created.trip.joinCode, {
    name: 'Raj',
    joinedAt: '2026-12-01T08:00:00.000Z',
    role: 'member',
  });

  // Sole active admin cannot be demoted OR marked as left/inactive
  assert.throws(
    () =>
      updateMember(db, tripId, creatorMemberId, {
        actorMemberId: creatorMemberId,
        role: 'member',
      }),
    StoreError
  );
  assert.throws(
    () =>
      updateMember(db, tripId, creatorMemberId, {
        actorMemberId: creatorMemberId,
        isActive: false,
      }),
    StoreError
  );

  // Regular member cannot mark another member inactive
  assert.throws(
    () =>
      updateMember(db, tripId, creatorMemberId, {
        actorMemberId: raj.id,
        isActive: false,
      }),
    (err: unknown) => err instanceof StoreError && err.status === 403
  );

  // Mark Raj left on Day 2
  updateMember(db, tripId, raj.id, {
    actorMemberId: creatorMemberId,
    isActive: false,
    leftAt: '2026-12-02T18:00:00.000Z',
  });

  // Raj cannot be billed for Day 4 expense without Admin Override
  assert.throws(
    () =>
      createExpense(db, tripId, {
        title: 'Day 4 Dinner',
        amountMinor: 10000,
        category: 'food',
        expenseDate: '2026-12-04',
        paidByMemberId: creatorMemberId,
        splitType: 'equal',
        participantMemberIds: [creatorMemberId, raj.id],
        actorMemberId: raj.id,
      }),
    (err: unknown) => err instanceof StoreError && err.code === 'ELIGIBILITY_VIOLATION'
  );

  // Non-admin cannot apply Admin Override
  assert.throws(
    () =>
      createExpense(db, tripId, {
        title: 'Day 4 Override Attempt',
        amountMinor: 10000,
        category: 'food',
        expenseDate: '2026-12-04',
        paidByMemberId: creatorMemberId,
        splitType: 'equal',
        participantMemberIds: [creatorMemberId, raj.id],
        actorMemberId: raj.id,
        adminOverride: true,
      }),
    (err: unknown) => err instanceof StoreError && err.status === 403
  );

  // Concurrent edit checks on both Stop and Expense
  const stop0 = created.stops[0];
  updateStop(db, tripId, stop0.id, {
    notes: 'Edit A',
    expectedVersion: 1,
  });
  assert.throws(
    () =>
      updateStop(db, tripId, stop0.id, {
        notes: 'Stale Edit B',
        expectedVersion: 1,
      }),
    (err: unknown) => err instanceof StoreError && err.status === 409 && err.code === 'VERSION_CONFLICT'
  );

  const afterExp = createExpense(db, tripId, {
    title: 'Shared Villa',
    amountMinor: 100000,
    category: 'stay',
    expenseDate: '2026-12-01',
    paidByMemberId: creatorMemberId,
    splitType: 'equal',
    participantMemberIds: [creatorMemberId, raj.id],
    actorMemberId: creatorMemberId,
  });
  const expId = afterExp.expenses[0].id;
  updateExpense(db, tripId, expId, {
    title: 'Shared Villa v2',
    amountMinor: 100000,
    category: 'stay',
    expenseDate: '2026-12-01',
    paidByMemberId: creatorMemberId,
    splitType: 'equal',
    participantMemberIds: [creatorMemberId, raj.id],
    actorMemberId: creatorMemberId,
    expectedVersion: 1,
  });
  assert.throws(
    () =>
      updateExpense(db, tripId, expId, {
        title: 'Stale Villa',
        amountMinor: 100000,
        category: 'stay',
        expenseDate: '2026-12-01',
        paidByMemberId: creatorMemberId,
        splitType: 'equal',
        participantMemberIds: [creatorMemberId, raj.id],
        actorMemberId: creatorMemberId,
        expectedVersion: 1,
      }),
    (err: unknown) => err instanceof StoreError && err.status === 409 && err.code === 'VERSION_CONFLICT'
  );

  // Regular member cannot close trip; Admin closes -> expenses locked; Admin reopens -> unlocked
  assert.throws(
    () => setTripStatus(db, tripId, 'closed', raj.id),
    (err: unknown) => err instanceof StoreError && err.status === 403
  );
  setTripStatus(db, tripId, 'closed', creatorMemberId);
  assert.throws(
    () =>
      createExpense(db, tripId, {
        title: 'After Close',
        amountMinor: 5000,
        category: 'food',
        expenseDate: '2026-12-05',
        paidByMemberId: creatorMemberId,
        splitType: 'equal',
        participantMemberIds: [creatorMemberId],
        actorMemberId: creatorMemberId,
      }),
    StoreError
  );
  setTripStatus(db, tripId, 'active', creatorMemberId);
  const reopened = createExpense(db, tripId, {
    title: 'After Reopen',
    amountMinor: 5000,
    category: 'food',
    expenseDate: '2026-12-05',
    paidByMemberId: creatorMemberId,
    splitType: 'equal',
    participantMemberIds: [creatorMemberId],
    actorMemberId: creatorMemberId,
  });
  assert.equal(reopened.expenses.length, 2);
});

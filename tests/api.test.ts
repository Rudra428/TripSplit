import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { createApp } from '../src/server/app.js';
import { resetDbInstance } from '../src/server/db/schema.js';
import type { TripSnapshot } from '../src/shared/types.js';

let server: Server;
let baseUrl = '';
let tempDir = '';

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tripsplit-api-test-'));
  process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
  resetDbInstance();

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  resetDbInstance();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function jsonFetch<T>(
  urlPath: string,
  options?: RequestInit
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

test('HTTP API: Health, seeded journeys, and place/stop suggestions', async () => {
  const health = await jsonFetch<{ ok: boolean }>('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const list = await jsonFetch<{
    trips: Array<{ joinCode: string; status: string }>;
    demoCode: string;
  }>('/api/trips');
  assert.equal(list.status, 200);
  assert.equal(list.body.demoCode, 'RAJ-2026');
  const codes = list.body.trips.map((t) => t.joinCode);
  assert.ok(codes.includes('RAJ-2026'));
  assert.ok(codes.includes('HIM-2026'));
  assert.ok(codes.includes('GOA-2026'));

  const places = await jsonFetch<{ places: Array<{ name: string; lat: number }> }>(
    '/api/suggestions/places?q=Jaip'
  );
  assert.equal(places.status, 200);
  assert.ok(places.body.places.some((p) => p.name === 'Jaipur'));

  const stopGuide = await jsonFetch<{
    suggestion: { city: string; placesToVisit: string[]; localFood: string[] };
  }>('/api/suggestions/stop?city=Jaipur');
  assert.equal(stopGuide.status, 200);
  assert.ok(stopGuide.body.suggestion.placesToVisit.length > 0);
  assert.ok(stopGuide.body.suggestion.localFood.length > 0);
});

test('HTTP API: Full collaborative trip lifecycle, concurrency conflict & CSV export', async () => {
  // 1. Create Trip
  const created = await jsonFetch<{
    snapshot: TripSnapshot;
    creatorMemberId: string;
  }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify({
      name: 'API Integration Trip',
      origin: 'New Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      baseCurrency: 'INR',
      creatorName: 'Aman',
      initialTravelMode: 'train',
    }),
  });
  assert.equal(created.status, 201);
  const tripId = created.body.snapshot.trip.id;
  const joinCode = created.body.snapshot.trip.joinCode;
  const amanId = created.body.creatorMemberId;
  // Auto-geocoded + auto-estimated leg
  assert.ok((created.body.snapshot.legs[0].distanceKm ?? 0) > 100);

  // 2. Late joiner joins on Day 4
  const joined = await jsonFetch<{
    snapshot: TripSnapshot;
    member: { id: string };
  }>(`/api/trips/${joinCode}/join`, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Neha',
      joinedAt: '2026-12-04T10:00:00.000Z',
    }),
  });
  assert.equal(joined.status, 201);
  const nehaId = joined.body.member.id;

  // 3. Insert intermediate stop Jaipur & update travel mode
  const addedStop = await jsonFetch<{ snapshot: TripSnapshot }>(
    `/api/trips/${tripId}/stops`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'Jaipur',
        insertAfterStopId: created.body.snapshot.stops[0].id,
        travelMode: 'car',
        actorName: 'Aman',
      }),
    }
  );
  assert.equal(addedStop.status, 201);
  assert.deepEqual(
    addedStop.body.snapshot.stops.map((s) => s.name),
    ['New Delhi', 'Jaipur', 'Udaipur']
  );

  // 4. Late-joiner Day 1 violation blocked (400)
  const blockedExp = await jsonFetch<{ code: string }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 1 Hotel',
        amountMinor: 500000,
        category: 'stay',
        expenseDate: '2026-12-01',
        paidByMemberId: amanId,
        splitType: 'equal',
        participantMemberIds: [amanId, nehaId],
        actorMemberId: nehaId,
      }),
    }
  );
  assert.equal(blockedExp.status, 400);
  assert.equal(blockedExp.body.code, 'ELIGIBILITY_VIOLATION');

  // 5. Valid Day 4 expense split between Aman & Neha (odd amount rounding: ₹100.01 = 10001 paise) linked to Jaipur stop
  const jaipurStopId = addedStop.body.snapshot.stops[1].id;
  const validExp = await jsonFetch<{ snapshot: TripSnapshot }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Day 4 Scooter & Chai',
        amountMinor: 10001,
        category: 'transport',
        stopId: jaipurStopId,
        expenseDate: '2026-12-04',
        paidByMemberId: amanId,
        splitType: 'equal',
        participantMemberIds: [amanId, nehaId],
        actorMemberId: amanId,
      }),
    }
  );
  assert.equal(validExp.status, 201);
  const exp = validExp.body.snapshot.expenses[0];
  assert.equal(exp.stopId, jaipurStopId);
  assert.equal(
    exp.splits.reduce((s, x) => s + x.amountMinor, 0),
    10001
  );
  assert.equal(validExp.body.snapshot.analytics.stopBreakdown[0].stopName, 'Jaipur');

  // 5b. Shares split expense (2:1 ratio on ₹300 = ₹200 / ₹100)
  const sharesExp = await jsonFetch<{ snapshot: TripSnapshot }>(
    `/api/trips/${tripId}/expenses`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Double Room Upgrade',
        amountMinor: 30000,
        category: 'stay',
        stopId: jaipurStopId,
        expenseDate: '2026-12-04',
        paidByMemberId: amanId,
        splitType: 'shares',
        shareSplits: [
          { memberId: amanId, weight: 2 },
          { memberId: nehaId, weight: 1 },
        ],
        actorMemberId: amanId,
      }),
    }
  );
  assert.equal(sharesExp.status, 201);
  const savedShares = sharesExp.body.snapshot.expenses[1];
  assert.equal(savedShares.splitType, 'shares');
  assert.equal(savedShares.splits.find((s) => s.memberId === amanId)?.amountMinor, 20000);
  assert.equal(savedShares.splits.find((s) => s.memberId === nehaId)?.amountMinor, 10000);

  // 6. Concurrent PATCH conflict (409)
  const patch1 = await jsonFetch<{ snapshot: TripSnapshot }>(
    `/api/trips/${tripId}/expenses/${exp.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        title: 'Day 4 Scooter Updated',
        amountMinor: 10001,
        category: 'transport',
        expenseDate: '2026-12-04',
        paidByMemberId: amanId,
        splitType: 'equal',
        participantMemberIds: [amanId, nehaId],
        actorMemberId: amanId,
        expectedVersion: 1,
      }),
    }
  );
  assert.equal(patch1.status, 200);

  const stalePatch = await jsonFetch<{ code: string }>(
    `/api/trips/${tripId}/expenses/${exp.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        title: 'Stale Concurrent Edit',
        amountMinor: 10001,
        category: 'transport',
        expenseDate: '2026-12-04',
        paidByMemberId: amanId,
        splitType: 'equal',
        participantMemberIds: [amanId, nehaId],
        actorMemberId: amanId,
        expectedVersion: 1,
      }),
    }
  );
  assert.equal(stalePatch.status, 409);
  assert.equal(stalePatch.body.code, 'VERSION_CONFLICT');

  // 7. Close trip & verify CSV export
  const closed = await jsonFetch<{ snapshot: TripSnapshot }>(
    `/api/trips/${tripId}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status: 'closed', actorMemberId: amanId }),
    }
  );
  assert.equal(closed.status, 200);
  assert.equal(closed.body.snapshot.trip.status, 'closed');

  const csvRes = await fetch(`${baseUrl}/api/trips/${tripId}/export.csv`);
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('Day 4 Scooter Updated'));
});

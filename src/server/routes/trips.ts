import { Router } from 'express';
import { getDb } from '../db/schema.js';
import { DEMO_JOIN_CODE, ensureDemoTrip, ensureSampleJourneys } from '../db/seed.js';
import {
  StoreError,
  createTrip,
  getTripSnapshotByCode,
  getTripSnapshotById,
  joinTrip,
  listTripSummaries,
  setTripStatus,
  updateMember,
} from '../db/store.js';
import { broadcastTripUpdate, subscribeTripEvents } from '../realtime/sse.js';
import { geocodePlaceBestEffort } from './suggestions.js';
import {
  VALID_CURRENCIES,
  VALID_TRAVEL_MODES,
  isValidDateString,
} from '../../shared/validation.js';
import type { CurrencyCode, TravelMode, TripRole } from '../../shared/types.js';

export const tripsRouter = Router();

tripsRouter.get('/', (_req, res) => {
  const db = getDb();
  ensureDemoTrip(db, false);
  ensureSampleJourneys(db);
  res.json({ trips: listTripSummaries(db), demoCode: DEMO_JOIN_CODE });
});

tripsRouter.post('/demo/reset', (_req, res) => {
  const db = getDb();
  const code = ensureDemoTrip(db, true);
  const snapshot = getTripSnapshotByCode(db, code)!;
  broadcastTripUpdate(snapshot.trip.id, 'demo_reset', snapshot.trip.version);
  res.json({ snapshot });
});

tripsRouter.post('/', async (req, res, next) => {
  try {
    const {
      name,
      origin,
      destination,
      originLat,
      originLng,
      destinationLat,
      destinationLng,
      startDate,
      endDate,
      baseCurrency,
      creatorName,
      initialTravelMode,
    } = req.body ?? {};

    if (!name?.trim() || !origin?.trim() || !destination?.trim() || !creatorName?.trim()) {
      throw new StoreError(
        'Trip name, origin, destination, and your name are required.',
        400
      );
    }
    if (!isValidDateString(String(startDate)) || !isValidDateString(String(endDate))) {
      throw new StoreError('Valid start and end dates (YYYY-MM-DD) are required.', 400);
    }
    if (String(endDate) < String(startDate)) {
      throw new StoreError('End date cannot be earlier than start date.', 400);
    }

    const currency: CurrencyCode = VALID_CURRENCIES.includes(baseCurrency)
      ? baseCurrency
      : 'INR';
    const mode: TravelMode = VALID_TRAVEL_MODES.includes(initialTravelMode)
      ? initialTravelMode
      : 'car';

    const resolvedOriginCoords =
      typeof originLat === 'number' && typeof originLng === 'number'
        ? { lat: originLat, lng: originLng }
        : await geocodePlaceBestEffort(origin);
    const resolvedDestCoords =
      typeof destinationLat === 'number' && typeof destinationLng === 'number'
        ? { lat: destinationLat, lng: destinationLng }
        : await geocodePlaceBestEffort(destination);

    const db = getDb();
    const result = createTrip(db, {
      name,
      origin,
      destination,
      originLat: resolvedOriginCoords?.lat ?? null,
      originLng: resolvedOriginCoords?.lng ?? null,
      destinationLat: resolvedDestCoords?.lat ?? null,
      destinationLng: resolvedDestCoords?.lng ?? null,
      startDate,
      endDate,
      baseCurrency: currency,
      creatorName,
      initialTravelMode: mode,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

tripsRouter.get('/:codeOrId', (req, res, next) => {
  try {
    const db = getDb();
    const key = req.params.codeOrId;
    const snapshot =
      getTripSnapshotByCode(db, key) ?? getTripSnapshotById(db, key);
    if (!snapshot) {
      throw new StoreError('Trip not found. Check the join code or link.', 404);
    }
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

tripsRouter.get('/:codeOrId/events', (req, res, next) => {
  try {
    const db = getDb();
    const key = req.params.codeOrId;
    const snapshot =
      getTripSnapshotByCode(db, key) ?? getTripSnapshotById(db, key);
    if (!snapshot) {
      throw new StoreError('Trip not found.', 404);
    }
    subscribeTripEvents(snapshot.trip.id, req, res);
  } catch (err) {
    next(err);
  }
});

tripsRouter.post('/:code/join', (req, res, next) => {
  try {
    const { name, joinedAt, role, upiId } = req.body ?? {};
    if (!name?.trim()) {
      throw new StoreError('Please enter your name to join the trip.', 400);
    }

    const db = getDb();
    const result = joinTrip(db, req.params.code, {
      name,
      joinedAt,
      role: role as TripRole | undefined,
      upiId,
    });

    broadcastTripUpdate(
      result.snapshot.trip.id,
      'member_joined',
      result.snapshot.trip.version
    );
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

tripsRouter.patch('/:tripId/members/:memberId', (req, res, next) => {
  try {
    const { actorMemberId, isActive, leftAt, joinedAt, role, upiId } =
      req.body ?? {};
    const db = getDb();
    const snapshot = updateMember(db, req.params.tripId, req.params.memberId, {
      actorMemberId,
      isActive,
      leftAt,
      joinedAt,
      role,
      upiId,
    });

    broadcastTripUpdate(
      snapshot.trip.id,
      'member_updated',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

tripsRouter.post('/:tripId/status', (req, res, next) => {
  try {
    const { status, actorMemberId } = req.body ?? {};
    if (status !== 'active' && status !== 'closed') {
      throw new StoreError('Status must be "active" or "closed".', 400);
    }
    const db = getDb();
    const snapshot = setTripStatus(
      db,
      req.params.tripId,
      status,
      actorMemberId
    );
    broadcastTripUpdate(
      snapshot.trip.id,
      `trip_${status}`,
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

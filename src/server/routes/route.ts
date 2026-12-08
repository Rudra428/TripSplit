import { Router } from 'express';
import { getDb } from '../db/schema.js';
import {
  StoreError,
  addStop,
  deleteStop,
  reorderStops,
  updateLeg,
  updateStop,
} from '../db/store.js';
import { broadcastTripUpdate } from '../realtime/sse.js';
import { VALID_TRAVEL_MODES } from '../../shared/validation.js';
import type { TravelMode } from '../../shared/types.js';
import { geocodePlaceBestEffort } from './suggestions.js';

export const routeRouter = Router();

routeRouter.post('/:tripId/stops', async (req, res, next) => {
  try {
    const {
      name,
      insertAfterStopId,
      arrivalAt,
      departureAt,
      durationMinutes,
      notes,
      lat,
      lng,
      travelMode,
      actorName,
    } = req.body ?? {};

    if (!name?.trim()) {
      throw new StoreError('Stop name is required.', 400);
    }

    const mode: TravelMode = VALID_TRAVEL_MODES.includes(travelMode)
      ? travelMode
      : 'car';

    const coords =
      typeof lat === 'number' && typeof lng === 'number'
        ? { lat, lng }
        : await geocodePlaceBestEffort(name);

    const db = getDb();
    const snapshot = addStop(db, req.params.tripId, {
      name,
      insertAfterStopId,
      arrivalAt,
      departureAt,
      durationMinutes:
        typeof durationMinutes === 'number' ? durationMinutes : null,
      notes,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
      travelMode: mode,
      actorName,
    });

    broadcastTripUpdate(snapshot.trip.id, 'stop_added', snapshot.trip.version);
    res.status(201).json({ snapshot });
  } catch (err) {
    next(err);
  }
});

routeRouter.put('/:tripId/stops/reorder', (req, res, next) => {
  try {
    const { orderedStopIds, actorName } = req.body ?? {};
    if (!Array.isArray(orderedStopIds) || orderedStopIds.length < 2) {
      throw new StoreError('orderedStopIds array (min 2) is required.', 400);
    }
    const db = getDb();
    const snapshot = reorderStops(
      db,
      req.params.tripId,
      orderedStopIds,
      actorName
    );
    broadcastTripUpdate(
      snapshot.trip.id,
      'stop_reordered',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

routeRouter.patch('/:tripId/stops/:stopId', async (req, res, next) => {
  try {
    const {
      name,
      arrivalAt,
      departureAt,
      durationMinutes,
      notes,
      lat,
      lng,
      expectedVersion,
      actorName,
    } = req.body ?? {};

    const db = getDb();
    const coords =
      typeof lat === 'number' && typeof lng === 'number'
        ? { lat, lng }
        : name
          ? await geocodePlaceBestEffort(name)
          : undefined;

    const snapshot = updateStop(db, req.params.tripId, req.params.stopId, {
      name,
      arrivalAt,
      departureAt,
      durationMinutes,
      notes,
      lat: coords?.lat,
      lng: coords?.lng,
      expectedVersion,
      actorName,
    });

    broadcastTripUpdate(
      snapshot.trip.id,
      'stop_updated',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

routeRouter.delete('/:tripId/stops/:stopId', (req, res, next) => {
  try {
    const actorName =
      typeof req.query.actorName === 'string' ? req.query.actorName : undefined;
    const db = getDb();
    const snapshot = deleteStop(
      db,
      req.params.tripId,
      req.params.stopId,
      actorName
    );
    broadcastTripUpdate(
      snapshot.trip.id,
      'stop_removed',
      snapshot.trip.version
    );
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

routeRouter.patch('/:tripId/legs/:legId', (req, res, next) => {
  try {
    const { travelMode, estimatedMinutes, distanceKm, notes, actorName } =
      req.body ?? {};
    if (travelMode !== undefined && !VALID_TRAVEL_MODES.includes(travelMode)) {
      throw new StoreError('Invalid travel mode.', 400);
    }

    const db = getDb();
    const snapshot = updateLeg(db, req.params.tripId, req.params.legId, {
      travelMode,
      estimatedMinutes,
      distanceKm,
      notes,
      actorName,
    });

    broadcastTripUpdate(snapshot.trip.id, 'leg_updated', snapshot.trip.version);
    res.json({ snapshot });
  } catch (err) {
    next(err);
  }
});

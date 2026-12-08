import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import { api, type StopSuggestion } from '../../api/client.js';
import { formatMoney } from '../../../shared/currency.js';
import type {
  RouteLeg,
  RouteStop,
  TravelMode,
  TripMember,
  TripSnapshot,
} from '../../../shared/types.js';
import {
  TRAVEL_MODES,
  formatDateTime,
  formatDuration,
} from '../../utils/format.js';
import { Badge, Button, Card, Modal } from '../ui/Primitives.js';
import { PlaceAutocompleteInput } from '../ui/PlaceAutocompleteInput.js';
import { RouteMap } from './RouteMap.js';

interface RoutePlannerTabProps {
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  onSnapshotUpdate: (snapshot: TripSnapshot) => void;
  onError: (msg: string) => void;
}

export function RoutePlannerTab({
  snapshot,
  activeMember,
  onSnapshotUpdate,
  onError,
}: RoutePlannerTabProps) {
  const { trip, stops, legs } = snapshot;
  const actorName = activeMember?.name ?? 'Member';
  const isClosed = trip.status === 'closed';

  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [editingStop, setEditingStop] = useState<RouteStop | null>(null);
  const [insertAfterStopId, setInsertAfterStopId] = useState<string | null>(null);

  const [stopForm, setStopForm] = useState({
    name: '',
    arrivalAt: '',
    departureAt: '',
    durationMinutes: '',
    notes: '',
    lat: null as number | null,
    lng: null as number | null,
    travelMode: 'car' as TravelMode,
  });

  const [legModalOpen, setLegModalOpen] = useState(false);
  const [editingLeg, setEditingLeg] = useState<RouteLeg | null>(null);
  const [legForm, setLegForm] = useState({
    travelMode: 'car' as TravelMode,
    estimatedMinutes: '',
    distanceKm: '',
    notes: '',
  });

  const [tipsModalOpen, setTipsModalOpen] = useState(false);
  const [tipsLoading, setTipsLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<StopSuggestion | null>(null);
  const [saving, setSaving] = useState(false);
  const [showMobileMap, setShowMobileMap] = useState(true);

  const legByFromStop = new Map(legs.map((l) => [l.fromStopId, l]));
  const stopSpendMap = new Map(
    snapshot.analytics.stopBreakdown
      .filter((s) => s.stopId !== null)
      .map((s) => [s.stopId!, s])
  );

  function openAddStopModal(afterStopId: string | null) {
    setEditingStop(null);
    setInsertAfterStopId(afterStopId);
    setStopForm({
      name: '',
      arrivalAt: '',
      departureAt: '',
      durationMinutes: '',
      notes: '',
      lat: null,
      lng: null,
      travelMode: 'car',
    });
    setStopModalOpen(true);
  }

  function openEditStopModal(stop: RouteStop) {
    setEditingStop(stop);
    setInsertAfterStopId(null);
    setStopForm({
      name: stop.name,
      arrivalAt: stop.arrivalAt ?? '',
      departureAt: stop.departureAt ?? '',
      durationMinutes: stop.durationMinutes ? String(stop.durationMinutes) : '',
      notes: stop.notes ?? '',
      lat: stop.lat ?? null,
      lng: stop.lng ?? null,
      travelMode: 'car',
    });
    setStopModalOpen(true);
  }

  async function handleSaveStop(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const durationMinutes = stopForm.durationMinutes
        ? Number(stopForm.durationMinutes)
        : null;

      if (editingStop) {
        const res = await api.updateStop(trip.id, editingStop.id, {
          name: stopForm.name,
          arrivalAt: stopForm.arrivalAt || null,
          departureAt: stopForm.departureAt || null,
          durationMinutes,
          notes: stopForm.notes,
          lat: stopForm.lat,
          lng: stopForm.lng,
          expectedVersion: editingStop.version,
          actorName,
        });
        onSnapshotUpdate(res.snapshot);
      } else {
        const res = await api.addStop(trip.id, {
          name: stopForm.name,
          insertAfterStopId,
          arrivalAt: stopForm.arrivalAt || null,
          departureAt: stopForm.departureAt || null,
          durationMinutes,
          notes: stopForm.notes,
          lat: stopForm.lat,
          lng: stopForm.lng,
          travelMode: stopForm.travelMode,
          actorName,
        });
        onSnapshotUpdate(res.snapshot);
      }
      setStopModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save stop.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveStop(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= stops.length) return;
    const ids = stops.map((s) => s.id);
    const [removed] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, removed);
    try {
      const res = await api.reorderStops(trip.id, ids, actorName);
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to reorder stops.');
    }
  }

  async function handleDeleteStop(stop: RouteStop) {
    try {
      const res = await api.deleteStop(trip.id, stop.id, actorName);
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Cannot delete stop.');
    }
  }

  async function handleQuickLegMode(leg: RouteLeg, travelMode: TravelMode) {
    try {
      const res = await api.updateLeg(trip.id, leg.id, {
        travelMode,
        actorName,
      });
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update travel mode.');
    }
  }

  function openEditLegModal(leg: RouteLeg) {
    setEditingLeg(leg);
    setLegForm({
      travelMode: leg.travelMode,
      estimatedMinutes: leg.estimatedMinutes ? String(leg.estimatedMinutes) : '',
      distanceKm: leg.distanceKm ? String(leg.distanceKm) : '',
      notes: leg.notes ?? '',
    });
    setLegModalOpen(true);
  }

  async function handleSaveLeg(e: FormEvent) {
    e.preventDefault();
    if (!editingLeg) return;
    setSaving(true);
    try {
      const res = await api.updateLeg(trip.id, editingLeg.id, {
        travelMode: legForm.travelMode,
        estimatedMinutes: legForm.estimatedMinutes
          ? Number(legForm.estimatedMinutes)
          : null,
        distanceKm: legForm.distanceKm ? Number(legForm.distanceKm) : null,
        notes: legForm.notes,
        actorName,
      });
      onSnapshotUpdate(res.snapshot);
      setLegModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update leg.');
    } finally {
      setSaving(false);
    }
  }

  async function openStopSuggestions(city: string) {
    setTipsModalOpen(true);
    setTipsLoading(true);
    setSuggestion(null);
    try {
      const res = await api.fetchStopSuggestions(city);
      setSuggestion(res.suggestion);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load tips.');
      setTipsModalOpen(false);
    } finally {
      setTipsLoading(false);
    }
  }

  const totalDistanceKm = legs.reduce((sum, l) => sum + (l.distanceKm ?? 0), 0);
  const totalEstimatedMinutes = legs.reduce(
    (sum, l) => sum + (l.estimatedMinutes ?? 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Top Route Summary + Map */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-32">
          <div className="flex items-center justify-between lg:hidden">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Route Map
            </span>
            <button
              type="button"
              onClick={() => setShowMobileMap((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-lg cursor-pointer"
            >
              {showMobileMap ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide Map
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Show Map
                </>
              )}
            </button>
          </div>
          <div className={showMobileMap ? 'block' : 'hidden lg:block'}>
            <RouteMap stops={stops} legs={legs} />
          </div>
          <Card className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <span className="font-semibold text-slate-900">{stops.length}</span>{' '}
              stops ·{' '}
              <span className="font-semibold text-slate-900">{legs.length}</span>{' '}
              journey legs
            </div>
            {(totalDistanceKm > 0 || totalEstimatedMinutes > 0) && (
              <div className="font-semibold text-indigo-700">
                {totalDistanceKm > 0 ? `~${totalDistanceKm} km` : ''}
                {totalDistanceKm > 0 && totalEstimatedMinutes > 0 ? ' · ' : ''}
                {totalEstimatedMinutes > 0
                  ? `${formatDuration(totalEstimatedMinutes)} travel`
                  : ''}
              </div>
            )}
          </Card>
        </div>

        {/* Multi-stop Collaborative Itinerary */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Shared Multi-Stop Route
              </h2>
              <p className="text-xs text-slate-500">
                Insert stops anywhere, reorder, and pick travel modes per leg.
              </p>
            </div>
            {!isClosed && (
              <Button
                size="sm"
                className="whitespace-nowrap shrink-0"
                onClick={() =>
                  openAddStopModal(
                    stops.length >= 2 ? stops[stops.length - 2].id : null
                  )
                }
              >
                <Plus className="w-4 h-4" />
                Add Stop
              </Button>
            )}
          </div>

          <div className="space-y-2">
            {stops.map((stop, idx) => {
              const leg = legByFromStop.get(stop.id);
              const nextStop = stops[idx + 1];
              const stopSpend = stopSpendMap.get(stop.id);

              return (
                <div key={stop.id} className="space-y-2">
                  {/* Stop Card */}
                  <Card className="p-4 hover:border-indigo-200 transition-all">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 ${
                            stop.stopType === 'origin'
                              ? 'bg-emerald-600'
                              : stop.stopType === 'destination'
                                ? 'bg-rose-600'
                                : 'bg-indigo-600'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-900">
                              {stop.name}
                            </h3>
                            <Badge
                              className={
                                stop.stopType === 'origin'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : stop.stopType === 'destination'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              }
                            >
                              {stop.stopType === 'origin'
                                ? 'Origin'
                                : stop.stopType === 'destination'
                                  ? 'Destination'
                                  : `Stop #${idx}`}
                            </Badge>
                            {stopSpend && (
                              <Badge className="bg-teal-50 text-teal-700 border-teal-200">
                                {formatMoney(stopSpend.amountMinor, trip.baseCurrency, {
                                  compact: true,
                                })}{' '}
                                · {stopSpend.count}{' '}
                                {stopSpend.count === 1 ? 'expense' : 'expenses'}
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-500">
                            {(stop.arrivalAt || stop.departureAt) && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {stop.arrivalAt
                                  ? `Arr ${formatDateTime(stop.arrivalAt)}`
                                  : ''}
                                {stop.arrivalAt && stop.departureAt ? ' · ' : ''}
                                {stop.departureAt
                                  ? `Dep ${formatDateTime(stop.departureAt)}`
                                  : ''}
                              </span>
                            )}
                            {stop.durationMinutes ? (
                              <span className="font-medium text-slate-700">
                                Stay: {formatDuration(stop.durationMinutes)}
                              </span>
                            ) : null}
                          </div>

                          {stop.notes && (
                            <p className="text-xs text-slate-600 mt-2 bg-slate-50 rounded-lg px-2.5 py-1.5">
                              {stop.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Stop Actions */}
                      <div className="flex items-center justify-end gap-1 shrink-0 pt-1 sm:pt-0 border-t border-slate-100 sm:border-0">
                        <button
                          type="button"
                          onClick={() => openStopSuggestions(stop.name)}
                          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                          title="Places to visit & local food"
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                        {!isClosed && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveStop(idx, -1)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Move up"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === stops.length - 1}
                              onClick={() => handleMoveStop(idx, 1)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              title="Move down"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStopModal(stop)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                              title="Edit stop"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {stops.length > 2 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteStop(stop)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                title="Remove stop"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </Card>

                  {/* Journey Leg Connector */}
                  {leg && nextStop && (
                    <div className="ml-3 pl-3 sm:ml-6 sm:pl-5 border-l-2 border-dashed border-indigo-200 py-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Travel mode from ${stop.name} to ${nextStop.name}`}
                          disabled={isClosed}
                          value={leg.travelMode}
                          onChange={(e) =>
                            handleQuickLegMode(leg, e.target.value as TravelMode)
                          }
                          className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer focus:outline-none ${
                            TRAVEL_MODES[leg.travelMode]?.bgClass ??
                            'bg-slate-50 border-slate-200'
                          }`}
                        >
                          {Object.values(TRAVEL_MODES).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.emoji} {m.label}
                            </option>
                          ))}
                        </select>

                        {(leg.estimatedMinutes || leg.distanceKm) && (
                          <span className="text-xs text-slate-500">
                            {leg.distanceKm ? `${leg.distanceKm} km` : ''}
                            {leg.distanceKm && leg.estimatedMinutes ? ' · ' : ''}
                            {leg.estimatedMinutes
                              ? formatDuration(leg.estimatedMinutes)
                              : ''}
                          </span>
                        )}

                        {leg.notes && (
                          <span className="text-xs text-slate-500 italic">
                            — {leg.notes}
                          </span>
                        )}
                      </div>

                      {!isClosed && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditLegModal(leg)}
                            className="text-[11px] font-medium text-slate-500 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                          >
                            Edit leg
                          </button>
                          <button
                            type="button"
                            onClick={() => openAddStopModal(stop.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Insert stop here
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Add / Edit Stop Modal */}
      <Modal
        open={stopModalOpen}
        onClose={() => setStopModalOpen(false)}
        title={editingStop ? `Edit Stop: ${editingStop.name}` : 'Add Route Stop'}
        subtitle={
          editingStop
            ? 'Update arrival/departure schedule or notes.'
            : 'Insert a stop anywhere along your group itinerary.'
        }
      >
        <form onSubmit={handleSaveStop} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              City / Place Name *
            </label>
            <PlaceAutocompleteInput
              required
              placeholder="Search city, station, or tourist spot..."
              value={stopForm.name}
              coords={{ lat: stopForm.lat, lng: stopForm.lng }}
              onChangeText={(text) =>
                setStopForm((prev) => ({
                  ...prev,
                  name: text,
                  lat: null,
                  lng: null,
                }))
              }
              onSelectPlace={(place) =>
                setStopForm((prev) => ({
                  ...prev,
                  name: place.name,
                  lat: place.lat,
                  lng: place.lng,
                }))
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Planned Arrival
              </label>
              <input
                type="datetime-local"
                value={stopForm.arrivalAt}
                onChange={(e) =>
                  setStopForm({ ...stopForm, arrivalAt: e.target.value })
                }
                className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Planned Departure
              </label>
              <input
                type="datetime-local"
                value={stopForm.departureAt}
                onChange={(e) =>
                  setStopForm({ ...stopForm, departureAt: e.target.value })
                }
                className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Stay Duration (minutes)
              </label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 240"
                value={stopForm.durationMinutes}
                onChange={(e) =>
                  setStopForm({ ...stopForm, durationMinutes: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {!editingStop && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Travel Mode to Stop
                </label>
                <select
                  value={stopForm.travelMode}
                  onChange={(e) =>
                    setStopForm({
                      ...stopForm,
                      travelMode: e.target.value as TravelMode,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {Object.values(TRAVEL_MODES).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.emoji} {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              placeholder="Must-see spots, station details, meetup notes..."
              value={stopForm.notes}
              onChange={(e) => setStopForm({ ...stopForm, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStopModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingStop ? 'Save Changes' : 'Add Stop'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Leg Modal */}
      <Modal
        open={legModalOpen}
        onClose={() => setLegModalOpen(false)}
        title="Edit Journey Leg"
      >
        <form onSubmit={handleSaveLeg} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Travel Mode
            </label>
            <div className="grid grid-cols-3 gap-2">
              {Object.values(TRAVEL_MODES).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLegForm({ ...legForm, travelMode: m.id })}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                    legForm.travelMode === m.id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span>{m.emoji}</span>
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Distance (km)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={legForm.distanceKm}
                onChange={(e) =>
                  setLegForm({ ...legForm, distanceKm: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Est. Travel Time (min)
              </label>
              <input
                type="number"
                min={0}
                value={legForm.estimatedMinutes}
                onChange={(e) =>
                  setLegForm({ ...legForm, estimatedMinutes: e.target.value })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Leg Notes
            </label>
            <input
              type="text"
              placeholder="Train number, cab details, flight PNR..."
              value={legForm.notes}
              onChange={(e) => setLegForm({ ...legForm, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLegModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Leg'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Smart Stop Suggestions Modal */}
      <Modal
        open={tipsModalOpen}
        onClose={() => setTipsModalOpen(false)}
        title={
          suggestion ? `Explore ${suggestion.city}` : 'Loading Stop Guide...'
        }
        subtitle="Places to visit, local food, and travel tips (suggestions only)."
      >
        {tipsLoading ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Fetching local recommendations...
          </div>
        ) : suggestion ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Badge className="bg-amber-50 text-amber-700 border-amber-200">
                <Sparkles className="w-3 h-3" />
                {suggestion.source === 'gemini'
                  ? 'AI Travel Guide'
                  : 'Curated Travel Guide'}
              </Badge>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                <MapPin className="w-3.5 h-3.5 text-indigo-600" />
                Places to Visit
              </h4>
              <ul className="space-y-1.5">
                {suggestion.placesToVisit.map((p) => (
                  <li
                    key={p}
                    className="text-sm text-slate-700 bg-slate-50 rounded-xl px-3 py-2"
                  >
                    {p}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                <Utensils className="w-3.5 h-3.5 text-amber-600" />
                Local Food to Try
              </h4>
              <ul className="space-y-1.5">
                {suggestion.localFood.map((f) => (
                  <li
                    key={f}
                    className="text-sm text-slate-700 bg-amber-50/50 rounded-xl px-3 py-2"
                  >
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900">
              <strong>Travel Tip:</strong> {suggestion.travelTips}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

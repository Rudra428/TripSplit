import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { RouteLeg, RouteStop } from '../../../shared/types.js';
import { TRAVEL_MODES, formatDuration } from '../../utils/format.js';

interface RouteMapProps {
  stops: RouteStop[];
  legs: RouteLeg[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function RouteMap({ stops, legs }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const geocodedStops = stops.filter(
    (s): s is RouteStop & { lat: number; lng: number } =>
      typeof s.lat === 'number' && typeof s.lng === 'number'
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([26.5, 75.5], 6);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    const renderMapLayers = () => {
      group.clearLayers();
      if (geocodedStops.length === 0) return;

      const stopMap = new Map(stops.map((s) => [s.id, s]));

      // Draw legs colored by travel mode + non-overlapping midpoint badges
      for (const leg of legs) {
        const from = stopMap.get(leg.fromStopId);
        const to = stopMap.get(leg.toStopId);
        if (
          from &&
          to &&
          typeof from.lat === 'number' &&
          typeof from.lng === 'number' &&
          typeof to.lat === 'number' &&
          typeof to.lng === 'number'
        ) {
          const modeMeta = TRAVEL_MODES[leg.travelMode] ?? TRAVEL_MODES.car;
          const distPart = leg.distanceKm ? `${leg.distanceKm} km` : '';
          const timePart = leg.estimatedMinutes
            ? formatDuration(leg.estimatedMinutes)
            : '';
          const statText = [distPart, timePart].filter(Boolean).join(' · ');

          L.polyline(
            [
              [from.lat, from.lng],
              [to.lat, to.lng],
            ],
            {
              color: modeMeta.color,
              weight: 4,
              opacity: 0.85,
              dashArray: leg.travelMode === 'flight' ? '8 6' : undefined,
            }
          )
            .bindTooltip(
              `${modeMeta.emoji} ${modeMeta.label}: ${from.name} → ${to.name}${statText ? ` (${statText})` : ''}`
            )
            .addTo(group);

          // Only show permanent midpoint pills when stops are separated enough on screen (> 72px)
          const p1 = map.latLngToLayerPoint([from.lat, from.lng]);
          const p2 = map.latLngToLayerPoint([to.lat, to.lng]);
          const pixelDist = p1.distanceTo(p2);

          if (pixelDist >= 72) {
            const midLat = (from.lat + to.lat) / 2;
            const midLng = (from.lng + to.lng) / 2;
            const legLabelIcon = L.divIcon({
              className: 'tripsplit-leg-badge',
              html: `<div style="background:#ffffff;border:1.5px solid ${modeMeta.color};color:#0f172a;padding:1.5px 6px;border-radius:9999px;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.18);transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:3px;">
                <span>${modeMeta.emoji}</span>
                ${statText ? `<span>${escapeHtml(statText)}</span>` : `<span>${escapeHtml(modeMeta.label)}</span>`}
              </div>`,
              iconSize: [0, 0],
            });

            L.marker([midLat, midLng], {
              icon: legLabelIcon,
              interactive: false,
            }).addTo(group);
          }
        }
      }

      // Draw numbered markers with staggered, non-overlapping stop labels
      const placedLabelBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

      geocodedStops.forEach((stop) => {
        const pos: L.LatLngTuple = [stop.lat, stop.lng];
        const pt = map.latLngToLayerPoint(pos);

        const bg =
          stop.stopType === 'origin'
            ? '#059669'
            : stop.stopType === 'destination'
              ? '#dc2626'
              : '#4f46e5';

        const icon = L.divIcon({
          className: 'custom-stop-marker',
          html: `<div style="background:${bg};color:#fff;width:24px;height:24px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);">${stop.orderIndex + 1}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        const marker = L.marker(pos, { icon }).bindPopup(
          `<div style="font-family:Inter,sans-serif;min-width:150px;">
            <div style="font-weight:700;font-size:13px;">${stop.orderIndex + 1}. ${escapeHtml(stop.name)}</div>
            <div style="font-size:11px;color:#475569;text-transform:capitalize;">${escapeHtml(stop.stopType)}</div>
            ${stop.notes ? `<div style="font-size:11px;margin-top:4px;color:#334155;">${escapeHtml(stop.notes)}</div>` : ''}
          </div>`
        );

        // Pick a non-colliding label placement (right, left, top, bottom)
        const candidates: Array<{
          dir: 'right' | 'left' | 'top' | 'bottom';
          offset: [number, number];
          dx: number;
          dy: number;
        }> = [
          { dir: 'right', offset: [14, 0], dx: 52, dy: 0 },
          { dir: 'left', offset: [-14, 0], dx: -52, dy: 0 },
          { dir: 'top', offset: [0, -14], dx: 0, dy: -26 },
          { dir: 'bottom', offset: [0, 14], dx: 0, dy: 26 },
        ];

        const labelW = Math.min(110, Math.max(60, stop.name.length * 7 + 26));
        const labelH = 22;

        let chosen = candidates[stop.orderIndex % candidates.length];
        for (const cand of candidates) {
          const cx = pt.x + cand.dx;
          const cy = pt.y + cand.dy;
          const box = {
            x1: cx - labelW / 2,
            x2: cx + labelW / 2,
            y1: cy - labelH / 2,
            y2: cy + labelH / 2,
          };
          const overlaps = placedLabelBoxes.some(
            (b) =>
              box.x1 < b.x2 &&
              box.x2 > b.x1 &&
              box.y1 < b.y2 &&
              box.y2 > b.y1
          );
          if (!overlaps) {
            chosen = cand;
            placedLabelBoxes.push(box);
            break;
          }
        }

        marker.bindTooltip(
          `<span style="font-weight:700;">${stop.orderIndex + 1}. ${escapeHtml(stop.name)}</span>`,
          {
            permanent: true,
            direction: chosen.dir,
            offset: chosen.offset,
            className: 'tripsplit-stop-tooltip',
          }
        );

        marker.addTo(group);
      });
    };

    const bounds: L.LatLngTuple[] = geocodedStops.map((s) => [s.lat, s.lng]);
    if (bounds.length === 1) {
      map.setView(bounds[0], 10);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [52, 52] });
    }

    renderMapLayers();
    map.on('zoomend', renderMapLayers);
    return () => {
      map.off('zoomend', renderMapLayers);
    };
  }, [stops, legs, geocodedStops]);

  if (geocodedStops.length === 0) {
    return (
      <div className="h-64 rounded-2xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center text-center p-6">
        <p className="text-sm font-semibold text-slate-700">
          Map preview unavailable for custom stop names
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Pick a place from the location dropdown to pin it on the route map.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-xs bg-white">
      <div ref={containerRef} className="w-full h-60 sm:h-80 lg:h-96" />
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
        <span className="font-semibold text-slate-700">Map Legend:</span>
        {Object.values(TRAVEL_MODES).map((m) => (
          <span key={m.id} className="inline-flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: m.color }}
            />
            {m.emoji} {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

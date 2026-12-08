import type { TravelMode } from './types.js';

export interface PlaceSuggestion {
  name: string;
  subtitle: string;
  fullLabel: string;
  lat: number;
  lng: number;
  source: 'builtin' | 'osm';
}

const MODE_SPEED_KMH: Record<TravelMode, number> = {
  flight: 650,
  train: 68,
  car: 55,
  bus: 45,
  bike: 40,
  walking: 4.8,
};

const MODE_DETOUR_FACTOR: Record<TravelMode, number> = {
  flight: 1.0,
  train: 1.18,
  car: 1.22,
  bus: 1.24,
  bike: 1.22,
  walking: 1.25,
};

const MODE_OVERHEAD_MINUTES: Record<TravelMode, number> = {
  flight: 75,
  train: 15,
  car: 0,
  bus: 10,
  bike: 0,
  walking: 0,
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers between two coordinates.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Estimates realistic route distance (km) and travel duration (minutes) between two points
 * based on the chosen travel mode.
 */
export function estimateLegMetrics(
  from: { lat: number | null; lng: number | null },
  to: { lat: number | null; lng: number | null },
  travelMode: TravelMode
): { distanceKm: number; estimatedMinutes: number } | null {
  if (
    typeof from.lat !== 'number' ||
    typeof from.lng !== 'number' ||
    typeof to.lat !== 'number' ||
    typeof to.lng !== 'number'
  ) {
    return null;
  }

  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const factor = MODE_DETOUR_FACTOR[travelMode] ?? 1.2;
  const distanceKm = Math.max(1, Math.round(straightKm * factor));
  const speed = MODE_SPEED_KMH[travelMode] ?? 50;
  const overhead = MODE_OVERHEAD_MINUTES[travelMode] ?? 0;
  const rawMinutes = (distanceKm / speed) * 60 + overhead;
  // Round to nearest 5 minutes for cleaner UI display (min 5 min)
  const estimatedMinutes = Math.max(5, Math.round(rawMinutes / 5) * 5);

  return { distanceKm, estimatedMinutes };
}

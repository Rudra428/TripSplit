import { useEffect, useState } from 'react';
import type {
  CurrencyCode,
  ExpenseCategory,
  ExpenseSplit,
  SplitType,
  TravelMode,
  TripMember,
  TripRole,
  TripSnapshot,
} from '../../shared/types.js';
import type { PlaceSuggestion } from '../../shared/geo.js';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed (${res.status})`,
      res.status,
      data.code
    );
  }
  return data as T;
}

export interface TripSummaryItem {
  id: string;
  joinCode: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  status: 'active' | 'closed';
  memberCount: number;
  stopCount: number;
  totalCostMinor: number;
}

export interface StopSuggestion {
  city: string;
  source: 'gemini' | 'curated';
  placesToVisit: string[];
  localFood: string[];
  travelTips: string;
}

export const api = {
  listTrips: () =>
    apiRequest<{ trips: TripSummaryItem[]; demoCode: string }>('/api/trips'),

  resetDemoTrip: () =>
    apiRequest<{ snapshot: TripSnapshot }>('/api/trips/demo/reset', {
      method: 'POST',
    }),

  createTrip: (body: {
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
    initialTravelMode: TravelMode;
  }) =>
    apiRequest<{ snapshot: TripSnapshot; creatorMemberId: string }>('/api/trips', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getTrip: (codeOrId: string) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${encodeURIComponent(codeOrId)}`
    ),

  joinTrip: (
    code: string,
    body: { name: string; joinedAt?: string; role?: TripRole; upiId?: string }
  ) =>
    apiRequest<{ snapshot: TripSnapshot; member: TripMember }>(
      `/api/trips/${encodeURIComponent(code)}/join`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  updateMember: (
    tripId: string,
    memberId: string,
    body: {
      actorMemberId?: string;
      isActive?: boolean;
      leftAt?: string | null;
      joinedAt?: string;
      role?: TripRole;
      upiId?: string | null;
    }
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/members/${memberId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  setTripStatus: (
    tripId: string,
    status: 'active' | 'closed',
    actorMemberId?: string
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(`/api/trips/${tripId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, actorMemberId }),
    }),

  addStop: (
    tripId: string,
    body: {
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
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(`/api/trips/${tripId}/stops`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateStop: (
    tripId: string,
    stopId: string,
    body: {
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
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/stops/${stopId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  reorderStops: (
    tripId: string,
    orderedStopIds: string[],
    actorName?: string
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/stops/reorder`,
      {
        method: 'PUT',
        body: JSON.stringify({ orderedStopIds, actorName }),
      }
    ),

  deleteStop: (tripId: string, stopId: string, actorName?: string) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/stops/${stopId}?actorName=${encodeURIComponent(actorName ?? '')}`,
      { method: 'DELETE' }
    ),

  updateLeg: (
    tripId: string,
    legId: string,
    body: {
      travelMode?: TravelMode;
      estimatedMinutes?: number | null;
      distanceKm?: number | null;
      notes?: string;
      actorName?: string;
    }
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/legs/${legId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  createExpense: (
    tripId: string,
    body: {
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
    }
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(`/api/trips/${tripId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateExpense: (
    tripId: string,
    expenseId: string,
    body: {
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
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/expenses/${expenseId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  deleteExpense: (tripId: string, expenseId: string, actorName?: string) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/expenses/${expenseId}?actorName=${encodeURIComponent(actorName ?? '')}`,
      { method: 'DELETE' }
    ),

  toggleSettlement: (
    tripId: string,
    body: {
      fromMemberId: string;
      toMemberId: string;
      amountMinor: number;
      isPaid: boolean;
      actorName?: string;
    }
  ) =>
    apiRequest<{ snapshot: TripSnapshot }>(
      `/api/trips/${tripId}/settlements/toggle`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  fetchStopSuggestions: (city: string) =>
    apiRequest<{ suggestion: StopSuggestion }>(
      `/api/suggestions/stop?city=${encodeURIComponent(city)}`
    ),

  searchPlaces: (query: string) =>
    apiRequest<{ places: PlaceSuggestion[] }>(
      `/api/suggestions/places?q=${encodeURIComponent(query)}`
    ),
};

export function useTripRealtime(
  tripId: string | undefined,
  onUpdate: () => void
): 'live' | 'connecting' {
  const [status, setStatus] = useState<'live' | 'connecting'>('connecting');

  useEffect(() => {
    if (!tripId) return;
    setStatus('connecting');
    const es = new EventSource(`/api/trips/${encodeURIComponent(tripId)}/events`);

    es.addEventListener('connected', () => {
      setStatus('live');
    });

    es.addEventListener('trip_update', () => {
      onUpdate();
    });

    es.onerror = () => {
      setStatus('connecting');
    };

    return () => {
      es.close();
    };
  }, [tripId, onUpdate]);

  return status;
}

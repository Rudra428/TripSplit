import type React from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Navigation,
  Plus,
  Share2,
} from 'lucide-react';
import type { TripSummaryItem } from '../../api/client.js';
import { formatMoney } from '../../../shared/currency.js';
import { classifyJourneyStatus, formatShortDate } from '../../utils/format.js';
import { Badge, Button, Card, EmptyState } from '../ui/Primitives.js';
import { getJourneyTimingBadge } from './HomeDashboard.js';

interface JourneysListViewProps {
  mode: 'ongoing' | 'upcoming' | 'completed';
  trips: TripSummaryItem[];
  onOpenTrip: (code: string, initialTab?: 'route' | 'settlement') => void;
  onInviteJourney: (code: string) => void;
  onCreateJourney: () => void;
}

export function JourneysListView({
  mode,
  trips,
  onOpenTrip,
  onInviteJourney,
  onCreateJourney,
}: JourneysListViewProps) {
  const filtered = trips
    .filter((t) => classifyJourneyStatus(t) === mode)
    .sort((a, b) =>
      mode === 'upcoming'
        ? a.startDate.localeCompare(b.startDate)
        : b.startDate.localeCompare(a.startDate)
    );

  const isCompleted = mode === 'completed';
  const isOngoing = mode === 'ongoing';

  const heading = isCompleted
    ? 'Completed Journeys'
    : isOngoing
      ? 'Ongoing Journeys'
      : 'Upcoming Journeys';

  const subtitle = isCompleted
    ? 'Closed trips with finalized cost analytics and settlement plans.'
    : isOngoing
      ? 'Active trips currently underway — track live expenses and route updates.'
      : 'Planned future trips — prepare multi-stop itineraries and advance bookings.';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{heading}</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        {!isCompleted && (
          <Button size="sm" onClick={onCreateJourney}>
            <Plus className="w-4 h-4" />
            New Journey
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={
            isCompleted ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : isOngoing ? (
              <Navigation className="w-6 h-6" />
            ) : (
              <Calendar className="w-6 h-6" />
            )
          }
          title={
            isCompleted
              ? 'No completed journeys yet'
              : isOngoing
                ? 'No ongoing journeys right now'
                : 'No upcoming journeys scheduled'
          }
          description={
            isCompleted
              ? 'When a Trip Admin closes an active journey, it moves here with its final settlement summary.'
              : isOngoing
                ? 'Start a journey for today or join an active trip with a join code.'
                : 'Create a future journey to start planning stops and inviting your group.'
          }
          action={
            !isCompleted ? (
              <Button onClick={onCreateJourney}>
                <Plus className="w-4 h-4" />
                Create Journey
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((trip, index) => {
            const badge = getJourneyTimingBadge(trip);
            return (
              <div
                key={trip.id}
                className="animate-stagger"
                style={{ '--stagger-index': Math.min(index, 5) } as React.CSSProperties}
              >
                <Card className="p-4 sm:p-5 hover:border-indigo-300 hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className={badge.className}>{badge.label}</Badge>
                      <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                        {trip.joinCode}
                      </span>
                      <span className="text-xs text-slate-500">
                        {formatShortDate(trip.startDate)} –{' '}
                        {formatShortDate(trip.endDate)}
                      </span>
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      {trip.name}
                    </h3>

                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                      <span className="font-medium text-slate-800">
                        {trip.origin} → {trip.destination}
                      </span>
                      <span>{trip.memberCount} members</span>
                      <span>{trip.stopCount} stops</span>
                      <span className="font-semibold text-indigo-700">
                        Total:{' '}
                        {formatMoney(trip.totalCostMinor, trip.baseCurrency, {
                          compact: true,
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isCompleted && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onInviteJourney(trip.joinCode)}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Invite
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() =>
                        onOpenTrip(
                          trip.joinCode,
                          isCompleted ? 'settlement' : 'route'
                        )
                      }
                    >
                      {isCompleted ? 'View Settlement' : 'Open Journey'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

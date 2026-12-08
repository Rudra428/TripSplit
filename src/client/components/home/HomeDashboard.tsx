import type React from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarClock,
  Navigation,
  Plus,
  Share2,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { TripSummaryItem } from '../../api/client.js';
import { formatMoney } from '../../../shared/currency.js';
import { classifyJourneyStatus, formatShortDate } from '../../utils/format.js';
import { Badge, Button, Card, EmptyState } from '../ui/Primitives.js';

interface HomeDashboardProps {
  trips: TripSummaryItem[];
  demoCode: string;
  loading: boolean;
  onCreateJourney: () => void;
  onJoinJourney: () => void;
  onInviteJourney: (code?: string) => void;
  onOpenTrip: (code: string) => void;
  onViewAllOngoing: () => void;
  onViewAllUpcoming: () => void;
}

export function getJourneyTimingBadge(trip: TripSummaryItem) {
  const kind = classifyJourneyStatus(trip);
  if (kind === 'completed') {
    return {
      label: 'Completed',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }
  if (kind === 'upcoming') {
    return {
      label: 'Upcoming',
      className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    };
  }
  return {
    label: 'Ongoing',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

function JourneySummaryCard({
  trip,
  index,
  onInvite,
  onOpen,
}: {
  trip: TripSummaryItem;
  index: number;
  onInvite: (code: string) => void;
  onOpen: (code: string) => void;
}) {
  const badge = getJourneyTimingBadge(trip);
  return (
    <div
      className="animate-stagger"
      style={{ '--stagger-index': Math.min(index, 5) } as React.CSSProperties}
    >
      <Card className="p-4 h-full hover:border-indigo-300 hover:-translate-y-0.5 hover:shadow-md transition-all flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge className={badge.className}>{badge.label}</Badge>
            <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
              {trip.joinCode}
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900">{trip.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="font-medium text-slate-700">
                {trip.origin} → {trip.destination}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
              </span>
            </p>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="text-xs text-slate-600">
            <strong className="text-slate-900">
              {formatMoney(trip.totalCostMinor, trip.baseCurrency, {
                compact: true,
              })}
            </strong>{' '}
            · {trip.memberCount} members · {trip.stopCount} stops
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onInvite(trip.joinCode)}
              title="Invite friends"
            >
              <Share2 className="w-3.5 h-3.5" />
            </Button>
            <Button size="sm" onClick={() => onOpen(trip.joinCode)}>
              Open
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function HomeDashboard({
  trips,
  demoCode,
  loading,
  onCreateJourney,
  onJoinJourney,
  onInviteJourney,
  onOpenTrip,
  onViewAllOngoing,
  onViewAllUpcoming,
}: HomeDashboardProps) {
  const ongoingJourneys = trips.filter(
    (t) => classifyJourneyStatus(t) === 'ongoing'
  );
  const upcomingJourneys = trips
    .filter((t) => classifyJourneyStatus(t) === 'upcoming')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  return (
    <div className="space-y-7">
      {/* Simple Welcome Header */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Plan, split &amp; settle together
        </h1>
        <p className="text-sm text-slate-600">
          Start a multi-stop journey, invite friends mid-trip, or open an ongoing
          or upcoming trip below.
        </p>
      </div>

      {/* Quick Actions: Create, Join, Invite, Demo */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={onCreateJourney}
          className="text-left p-4 rounded-2xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-md shadow-indigo-600/20 hover:from-indigo-700 hover:to-indigo-800 transition-all cursor-pointer active:scale-[0.99]"
        >
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center mb-3">
            <Plus className="w-5 h-5" />
          </div>
          <div className="font-bold text-sm sm:text-base">Create Journey</div>
          <div className="text-[11px] text-indigo-100 mt-0.5">
            New multi-stop route
          </div>
        </button>

        <button
          type="button"
          onClick={onJoinJourney}
          className="text-left p-4 rounded-2xl bg-white border border-slate-200 hover:border-teal-300 hover:bg-teal-50/30 transition-all cursor-pointer active:scale-[0.99]"
        >
          <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center mb-3">
            <UserPlus className="w-5 h-5" />
          </div>
          <div className="font-bold text-sm sm:text-base text-slate-900">
            Join Journey
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Enter code or link
          </div>
        </button>

        <button
          type="button"
          onClick={() => onInviteJourney()}
          className="text-left p-4 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition-all cursor-pointer active:scale-[0.99]"
        >
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
            <Share2 className="w-5 h-5" />
          </div>
          <div className="font-bold text-sm sm:text-base text-slate-900">
            Invite Friends
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Share join code/link
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenTrip(demoCode)}
          className="text-left p-4 rounded-2xl bg-white border border-slate-200 hover:border-amber-300 hover:bg-amber-50/30 transition-all cursor-pointer active:scale-[0.99]"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="font-bold text-sm sm:text-base text-slate-900">
            Explore Demo
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
            {demoCode}
          </div>
        </button>
      </section>

      {/* Section 1: Ongoing Journeys */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Ongoing Journeys ({ongoingJourneys.length})
              </h2>
              <p className="text-xs text-slate-500">
                Trips currently active — log expenses and update routes live.
              </p>
            </div>
          </div>
          {ongoingJourneys.length > 0 && (
            <button
              type="button"
              onClick={onViewAllOngoing}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 whitespace-nowrap cursor-pointer"
            >
              View all →
            </button>
          )}
        </div>

        {loading ? (
          <Card className="p-6 text-center text-sm text-slate-500">
            Loading ongoing journeys...
          </Card>
        ) : ongoingJourneys.length === 0 ? (
          <EmptyState
            icon={<Navigation className="w-6 h-6" />}
            title="No ongoing journeys right now"
            description="Create a journey starting today or join an active trip with a code."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={onCreateJourney}>
                  <Plus className="w-4 h-4" />
                  Create Journey
                </Button>
                <Button size="sm" variant="outline" onClick={onJoinJourney}>
                  Join with Code
                </Button>
              </div>
            }
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-3.5">
            {ongoingJourneys.map((trip, index) => (
              <JourneySummaryCard
                key={trip.id}
                trip={trip}
                index={index}
                onInvite={(code) => onInviteJourney(code)}
                onOpen={onOpenTrip}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Upcoming Journeys */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Upcoming Journeys ({upcomingJourneys.length})
              </h2>
              <p className="text-xs text-slate-500">
                Future trips — plan stops and enter advance bookings early.
              </p>
            </div>
          </div>
          {upcomingJourneys.length > 0 && (
            <button
              type="button"
              onClick={onViewAllUpcoming}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap cursor-pointer"
            >
              View all →
            </button>
          )}
        </div>

        {loading ? (
          <Card className="p-6 text-center text-sm text-slate-500">
            Loading upcoming journeys...
          </Card>
        ) : upcomingJourneys.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="w-6 h-6" />}
            title="No upcoming journeys scheduled"
            description="Plan a future trip with multi-stop routes and upfront group bookings."
            action={
              <Button size="sm" onClick={onCreateJourney}>
                <Plus className="w-4 h-4" />
                Plan Upcoming Journey
              </Button>
            }
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-3.5">
            {upcomingJourneys.map((trip, index) => (
              <JourneySummaryCard
                key={trip.id}
                trip={trip}
                index={index}
                onInvite={(code) => onInviteJourney(code)}
                onOpen={onOpenTrip}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

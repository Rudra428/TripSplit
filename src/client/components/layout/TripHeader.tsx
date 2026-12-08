import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Check,
  Compass,
  Lock,
  Map as MapIcon,
  Receipt,
  Share2,
  Unlock,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import type { TripMember, TripSnapshot } from '../../../shared/types.js';
import { formatShortDate, getShareUrl } from '../../utils/format.js';
import { Avatar, Badge, Button } from '../ui/Primitives.js';

export type WorkspaceTab =
  | 'route'
  | 'expenses'
  | 'members'
  | 'settlement'
  | 'activity';

interface TripHeaderProps {
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  activeTab: WorkspaceTab;
  realtimeStatus: 'live' | 'connecting';
  onTabChange: (tab: WorkspaceTab) => void;
  onSelectMember: (memberId: string) => void;
  onBackHome: () => void;
  onToggleTripStatus: () => void;
}

export function TripHeader({
  snapshot,
  activeMember,
  activeTab,
  realtimeStatus,
  onTabChange,
  onSelectMember,
  onBackHome,
  onToggleTripStatus,
}: TripHeaderProps) {
  const [copied, setCopied] = useState(false);
  const { trip, members } = snapshot;

  function copyShareLink() {
    const url = getShareUrl(trip.joinCode);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof MapIcon;
    badge?: number;
  }> = [
    { id: 'route', label: 'Route', icon: MapIcon, badge: snapshot.stops.length },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: Receipt,
      badge: snapshot.expenses.length,
    },
    { id: 'members', label: 'Members', icon: Users, badge: members.length },
    { id: 'settlement', label: 'Settle', icon: BarChart3 },
    { id: 'activity', label: 'Activity', icon: Activity },
  ];

  const isAdmin = activeMember?.role === 'admin';

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 no-print">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 space-y-2 sm:space-y-3">
          {/* Compact Mobile + Desktop Top Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            {/* Row 1: Back + Title + Status */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="p-1.5 sm:p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                  title="Back to Home"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white items-center justify-center shrink-0 hidden sm:flex">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h1 className="text-sm sm:text-lg font-extrabold text-slate-900 truncate">
                      {trip.name}
                    </h1>
                    <Badge
                      className={`shrink-0 ${
                        trip.status === 'closed'
                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {trip.status === 'closed' ? 'Closed' : 'Active'}
                    </Badge>
                    <span
                      className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                        realtimeStatus === 'live'
                          ? 'bg-teal-50 text-teal-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      <Wifi className="w-3 h-3" />
                      {realtimeStatus === 'live' ? 'Live Sync' : 'Syncing'}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-500 truncate">
                    {trip.origin} → {trip.destination} ·{' '}
                    {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}{' '}
                    · <span className="font-mono font-semibold text-slate-700">{trip.joinCode}</span>
                  </p>
                </div>
              </div>

              {/* Mobile Live Sync Dot */}
              <span
                className={`sm:hidden w-2.5 h-2.5 rounded-full shrink-0 ${
                  realtimeStatus === 'live' ? 'bg-teal-500' : 'bg-amber-500'
                }`}
                title={realtimeStatus === 'live' ? 'Live Sync' : 'Syncing'}
              />
            </div>

            {/* Row 2 (on mobile) / Right side (on desktop): Member Switcher + Invite + Settle */}
            <div className="flex items-center justify-between sm:justify-end gap-1.5">
              <div className="flex items-center gap-1.5 bg-slate-100/80 border border-slate-200 rounded-xl px-2 py-1 min-w-0">
                {activeMember ? (
                  <Avatar
                    name={activeMember.name}
                    color={activeMember.avatarColor}
                    size="sm"
                  />
                ) : (
                  <UserCheck className="w-4 h-4 text-slate-500" />
                )}
                <select
                  aria-label="Acting member"
                  value={activeMember?.id ?? ''}
                  onChange={(e) => onSelectMember(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1 max-w-[140px] sm:max-w-none truncate"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role === 'admin' ? 'Admin' : 'Member'}
                      {!m.isActive ? ', Left' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button variant="outline" size="sm" onClick={copyShareLink}>
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Invite</span>
                    </>
                  )}
                </Button>

                {isAdmin && (
                  <Button
                    size="sm"
                    variant={trip.status === 'closed' ? 'outline' : 'secondary'}
                    onClick={onToggleTripStatus}
                  >
                    {trip.status === 'closed' ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Reopen</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Settle</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden sm:flex items-center gap-1 border-t border-slate-100 pt-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200/80 text-slate-700'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Workspace sections"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] flex justify-around py-1.5 px-1 no-print"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium transition-all duration-200 active:scale-95 cursor-pointer ${
                active ? 'text-indigo-600 font-semibold bg-indigo-50/70' : 'text-slate-500'
              }`}
            >
              <Icon
                className={`w-5 h-5 transition-transform duration-200 ${
                  active ? 'scale-110' : 'scale-100'
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

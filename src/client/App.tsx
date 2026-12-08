import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  api,
  useTripRealtime,
  type TripSummaryItem,
} from './api/client.js';
import type { TripSnapshot } from '../shared/types.js';
import { classifyJourneyStatus } from './utils/format.js';
import {
  SideMenuShell,
  type PortalSection,
} from './components/layout/SideMenuShell.js';
import { HomeDashboard } from './components/home/HomeDashboard.js';
import { JourneysListView } from './components/home/JourneysListView.js';
import { AboutView } from './components/home/AboutView.js';
import {
  CreateJourneyModal,
  InviteJourneyModal,
  JoinJourneyModal,
} from './components/home/JourneyModals.js';
import {
  TripHeader,
  type WorkspaceTab,
} from './components/layout/TripHeader.js';
import { RoutePlannerTab } from './components/route/RoutePlannerTab.js';
import { ExpensesTab } from './components/expenses/ExpensesTab.js';
import { MembersTab } from './components/members/MembersTab.js';
import { SettlementTab } from './components/settlement/SettlementTab.js';
import { ActivityTab } from './components/activity/ActivityTab.js';

export function App() {
  const [trips, setTrips] = useState<TripSummaryItem[]>([]);
  const [demoCode, setDemoCode] = useState('RAJ-2026');
  const [listLoading, setListLoading] = useState(true);
  const [portalSection, setPortalSection] = useState<PortalSection>('home');

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | undefined>(undefined);
  const [resettingDemo, setResettingDemo] = useState(false);

  const [snapshot, setSnapshot] = useState<TripSnapshot | null>(null);
  const [tripLoading, setTripLoading] = useState(false);
  const [activeMemberId, setActiveMemberId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('route');
  const [toastError, setToastError] = useState<string | null>(null);

  const loadTripsList = useCallback(async () => {
    setListLoading(true);
    try {
      const data = await api.listTrips();
      setTrips(data.trips);
      setDemoCode(data.demoCode);
    } catch (err) {
      setToastError(
        err instanceof Error ? err.message : 'Failed to load journeys.'
      );
    } finally {
      setListLoading(false);
    }
  }, []);

  const openTrip = useCallback(
    async (
      code: string,
      preferredMemberId?: string,
      initialTab: WorkspaceTab = 'route'
    ) => {
      setTripLoading(true);
      setToastError(null);
      try {
        const { snapshot: next } = await api.getTrip(code);
        setSnapshot(next);
        setActiveTab(initialTab);

        const url = new URL(window.location.href);
        url.searchParams.set('trip', next.trip.joinCode);
        window.history.replaceState({}, '', url.toString());

        const stored = localStorage.getItem(`tripsplit_member_${next.trip.id}`);
        const candidate =
          preferredMemberId ||
          (stored && next.members.some((m) => m.id === stored) ? stored : '') ||
          next.members[0]?.id ||
          '';
        setActiveMemberId(candidate);
        if (candidate) {
          localStorage.setItem(`tripsplit_member_${next.trip.id}`, candidate);
        }
      } catch (err) {
        setToastError(
          err instanceof Error ? err.message : 'Could not open journey.'
        );
      } finally {
        setTripLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadTripsList();
    const params = new URLSearchParams(window.location.search);
    const tripCode = params.get('trip');
    if (tripCode) {
      openTrip(tripCode);
    }
  }, [loadTripsList, openTrip]);

  const refreshActiveTrip = useCallback(async () => {
    if (!snapshot) return;
    try {
      const { snapshot: latest } = await api.getTrip(snapshot.trip.id);
      setSnapshot(latest);
    } catch {
      // ignore transient background refresh failures
    }
  }, [snapshot]);

  const realtimeStatus = useTripRealtime(snapshot?.trip.id, refreshActiveTrip);

  function handleSelectMember(memberId: string) {
    setActiveMemberId(memberId);
    if (snapshot) {
      localStorage.setItem(`tripsplit_member_${snapshot.trip.id}`, memberId);
    }
  }

  function handleSnapshotUpdate(next: TripSnapshot, newMemberId?: string) {
    setSnapshot(next);
    if (newMemberId) {
      setActiveMemberId(newMemberId);
      localStorage.setItem(`tripsplit_member_${next.trip.id}`, newMemberId);
    }
  }

  async function handleToggleTripStatus() {
    if (!snapshot) return;
    const nextStatus =
      snapshot.trip.status === 'closed' ? 'active' : 'closed';
    try {
      const res = await api.setTripStatus(
        snapshot.trip.id,
        nextStatus,
        activeMemberId
      );
      setSnapshot(res.snapshot);
      if (nextStatus === 'closed') {
        setActiveTab('settlement');
      }
    } catch (err) {
      setToastError(
        err instanceof Error ? err.message : 'Failed to change journey status.'
      );
    }
  }

  function handleBackHome() {
    setSnapshot(null);
    setActiveTab('route');
    const url = new URL(window.location.href);
    url.searchParams.delete('trip');
    window.history.replaceState({}, '', url.toString());
    loadTripsList();
  }

  async function handleResetDemo() {
    setResettingDemo(true);
    try {
      await api.resetDemoTrip();
      await loadTripsList();
      openTrip(demoCode);
    } catch (err) {
      setToastError(
        err instanceof Error ? err.message : 'Failed to reset demo data.'
      );
    } finally {
      setResettingDemo(false);
    }
  }

  const activeMember =
    snapshot?.members.find((m) => m.id === activeMemberId) ??
    snapshot?.members[0] ??
    null;

  const ongoingCount = trips.filter(
    (t) => classifyJourneyStatus(t) === 'ongoing'
  ).length;
  const upcomingCount = trips.filter(
    (t) => classifyJourneyStatus(t) === 'upcoming'
  ).length;
  const completedCount = trips.filter(
    (t) => classifyJourneyStatus(t) === 'completed'
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Global Toast Error */}
      {toastError && (
        <div className="fixed top-4 right-4 z-50 max-w-sm bg-rose-600 text-white px-4 py-3 rounded-2xl shadow-xl flex items-start gap-2.5 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1 font-medium">{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="text-rose-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {tripLoading && !snapshot ? (
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center space-y-2">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-600">
              Loading journey workspace...
            </p>
          </div>
        </div>
      ) : !snapshot ? (
        <>
          <SideMenuShell
            activeSection={portalSection}
            ongoingCount={ongoingCount}
            upcomingCount={upcomingCount}
            completedCount={completedCount}
            demoCode={demoCode}
            onSelectSection={setPortalSection}
            onCreateJourney={() => setCreateOpen(true)}
            onOpenDemo={() => openTrip(demoCode)}
          >
            {portalSection === 'home' && (
              <div key="home" className="animate-page-enter">
                <HomeDashboard
                  trips={trips}
                  demoCode={demoCode}
                  loading={listLoading}
                  onCreateJourney={() => setCreateOpen(true)}
                  onJoinJourney={() => setJoinOpen(true)}
                  onInviteJourney={(code) => {
                    setInviteCode(code);
                    setInviteOpen(true);
                  }}
                  onOpenTrip={(code) => openTrip(code)}
                  onViewAllOngoing={() => setPortalSection('ongoing')}
                  onViewAllUpcoming={() => setPortalSection('upcoming')}
                />
              </div>
            )}

            {portalSection === 'ongoing' && (
              <div key="ongoing" className="animate-page-enter">
                <JourneysListView
                  mode="ongoing"
                  trips={trips}
                  onOpenTrip={(code, tab) => openTrip(code, undefined, tab)}
                  onInviteJourney={(code) => {
                    setInviteCode(code);
                    setInviteOpen(true);
                  }}
                  onCreateJourney={() => setCreateOpen(true)}
                />
              </div>
            )}

            {portalSection === 'upcoming' && (
              <div key="upcoming" className="animate-page-enter">
                <JourneysListView
                  mode="upcoming"
                  trips={trips}
                  onOpenTrip={(code, tab) => openTrip(code, undefined, tab)}
                  onInviteJourney={(code) => {
                    setInviteCode(code);
                    setInviteOpen(true);
                  }}
                  onCreateJourney={() => setCreateOpen(true)}
                />
              </div>
            )}

            {portalSection === 'completed' && (
              <div key="completed" className="animate-page-enter">
                <JourneysListView
                  mode="completed"
                  trips={trips}
                  onOpenTrip={(code, tab) => openTrip(code, undefined, tab)}
                  onInviteJourney={(code) => {
                    setInviteCode(code);
                    setInviteOpen(true);
                  }}
                  onCreateJourney={() => setCreateOpen(true)}
                />
              </div>
            )}

            {portalSection === 'about' && (
              <div key="about" className="animate-page-enter">
                <AboutView
                  demoCode={demoCode}
                  onOpenDemo={() => openTrip(demoCode)}
                  onResetDemo={handleResetDemo}
                  resetting={resettingDemo}
                />
              </div>
            )}
          </SideMenuShell>

          <CreateJourneyModal
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onTripCreated={(created, memberId) => {
              setSnapshot(created);
              setActiveMemberId(memberId);
              localStorage.setItem(
                `tripsplit_member_${created.trip.id}`,
                memberId
              );
              const url = new URL(window.location.href);
              url.searchParams.set('trip', created.trip.joinCode);
              window.history.replaceState({}, '', url.toString());
            }}
          />

          <JoinJourneyModal
            open={joinOpen}
            onClose={() => setJoinOpen(false)}
            onOpenTrip={(code) => openTrip(code)}
            onTripJoined={(joined, memberId) => {
              setSnapshot(joined);
              setActiveMemberId(memberId);
              localStorage.setItem(
                `tripsplit_member_${joined.trip.id}`,
                memberId
              );
              const url = new URL(window.location.href);
              url.searchParams.set('trip', joined.trip.joinCode);
              window.history.replaceState({}, '', url.toString());
            }}
          />

          <InviteJourneyModal
            open={inviteOpen}
            onClose={() => setInviteOpen(false)}
            trips={trips}
            initialCode={inviteCode}
          />
        </>
      ) : (
        <div className="pb-28 sm:pb-12">
          <TripHeader
            snapshot={snapshot}
            activeMember={activeMember}
            activeTab={activeTab}
            realtimeStatus={realtimeStatus}
            onTabChange={setActiveTab}
            onSelectMember={handleSelectMember}
            onBackHome={handleBackHome}
            onToggleTripStatus={handleToggleTripStatus}
          />

          <main key={`${snapshot.trip.id}-${activeTab}`} className="max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-6 animate-tab-enter">
            {activeTab === 'route' && (
              <RoutePlannerTab
                snapshot={snapshot}
                activeMember={activeMember}
                onSnapshotUpdate={handleSnapshotUpdate}
                onError={setToastError}
              />
            )}
            {activeTab === 'expenses' && (
              <ExpensesTab
                snapshot={snapshot}
                activeMember={activeMember}
                onSnapshotUpdate={handleSnapshotUpdate}
                onError={setToastError}
              />
            )}
            {activeTab === 'members' && (
              <MembersTab
                snapshot={snapshot}
                activeMember={activeMember}
                onSnapshotUpdate={handleSnapshotUpdate}
                onError={setToastError}
              />
            )}
            {activeTab === 'settlement' && (
              <SettlementTab
                snapshot={snapshot}
                activeMember={activeMember}
                onSnapshotUpdate={handleSnapshotUpdate}
                onCloseTrip={handleToggleTripStatus}
                onError={setToastError}
              />
            )}
            {activeTab === 'activity' && <ActivityTab snapshot={snapshot} />}
          </main>
        </div>
      )}
    </div>
  );
}

export default App;

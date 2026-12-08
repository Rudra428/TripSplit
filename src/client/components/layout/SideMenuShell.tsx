import { useState, type ReactNode } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Compass,
  Home,
  Info,
  Menu,
  Navigation,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '../ui/Primitives.js';

export type PortalSection =
  | 'home'
  | 'ongoing'
  | 'upcoming'
  | 'completed'
  | 'about';

interface SideMenuShellProps {
  activeSection: PortalSection;
  ongoingCount: number;
  upcomingCount: number;
  completedCount: number;
  demoCode: string;
  onSelectSection: (section: PortalSection) => void;
  onCreateJourney: () => void;
  onOpenDemo: () => void;
  children: ReactNode;
}

export function SideMenuShell({
  activeSection,
  ongoingCount,
  upcomingCount,
  completedCount,
  demoCode,
  onSelectSection,
  onCreateJourney,
  onOpenDemo,
  children,
}: SideMenuShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);

  function openDrawer() {
    setDrawerClosing(false);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    if (!drawerOpen || drawerClosing) return;
    setDrawerClosing(true);
    setTimeout(() => {
      setDrawerOpen(false);
      setDrawerClosing(false);
    }, 185);
  }

  const navItems: Array<{
    id: PortalSection;
    label: string;
    icon: typeof Home;
    count?: number;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    {
      id: 'ongoing',
      label: 'Ongoing Journeys',
      icon: Navigation,
      count: ongoingCount,
    },
    {
      id: 'upcoming',
      label: 'Upcoming Journeys',
      icon: CalendarClock,
      count: upcomingCount,
    },
    {
      id: 'completed',
      label: 'Completed Journeys',
      icon: CheckCircle2,
      count: completedCount,
    },
    { id: 'about', label: 'About', icon: Info },
  ];

  const activeTitle =
    navItems.find((n) => n.id === activeSection)?.label ?? 'TripSplit';

  function handleNavClick(id: PortalSection) {
    onSelectSection(id);
    closeDrawer();
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-slate-100 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-teal-500 flex items-center justify-center text-white shadow-sm">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display font-extrabold text-base tracking-tight text-slate-900">
              TripSplit
            </div>
            <div className="text-[11px] text-slate-500">Group Trip Planner</div>
          </div>
        </div>
        <button
          type="button"
          onClick={closeDrawer}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Nav Links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-indigo-50 text-indigo-700 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4.5 h-4.5 shrink-0 ${
                    active ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Demo Card */}
      <div className="p-3 border-t border-slate-100 space-y-2 shrink-0">
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 to-teal-50 border border-indigo-100">
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
            <Sparkles className="w-3.5 h-3.5" />
            Live Demo ({demoCode})
          </div>
          <p className="text-[11px] text-slate-600 mt-1">
            Explore Rajasthan 5-stop route, late joiner Neha &amp; settlement.
          </p>
          <Button
            size="sm"
            className="w-full mt-2.5"
            onClick={() => {
              closeDrawer();
              onOpenDemo();
            }}
          >
            Open Demo Journey
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 bg-white border-r border-slate-200/80 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className={`fixed inset-0 bg-slate-950/50 backdrop-blur-xs ${
              drawerClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'
            }`}
            onClick={closeDrawer}
          />
          <aside
            className={`relative w-72 max-w-[82vw] bg-white h-full shadow-2xl z-10 ${
              drawerClosing ? 'animate-drawer-out' : 'animate-drawer-in'
            }`}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-3 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={openDrawer}
              className="p-2 rounded-xl text-slate-700 hover:bg-slate-100 active:scale-95 transition-transform cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-teal-500 flex items-center justify-center text-white shrink-0">
                <Compass className="w-4 h-4" />
              </div>
              <span className="font-display font-extrabold text-sm text-slate-900 truncate">
                {activeTitle}
              </span>
            </div>
          </div>

          <Button size="sm" onClick={onCreateJourney} className="shrink-0">
            <Plus className="w-4 h-4" />
            New
          </Button>
        </header>

        <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

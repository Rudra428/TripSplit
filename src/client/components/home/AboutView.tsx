import {
  MapPin,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { Button, Card } from '../ui/Primitives.js';

interface AboutViewProps {
  demoCode: string;
  onOpenDemo: () => void;
  onResetDemo: () => void;
  resetting: boolean;
}

export function AboutView({
  demoCode,
  onOpenDemo,
  onResetDemo,
  resetting,
}: AboutViewProps) {
  const pillars = [
    {
      icon: MapPin,
      title: '1. Multi-Stop Route Planning',
      desc: 'Plan origin, destination, and unlimited intermediate stops. Insert a stop between any two cities, reorder legs, and set travel modes per leg with automatic map pins, distances, and travel times.',
    },
    {
      icon: Users,
      title: '2. Mid-Trip Collaboration & Roles',
      desc: 'Invite friends with a shareable link or code. Join timestamps and exit dates are recorded automatically, with Trip Admin and Member roles synced live across devices.',
    },
    {
      icon: Wallet,
      title: '3. Late-Joiner & Rounding Rules',
      desc: 'Late joiners and early leavers are automatically excluded from expenses outside their active dates unless a Trip Admin explicitly overrides. Equal splits round in integer minor units so totals always match 100%.',
    },
    {
      icon: ShieldCheck,
      title: '4. Smart End-of-Trip Settlement',
      desc: 'Close a journey to unlock category charts, daily trends, paid-vs-consumed comparisons, and a minimized settlement plan that cancels out circular debts.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-extrabold text-slate-900">
          About TripSplit
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          TripSplit is a collaborative group trip planner built to turn messy
          chat plans and notes-app expense lists into one shared route and a fair,
          minimal settlement.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {pillars.map((p) => (
          <Card key={p.title} className="p-5 space-y-2">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <p.icon className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-slate-900">{p.title}</h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {p.desc}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-5 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-indigo-50 to-teal-50 border-indigo-200">
        <div>
          <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            Interactive Demo ({demoCode})
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            Test the full Rajasthan multi-stop scenario or reset sample trips to
            their initial state anytime.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onOpenDemo}>
            Open Demo Journey
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onResetDemo}
            disabled={resetting}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? 'Resetting...' : 'Reset Demo Data'}
          </Button>
        </div>
      </Card>
    </div>
  );
}

import { Activity } from 'lucide-react';
import type { TripSnapshot } from '../../../shared/types.js';
import { formatDateTime } from '../../utils/format.js';
import { Card, EmptyState } from '../ui/Primitives.js';

export function ActivityTab({ snapshot }: { snapshot: TripSnapshot }) {
  const { activities } = snapshot;

  if (activities.length === 0) {
    return (
      <EmptyState
        icon={<Activity className="w-6 h-6" />}
        title="No activity yet"
        description="Route edits, member joins, and expenses will appear here in real time."
      />
    );
  }

  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Live Collaboration Log
        </h2>
        <p className="text-xs text-slate-500">
          Every change made by any trip member is synced automatically.
        </p>
      </div>

      <div className="divide-y divide-slate-100">
        {activities.map((a) => (
          <div
            key={a.id}
            className="py-3 flex items-start justify-between gap-4 text-sm"
          >
            <div>
              <span className="font-semibold text-slate-900">
                {a.summary}
              </span>
              <div className="text-xs text-slate-500 mt-0.5">
                By {a.actorName} ·{' '}
                <span className="font-mono text-[11px]">{a.actionType}</span>
              </div>
            </div>
            <span className="text-xs text-slate-400 shrink-0">
              {formatDateTime(a.createdAt)}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

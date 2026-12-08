import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  RotateCcw,
  Share2,
  UserPlus,
} from 'lucide-react';
import { api } from '../../api/client.js';
import type { TripMember, TripRole, TripSnapshot } from '../../../shared/types.js';
import { formatDateTime, getShareUrl } from '../../utils/format.js';
import { Avatar, Badge, Button, Card, Modal } from '../ui/Primitives.js';

interface MembersTabProps {
  snapshot: TripSnapshot;
  activeMember: TripMember | null;
  onSnapshotUpdate: (snapshot: TripSnapshot, newMemberId?: string) => void;
  onError: (msg: string) => void;
}

export function MembersTab({
  snapshot,
  activeMember,
  onSnapshotUpdate,
  onError,
}: MembersTabProps) {
  const { trip, members } = snapshot;
  const isAdmin = activeMember?.role === 'admin';
  const shareUrl = getShareUrl(trip.joinCode);

  const [copied, setCopied] = useState(false);
  const [joinName, setJoinName] = useState('');
  const [joinDate, setJoinDate] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [joinUpi, setJoinUpi] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [leaveModalMember, setLeaveModalMember] = useState<TripMember | null>(
    null
  );
  const [leaveDate, setLeaveDate] = useState(
    new Date().toISOString().slice(0, 16)
  );

  function copyLink() {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    if (!joinName.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.joinTrip(trip.joinCode, {
        name: joinName.trim(),
        joinedAt: joinDate ? new Date(joinDate).toISOString() : undefined,
        upiId: joinUpi.trim() || undefined,
      });
      setJoinName('');
      setJoinUpi('');
      onSnapshotUpdate(res.snapshot, res.member.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add member.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmLeave(e: FormEvent) {
    e.preventDefault();
    if (!leaveModalMember) return;
    try {
      const res = await api.updateMember(trip.id, leaveModalMember.id, {
        actorMemberId: activeMember?.id,
        isActive: false,
        leftAt: leaveDate ? new Date(leaveDate).toISOString() : new Date().toISOString(),
      });
      setLeaveModalMember(null);
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to mark member left.');
    }
  }

  async function handleReactivate(member: TripMember) {
    try {
      const res = await api.updateMember(trip.id, member.id, {
        actorMemberId: activeMember?.id,
        isActive: true,
        leftAt: null,
      });
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to reactivate.');
    }
  }

  async function handleToggleRole(member: TripMember) {
    const nextRole: TripRole = member.role === 'admin' ? 'member' : 'admin';
    try {
      const res = await api.updateMember(trip.id, member.id, {
        actorMemberId: activeMember?.id,
        role: nextRole,
      });
      onSnapshotUpdate(res.snapshot);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left: Invite & Join Mid-Trip */}
      <div className="lg:col-span-5 space-y-4">
        <Card className="p-5 space-y-4 bg-gradient-to-br from-indigo-50/60 to-white">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Invite Friends to Collaborate
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Share this link or join code. Anyone joining mid-trip has their join
            date/time recorded automatically so earlier expenses aren’t billed to
            them.
          </p>

          <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Join Code</div>
              <div className="font-mono text-base font-extrabold text-indigo-700">
                {trip.joinCode}
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={copyLink}>
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </>
              )}
            </Button>
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-teal-600" />
            <h3 className="text-base font-bold text-slate-900">
              Join / Add Trip Member
            </h3>
          </div>
          <form onSubmit={handleAddMember} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Member Name *
              </label>
              <input
                required
                type="text"
                placeholder="e.g. Kabir"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Join Date &amp; Time (defaults to now)
              </label>
              <input
                type="datetime-local"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                UPI ID (optional, for quick settlement)
              </label>
              <input
                type="text"
                placeholder="e.g. kabir@upi"
                value={joinUpi}
                onChange={(e) => setJoinUpi(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Joining...' : 'Join Trip'}
            </Button>
          </form>
        </Card>
      </div>

      {/* Right: Member Roster */}
      <div className="lg:col-span-7 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            Trip Members ({members.length})
          </h2>
          <span className="text-xs text-slate-500">
            Active: {members.filter((m) => m.isActive).length}
          </span>
        </div>

        <div className="space-y-3">
          {members.map((m) => (
            <Card key={m.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.name} color={m.avatarColor} size="lg" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm sm:text-base font-bold text-slate-900">
                        {m.name}
                      </span>
                      {m.role === 'admin' ? (
                        <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200">
                          <Crown className="w-3 h-3" />
                          Trip Admin
                        </Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-600 border-slate-200">
                          Member
                        </Badge>
                      )}
                      <Badge
                        className={
                          m.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }
                      >
                        {m.isActive ? 'Active' : 'Left Trip'}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      Joined {formatDateTime(m.joinedAt)}
                      {m.leftAt ? ` · Left ${formatDateTime(m.leftAt)}` : ''}
                      {m.upiId ? ` · UPI: ${m.upiId}` : ''}
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggleRole(m)}
                    >
                      {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                    </Button>
                    {m.isActive ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setLeaveModalMember(m);
                          setLeaveDate(new Date().toISOString().slice(0, 16));
                        }}
                      >
                        <LogOut className="w-3.5 h-3.5 text-rose-600" />
                        Mark Left
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReactivate(m)}
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                        Rejoin
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Mark Member Left Modal */}
      <Modal
        open={Boolean(leaveModalMember)}
        onClose={() => setLeaveModalMember(null)}
        title={`Mark ${leaveModalMember?.name ?? ''} as Left`}
        subtitle="They will not be charged for expenses dated after their exit time."
      >
        <form onSubmit={handleConfirmLeave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Exit Date &amp; Time *
            </label>
            <input
              required
              type="datetime-local"
              value={leaveDate}
              onChange={(e) => setLeaveDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLeaveModalMember(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Confirm Exit
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { api, type TripSummaryItem } from '../../api/client.js';
import type {
  CurrencyCode,
  TravelMode,
  TripSnapshot,
} from '../../../shared/types.js';
import { VALID_CURRENCIES } from '../../../shared/validation.js';
import { TRAVEL_MODES, getShareUrl } from '../../utils/format.js';
import { Button, Modal } from '../ui/Primitives.js';
import { PlaceAutocompleteInput } from '../ui/PlaceAutocompleteInput.js';

function extractJoinCode(raw: string): string {
  const trimmed = raw.trim();
  try {
    if (trimmed.includes('http://') || trimmed.includes('https://') || trimmed.includes('trip=')) {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://x/?${trimmed}`);
      const code = url.searchParams.get('trip');
      if (code) return code.trim().toUpperCase();
    }
  } catch {
    // Fallback to raw text
  }
  return trimmed.toUpperCase();
}

export function CreateJourneyModal({
  open,
  onClose,
  onTripCreated,
}: {
  open: boolean;
  onClose: () => void;
  onTripCreated: (snapshot: TripSnapshot, memberId: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    origin: '',
    destination: '',
    originLat: null as number | null,
    originLng: null as number | null,
    destinationLat: null as number | null,
    destinationLng: null as number | null,
    startDate: '2026-12-10',
    endDate: '2026-12-14',
    baseCurrency: 'INR' as CurrencyCode,
    creatorName: '',
    initialTravelMode: 'train' as TravelMode,
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { snapshot, creatorMemberId } = await api.createTrip(form);
      onClose();
      onTripCreated(snapshot, creatorMemberId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create journey.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a New Journey"
      subtitle="Pick origin, destination, dates, and currency — add stops & invite friends next."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Journey Name *
          </label>
          <input
            required
            type="text"
            placeholder="e.g. Himachal Backpacking"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Origin *
            </label>
            <PlaceAutocompleteInput
              required
              placeholder="Search origin city..."
              value={form.origin}
              coords={{ lat: form.originLat, lng: form.originLng }}
              onChangeText={(text) =>
                setForm((prev) => ({
                  ...prev,
                  origin: text,
                  originLat: null,
                  originLng: null,
                }))
              }
              onSelectPlace={(place) =>
                setForm((prev) => ({
                  ...prev,
                  origin: place.name,
                  originLat: place.lat,
                  originLng: place.lng,
                }))
              }
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Destination *
            </label>
            <PlaceAutocompleteInput
              required
              placeholder="Search destination..."
              value={form.destination}
              coords={{ lat: form.destinationLat, lng: form.destinationLng }}
              onChangeText={(text) =>
                setForm((prev) => ({
                  ...prev,
                  destination: text,
                  destinationLat: null,
                  destinationLng: null,
                }))
              }
              onSelectPlace={(place) =>
                setForm((prev) => ({
                  ...prev,
                  destination: place.name,
                  destinationLat: place.lat,
                  destinationLng: place.lng,
                }))
              }
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Start Date *
            </label>
            <input
              required
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              End Date *
            </label>
            <input
              required
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className="w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Your Name (Admin) *
            </label>
            <input
              required
              type="text"
              placeholder="e.g. Aman"
              value={form.creatorName}
              onChange={(e) => setForm({ ...form, creatorName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Currency
            </label>
            <select
              value={form.baseCurrency}
              onChange={(e) =>
                setForm({ ...form, baseCurrency: e.target.value as CurrencyCode })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {VALID_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Primary Travel Mode
          </label>
          <div className="grid grid-cols-3 gap-2">
            {Object.values(TRAVEL_MODES).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setForm({ ...form, initialTravelMode: m.id })}
                className={`px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  form.initialTravelMode === m.id
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span>{m.emoji}</span>
                <span className="truncate">{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create Journey'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function JoinJourneyModal({
  open,
  onClose,
  onOpenTrip,
  onTripJoined,
}: {
  open: boolean;
  onClose: () => void;
  onOpenTrip: (code: string) => void;
  onTripJoined: (snapshot: TripSnapshot, memberId: string) => void;
}) {
  const [codeInput, setCodeInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const code = extractJoinCode(codeInput);
    if (!code) return;
    setError(null);

    if (!nameInput.trim()) {
      onClose();
      onOpenTrip(code);
      return;
    }

    setSubmitting(true);
    try {
      const { snapshot, member } = await api.joinTrip(code, {
        name: nameInput.trim(),
      });
      onClose();
      onTripJoined(snapshot, member.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join journey.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join a Journey"
      subtitle="Paste a share link or enter a join code (e.g. RAJ-2026)."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Join Code or Invite Link *
          </label>
          <input
            required
            type="text"
            placeholder="RAJ-2026 or https://...?trip=RAJ-2026"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Your Name (leave blank if already a member)
          </label>
          <input
            type="text"
            placeholder="e.g. Neha (records your join date automatically)"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? 'Joining...' : 'Continue'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function InviteJourneyModal({
  open,
  onClose,
  trips,
  initialCode,
}: {
  open: boolean;
  onClose: () => void;
  trips: TripSummaryItem[];
  initialCode?: string;
}) {
  const activeTrips = trips.filter((t) => t.status === 'active');
  const pool = activeTrips.length > 0 ? activeTrips : trips;
  const [selectedCode, setSelectedCode] = useState(
    initialCode || pool[0]?.joinCode || 'RAJ-2026'
  );
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);

  const currentCode =
    pool.find((t) => t.joinCode === selectedCode)?.joinCode ??
    pool[0]?.joinCode ??
    selectedCode;
  const selectedTrip = pool.find((t) => t.joinCode === currentCode);
  const shareUrl = getShareUrl(currentCode);

  function copyValue(text: string, type: 'link' | 'code') {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  }

  async function nativeShare() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: selectedTrip ? `Join ${selectedTrip.name} on TripSplit` : 'Join TripSplit',
          text: `Join our group trip "${selectedTrip?.name ?? ''}" using code ${currentCode}:`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    copyValue(shareUrl, 'link');
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite Friends to a Journey"
      subtitle="Anyone joining mid-trip won't be billed for earlier expenses."
    >
      <div className="space-y-4">
        {pool.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Select Journey
            </label>
            <select
              value={currentCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {pool.map((t) => (
                <option key={t.id} value={t.joinCode}>
                  {t.name} ({t.joinCode})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-center space-y-2">
          <div className="text-xs font-medium text-indigo-700">
            Shareable Join Code
          </div>
          <div className="font-mono text-2xl font-extrabold tracking-wider text-indigo-900">
            {currentCode}
          </div>
          <div className="text-[11px] text-slate-500 break-all">{shareUrl}</div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            variant="outline"
            onClick={() => copyValue(currentCode, 'code')}
          >
            {copiedType === 'code' ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                Code Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy Code
              </>
            )}
          </Button>
          <Button
            variant="outline"
            onClick={() => copyValue(shareUrl, 'link')}
          >
            {copiedType === 'link' ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                Link Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy Link
              </>
            )}
          </Button>
        </div>

        <Button className="w-full" onClick={nativeShare}>
          <Share2 className="w-4 h-4" />
          Share Invite Link
        </Button>
      </div>
    </Modal>
  );
}

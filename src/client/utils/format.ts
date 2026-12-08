import type { ExpenseCategory, TravelMode } from '../../shared/types.js';

export interface TravelModeMeta {
  id: TravelMode;
  label: string;
  emoji: string;
  color: string;
  bgClass: string;
}

export const TRAVEL_MODES: Record<TravelMode, TravelModeMeta> = {
  car: { id: 'car', label: 'Car / Cab', emoji: '🚗', color: '#2563eb', bgClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  bus: { id: 'bus', label: 'Bus', emoji: '🚌', color: '#d97706', bgClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  train: { id: 'train', label: 'Train', emoji: '🚆', color: '#0d9488', bgClass: 'bg-teal-50 text-teal-700 border-teal-200' },
  flight: { id: 'flight', label: 'Flight', emoji: '✈️', color: '#7c3aed', bgClass: 'bg-violet-50 text-violet-700 border-violet-200' },
  bike: { id: 'bike', label: 'Bike / 2W', emoji: '🏍️', color: '#db2777', bgClass: 'bg-pink-50 text-pink-700 border-pink-200' },
  walking: { id: 'walking', label: 'Walking', emoji: '🚶', color: '#059669', bgClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export interface CategoryMeta {
  id: ExpenseCategory;
  label: string;
  color: string;
  badgeClass: string;
}

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, CategoryMeta> = {
  stay: { id: 'stay', label: 'Stay', color: '#4f46e5', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  food: { id: 'food', label: 'Food', color: '#f59e0b', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  transport: { id: 'transport', label: 'Transport', color: '#0ea5e9', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  activities: { id: 'activities', label: 'Activities', color: '#10b981', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  shopping: { id: 'shopping', label: 'Shopping', color: '#ec4899', badgeClass: 'bg-pink-50 text-pink-700 border-pink-200' },
  other: { id: 'other', label: 'Other', color: '#64748b', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export function formatShortDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '—';
  const days = Math.floor(minutes / 1440);
  const hrs = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hrs > 0) parts.push(`${hrs}h`);
  if (mins > 0) parts.push(`${mins}m`);
  return parts.join(' ') || '0m';
}

export function getShareUrl(joinCode: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/?trip=${encodeURIComponent(joinCode)}`;
}

export function classifyJourneyStatus(trip: {
  status: 'active' | 'closed';
  startDate: string;
}): 'ongoing' | 'upcoming' | 'completed' {
  if (trip.status === 'closed') return 'completed';
  const today = new Date().toISOString().slice(0, 10);
  return trip.startDate > today ? 'upcoming' : 'ongoing';
}

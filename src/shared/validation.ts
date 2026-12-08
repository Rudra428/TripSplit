import type { CurrencyCode, ExpenseCategory, SplitType, TravelMode } from './types.js';

export const VALID_CURRENCIES: CurrencyCode[] = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'SGD',
];

export const VALID_TRAVEL_MODES: TravelMode[] = [
  'car',
  'bus',
  'train',
  'flight',
  'bike',
  'walking',
];

export const VALID_CATEGORIES: ExpenseCategory[] = [
  'stay',
  'food',
  'transport',
  'activities',
  'shopping',
  'other',
];

export const VALID_SPLIT_TYPES: SplitType[] = ['equal', 'shares', 'exact'];

export const AVATAR_COLORS = [
  '#2563eb', // blue
  '#0d9488', // teal
  '#d97706', // amber
  '#db2777', // pink
  '#7c3aed', // violet
  '#059669', // emerald
  '#dc2626', // red
  '#4f46e5', // indigo
];

export function pickAvatarColor(index: number): string {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}

export function normalizeJoinCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

export function isValidDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?Z?)?)?$/.test(value);
}

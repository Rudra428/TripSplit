import type { CurrencyCode } from './types.js';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  name: string;
  minorDigits: number;
  locale: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', minorDigits: 2, locale: 'en-IN' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', minorDigits: 2, locale: 'en-US' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', minorDigits: 2, locale: 'en-IE' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', minorDigits: 2, locale: 'en-GB' },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', minorDigits: 0, locale: 'ja-JP' },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', minorDigits: 2, locale: 'en-AU' },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', minorDigits: 2, locale: 'en-CA' },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', minorDigits: 2, locale: 'en-SG' },
};

export function getCurrencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCIES[code] ?? CURRENCIES.INR;
}

export function toMinorUnits(majorAmount: number, currency: CurrencyCode = 'INR'): number {
  const { minorDigits } = getCurrencyMeta(currency);
  const factor = 10 ** minorDigits;
  return Math.round((majorAmount + Number.EPSILON) * factor);
}

export function toMajorUnits(minorAmount: number, currency: CurrencyCode = 'INR'): number {
  const { minorDigits } = getCurrencyMeta(currency);
  const factor = 10 ** minorDigits;
  return minorAmount / factor;
}

export function formatMoney(
  minorAmount: number,
  currency: CurrencyCode = 'INR',
  options?: { showSign?: boolean; compact?: boolean }
): string {
  const meta = getCurrencyMeta(currency);
  const major = toMajorUnits(Math.abs(minorAmount), currency);
  const formatted = new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency: meta.code,
    minimumFractionDigits: meta.minorDigits === 0 ? 0 : major % 1 === 0 && options?.compact ? 0 : meta.minorDigits,
    maximumFractionDigits: meta.minorDigits,
  }).format(major);

  if (minorAmount < 0) return `-${formatted}`;
  if (options?.showSign && minorAmount > 0) return `+${formatted}`;
  return formatted;
}

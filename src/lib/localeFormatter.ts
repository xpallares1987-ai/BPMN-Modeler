/**
 * @fileoverview Multi-locale date, number, weight, and currency formatting utilities.
 * Persists user preference in localStorage under the centralized registry key.
 */

export type SupportedLocaleId = 'en-US' | 'en-GB' | 'es-ES' | 'de-DE' | 'fr-FR' | 'ja-JP';
export type DateStylePreference = 'short' | 'medium' | 'iso';

export interface LocaleOption {
  id: SupportedLocaleId;
  label: string;
  regionHint: string;
  decimalExample: string;
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  { id: 'en-US', label: 'English (US)', regionHint: 'MM/DD/YYYY', decimalExample: '1,234.56' },
  { id: 'en-GB', label: 'English (UK)', regionHint: 'DD/MM/YYYY', decimalExample: '1,234.56' },
  { id: 'es-ES', label: 'Español (ES)', regionHint: 'DD/MM/YYYY', decimalExample: '1.234,56' },
  { id: 'de-DE', label: 'Deutsch (DE)', regionHint: 'DD.MM.YYYY', decimalExample: '1.234,56' },
  { id: 'fr-FR', label: 'Français (FR)', regionHint: 'DD/MM/YYYY', decimalExample: '1 234,56' },
  { id: 'ja-JP', label: '日本語 (JP)', regionHint: 'YYYY/MM/DD', decimalExample: '1,234.56' },
] as const;

export interface LocalePreferences {
  locale: SupportedLocaleId;
  dateStyle: DateStylePreference;
  use24HourTime: boolean;
}

export const LOCALE_PREFS_STORAGE_KEY = 'seaflow-locale-prefs-v1';

export const DEFAULT_LOCALE_PREFS: LocalePreferences = {
  locale: 'en-US',
  dateStyle: 'medium',
  use24HourTime: false,
};

function isSupportedLocale(value: unknown): value is SupportedLocaleId {
  return typeof value === 'string' && SUPPORTED_LOCALES.some((l) => l.id === value);
}

function isDateStyle(value: unknown): value is DateStylePreference {
  return value === 'short' || value === 'medium' || value === 'iso';
}

export function loadLocalePreferences(): LocalePreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_LOCALE_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(LOCALE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCALE_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalePreferences>;
    return {
      locale: isSupportedLocale(parsed.locale) ? parsed.locale : DEFAULT_LOCALE_PREFS.locale,
      dateStyle: isDateStyle(parsed.dateStyle) ? parsed.dateStyle : DEFAULT_LOCALE_PREFS.dateStyle,
      use24HourTime:
        typeof parsed.use24HourTime === 'boolean'
          ? parsed.use24HourTime
          : DEFAULT_LOCALE_PREFS.use24HourTime,
    };
  } catch (err) {
    console.warn('[localeFormatter] Failed to read locale preferences:', err);
    return { ...DEFAULT_LOCALE_PREFS };
  }
}

export function saveLocalePreferences(prefs: LocalePreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCALE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('seaflow-locale-changed', { detail: prefs }));
  } catch (err) {
    console.warn('[localeFormatter] Failed to persist locale preferences:', err);
  }
}

export function formatLocalizedNumber(
  value: number,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number; locale?: SupportedLocaleId }
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const locale = options?.locale ?? loadLocalePreferences().locale;
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: options?.maximumFractionDigits ?? 2,
    minimumFractionDigits: options?.minimumFractionDigits ?? 0,
  }).format(safe);
}

export function formatLocalizedCurrency(
  amount: number,
  currencyCode = 'USD',
  options?: { maximumFractionDigits?: number; locale?: SupportedLocaleId }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const locale = options?.locale ?? loadLocalePreferences().locale;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: options?.maximumFractionDigits ?? 0,
  }).format(safe);
}

export function formatLocalizedDate(
  input: Date | number | string,
  prefsOverride?: Partial<LocalePreferences>
): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input);

  const prefs: LocalePreferences = {
    ...loadLocalePreferences(),
    ...prefsOverride,
  };

  if (prefs.dateStyle === 'iso') {
    return date.toISOString().slice(0, 10);
  }

  return new Intl.DateTimeFormat(prefs.locale, {
    year: 'numeric',
    month: prefs.dateStyle === 'medium' ? 'short' : '2-digit',
    day: '2-digit',
  }).format(date);
}

export function formatLocalizedDateTime(
  input: Date | number | string,
  prefsOverride?: Partial<LocalePreferences>
): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return String(input);

  const prefs: LocalePreferences = {
    ...loadLocalePreferences(),
    ...prefsOverride,
  };

  const datePart = formatLocalizedDate(date, prefs);
  const timePart = new Intl.DateTimeFormat(prefs.locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !prefs.use24HourTime,
  }).format(date);
  return `${datePart} ${timePart}`;
}

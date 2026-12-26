/**
 * @fileoverview Multi-currency FX conversion & editable offline FX rate table.
 * All base calculations remain in USD internally; display & customer PDFs convert cleanly
 * using user-editable spot rates persisted in localStorage.
 */

export type SupportedCurrency = 'USD' | 'EUR' | 'GBP' | 'CNY' | 'JPY' | 'SGD';

export interface CurrencyConfig {
  code: SupportedCurrency;
  label: string;
  symbol: string;
  decimals: number;
  defaultRateFromUsd: number;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'USD', label: 'US Dollar', symbol: '$', decimals: 0, defaultRateFromUsd: 1 },
  { code: 'EUR', label: 'Euro', symbol: '€', decimals: 0, defaultRateFromUsd: 0.92 },
  { code: 'GBP', label: 'British Pound', symbol: '£', decimals: 0, defaultRateFromUsd: 0.79 },
  { code: 'CNY', label: 'Chinese Yuan', symbol: '¥', decimals: 0, defaultRateFromUsd: 7.24 },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥', decimals: 0, defaultRateFromUsd: 154.5 },
  { code: 'SGD', label: 'Singapore Dollar', symbol: 'S$', decimals: 0, defaultRateFromUsd: 1.34 },
];

export type FxRateMap = Record<SupportedCurrency, number>;

const FX_STORAGE_KEY = 'seaflow-fx-rates-v1';
const FX_CURRENCY_KEY = 'seaflow-active-currency-v1';

export function getDefaultFxRates(): FxRateMap {
  return {
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    CNY: 7.24,
    JPY: 154.5,
    SGD: 1.34,
  };
}

export function loadFxRates(): FxRateMap {
  const defaults = getDefaultFxRates();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(FX_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FxRateMap>;
    const merged: FxRateMap = { ...defaults };
    for (const cfg of SUPPORTED_CURRENCIES) {
      if (cfg.code === 'USD') {
        merged.USD = 1;
        continue;
      }
      const val = Number(parsed?.[cfg.code]);
      if (Number.isFinite(val) && val > 0 && val < 100000) {
        merged[cfg.code] = val;
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveFxRates(rates: FxRateMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FX_STORAGE_KEY, JSON.stringify({ ...rates, USD: 1 }));
  } catch (err) {
    console.warn('[currencyFx] Failed to persist FX rates to localStorage:', err);
  }
}

export function resetFxRates(): FxRateMap {
  const defaults = getDefaultFxRates();
  saveFxRates(defaults);
  return defaults;
}

export function loadActiveCurrency(): SupportedCurrency {
  if (typeof window === 'undefined') return 'USD';
  try {
    const val = window.localStorage.getItem(FX_CURRENCY_KEY);
    if (SUPPORTED_CURRENCIES.some((c) => c.code === val)) {
      return val as SupportedCurrency;
    }
    return 'USD';
  } catch {
    return 'USD';
  }
}

export function saveActiveCurrency(code: SupportedCurrency): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FX_CURRENCY_KEY, code);
  } catch (err) {
    console.warn('[currencyFx] Failed to persist active currency to localStorage:', err);
  }
}

export function convertFromUsd(
  amountUsd: number,
  currency: SupportedCurrency,
  rates: FxRateMap
): number {
  const safeUsd = Number.isFinite(amountUsd) ? amountUsd : 0;
  if (currency === 'USD') return safeUsd;
  const rate = Number(rates[currency]);
  return safeUsd * (Number.isFinite(rate) && rate > 0 ? rate : 1);
}

export function formatCurrencyFromUsd(
  amountUsd: number,
  currency: SupportedCurrency,
  rates: FxRateMap,
  options?: { maximumFractionDigits?: number; showCode?: boolean }
): string {
  const converted = convertFromUsd(amountUsd, currency, rates);
  const maxFrac = options?.maximumFractionDigits ?? (currency === 'JPY' ? 0 : 0);
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: maxFrac,
    minimumFractionDigits: 0,
  }).format(converted);
  return options?.showCode && currency !== 'USD' ? `${formatted} ${currency}` : formatted;
}

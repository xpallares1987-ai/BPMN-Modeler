/**
 * @fileoverview Shared presentation constants for `FclFreightRateWidget`.
 */

export type FclCostCategory = 'ocean' | 'bunker' | 'port' | 'customs' | 'inland' | 'dd';

export const FCL_CATEGORY_COLORS: Record<FclCostCategory, string> = {
  ocean: 'bg-blue-600 dark:bg-blue-500',
  bunker: 'bg-amber-500 dark:bg-amber-400',
  port: 'bg-teal-600 dark:bg-teal-500',
  inland: 'bg-indigo-500 dark:bg-indigo-400',
  customs: 'bg-slate-500 dark:bg-slate-400',
  dd: 'bg-rose-500 dark:bg-rose-400',
};

export const FCL_CATEGORY_LABELS: Record<FclCostCategory, string> = {
  ocean: 'Ocean Freight',
  bunker: 'Bunker & Fuel',
  port: 'Port THC',
  inland: 'Inland Drayage',
  customs: 'Customs & Ins.',
  dd: 'D&D Risk',
};

export const FCL_RISK_TRANSFER_STAGES = [
  { idx: 0, label: 'Origin Factory' },
  { idx: 1, label: 'On Board POL' },
  { idx: 2, label: 'Arrival POD' },
  { idx: 3, label: 'Named Place' },
] as const;

export type FclWidgetSubViewId =
  | 'ledger'
  | 'dmn-sync'
  | 'incoterms'
  | 'dd-risk'
  | 'quotes'
  | 'compare'
  | 'bunker';

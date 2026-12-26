import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  DollarSign,
  PackageCheck,
  Scale,
  Ship,
} from 'lucide-react';
import {
  listCustomersFromSqlite,
  listFreightQuotesFromSqlite,
  listShipmentsFromSqlite,
  type SqliteCustomerRow,
  type SqliteFreightQuoteRow,
  type SqliteShipmentRow,
} from '../../lib/sqlitePersistence';
import { formatLocalizedCurrency } from '../../lib/localeFormatter';
import type { FreightExceptionClaim } from '../simulation/FreightExceptionsClaimsPanel';

interface UnifiedExecutiveOverviewProps {
  onNavigateTab: (tab: string) => void;
}

interface OverviewSnapshot {
  quoteCount: number;
  quoteSellTotalUsd: number;
  avgMarginPct: number;
  shipmentCount: number;
  atRiskShipments: number;
  demurrageExposureUsd: number;
  customerCount: number;
  openClaimsCount: number;
  claimedUsd: number;
  recoveredUsd: number;
}

const INITIAL_SNAPSHOT: OverviewSnapshot = {
  quoteCount: 0,
  quoteSellTotalUsd: 0,
  avgMarginPct: 0,
  shipmentCount: 0,
  atRiskShipments: 0,
  demurrageExposureUsd: 0,
  customerCount: 0,
  openClaimsCount: 0,
  claimedUsd: 0,
  recoveredUsd: 0,
};

export default function UnifiedExecutiveOverview({ onNavigateTab }: UnifiedExecutiveOverviewProps) {
  const [snap, setSnap] = useState<OverviewSnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [quotes, shipments, customers] = await Promise.all([
        listFreightQuotesFromSqlite(100).catch((): SqliteFreightQuoteRow[] => []),
        listShipmentsFromSqlite(100).catch((): SqliteShipmentRow[] => []),
        listCustomersFromSqlite(100).catch((): SqliteCustomerRow[] => []),
      ]);

      let claims: FreightExceptionClaim[] = [];
      try {
        const raw = window.localStorage.getItem('seaflow-exceptions-claims-v1');
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(parsed)) claims = parsed as FreightExceptionClaim[];
      } catch (err) {
        console.warn('[UnifiedExecutiveOverview] Failed to parse claims storage:', err);
      }

      if (!active) return;

      const quoteSellTotalUsd = quotes.reduce((acc, q) => acc + (q.sell_total_usd || 0), 0);
      const avgMarginPct =
        quotes.length > 0
          ? quotes.reduce((acc, q) => acc + (q.margin_pct || 0), 0) / quotes.length
          : 0;
      const atRiskShipments = shipments.filter(
        (s) => s.status === 'At Risk' || s.status === 'Action Required'
      ).length;
      const demurrageExposureUsd = shipments.reduce(
        (acc, s) => acc + (s.demurrage_risk_usd || 0),
        0
      );
      const openClaimsCount = claims.filter((c) => c.status !== 'Settled').length;
      const claimedUsd = claims.reduce((acc, c) => acc + (c.claimedUsd || 0), 0);
      const recoveredUsd = claims.reduce((acc, c) => acc + (c.recoveredUsd || 0), 0);

      setSnap({
        quoteCount: quotes.length,
        quoteSellTotalUsd,
        avgMarginPct,
        shipmentCount: shipments.length,
        atRiskShipments,
        demurrageExposureUsd,
        customerCount: customers.length,
        openClaimsCount,
        claimedUsd,
        recoveredUsd,
      });
    };

    void load();
    const onLocale = () => void load();
    window.addEventListener('seaflow-locale-changed', onLocale);
    return () => {
      active = false;
      window.removeEventListener('seaflow-locale-changed', onLocale);
    };
  }, []);

  const jumpToOps = (simView: string, opsSubView?: string) => {
    onNavigateTab('simulation');
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('navigate-simulation-view', { detail: { simView, opsSubView } })
      );
    }, 60);
  };

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Unified Freight Operations Overview
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live roll-up across commercial quotes, active ocean bookings, accounts, and cargo claims.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => jumpToOps('ops', 'rfq')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
          >
            <Scale className="w-3 h-3 text-indigo-500" />
            RFQ Matrix
          </button>
          <button
            type="button"
            onClick={() => jumpToOps('ops', 'schedule')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer"
          >
            <CalendarClock className="w-3 h-3 text-sky-500" />
            Sailing Calendar
          </button>
          <button
            type="button"
            onClick={() => jumpToOps('ops', 'cfs')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
          >
            <PackageCheck className="w-3 h-3 text-emerald-500" />
            CFS Scheduler
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => jumpToOps('quotes')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-300 dark:hover:border-indigo-700 p-3.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Quotes Pipeline</span>
            <DollarSign className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
            {formatLocalizedCurrency(snap.quoteSellTotalUsd)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>{snap.quoteCount} quotes · {snap.avgMarginPct.toFixed(1)}% avg margin</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-indigo-500" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOps('ops', 'shipments')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-teal-300 dark:hover:border-teal-700 p-3.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Active Shipments</span>
            <Ship className="w-4 h-4 text-teal-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
            {snap.shipmentCount}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className={snap.atRiskShipments > 0 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
              {snap.atRiskShipments} at risk · {formatLocalizedCurrency(snap.demurrageExposureUsd)} D&amp;D
            </span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-teal-500" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOps('quotes')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-300 dark:hover:border-sky-700 p-3.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Customer Accounts</span>
            <Building2 className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
            {snap.customerCount}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Contract tiers &amp; terms synced</span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-sky-500" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => jumpToOps('ops', 'claims')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-rose-300 dark:hover:border-rose-700 p-3.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Cargo Claims</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
            {snap.openClaimsCount} open
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              {formatLocalizedCurrency(snap.recoveredUsd)} / {formatLocalizedCurrency(snap.claimedUsd)} recovered
            </span>
            <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-rose-500" />
          </div>
        </button>
      </div>
    </section>
  );
}

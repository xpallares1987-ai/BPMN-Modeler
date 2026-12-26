import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FileArchive,
  FileSpreadsheet,
  Globe,
  Link2,
  Plus,
  RotateCcw,
  Save,
  Scale,
  ShieldAlert,
  Ship,
  Trash2,
  Users,
} from 'lucide-react';
import {
  INCOTERM_MILESTONE_LABELS,
  INCOTERMS_2020_MATRIX,
  PORT_REGION_OPTIONS,
  TRADE_LANE_OPTIONS,
  calculateDemurrageDetention,
  evaluateCarrierQuotes,
  getDefaultIncotermCostAssumptions,
  getIncotermRule,
  loadCarrierRateCards,
  resetCarrierRateCards,
  saveCarrierRateCards,
  type CarrierRateCard,
  type DemurrageDetentionInput,
  type EvaluatedCarrierOption,
  type FreightQuoteRequest,
  type Incoterm2020Code,
  type IncotermLocalCostAssumptions,
} from '../../lib/freightQuoteEngine';
import {
  IncotermsCalculatorVisualizer,
  IncotermsCompactRiskStrip,
} from './IncotermsCalculatorVisualizer';
import { MarginApprovalCard } from './MarginApprovalCard';
import { CustomerPortalPreviewModal } from './CustomerPortalPreviewModal';
import { QuoteScenarioComparisonModal } from './QuoteScenarioComparisonModal';
import { exportCustomerFreightQuotePdf } from '../../lib/freightQuotePdf';
import { exportShipmentDossierZip } from '../../lib/shipmentDossierZip';
import {
  SUPPORTED_CURRENCIES,
  formatCurrencyFromUsd,
  loadActiveCurrency,
  loadFxRates,
  resetFxRates,
  saveActiveCurrency,
  saveFxRates,
  type FxRateMap,
  type SupportedCurrency,
} from '../../lib/currencyFx';
import {
  deleteCustomerFromSqlite,
  deleteFreightQuoteFromSqlite,
  listCustomersFromSqlite,
  listFreightQuotesFromSqlite,
  saveFreightQuoteToSqlite,
  seedDemoCustomersToSqlite,
  upsertCustomerInSqlite,
  upsertShipmentToSqlite,
  type CustomerContractTier,
  type SqliteCustomerRow,
  type SqliteEquipmentType,
  type SqliteFreightQuoteRow,
} from '../../lib/sqlitePersistence';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';
import { createSecureNumericCode } from '../../lib/idUtils';

type QuoteSubView = 'builder' | 'customers' | 'ratecards' | 'incoterms' | 'demurrage';

interface FreightQuoteBuilderPanelProps {
  onNavigateToShipments?: () => void;
}

function fmtUsd(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n);
}

function defaultQuoteRef(): string {
  const num = createSecureNumericCode(3);
  return `QT-${new Date().getFullYear()}-${num}`;
}

export const FreightQuoteBuilderPanel: React.FC<FreightQuoteBuilderPanelProps> = ({
  onNavigateToShipments,
}) => {
  const [subView, setSubView] = useState<QuoteSubView>('builder');
  const [rateCards, setRateCards] = useState<CarrierRateCard[]>(() => loadCarrierRateCards());
  const [savedQuotes, setSavedQuotes] = useState<SqliteFreightQuoteRow[]>([]);
  const [customers, setCustomers] = useState<SqliteCustomerRow[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isPortalOpen, setIsPortalOpen] = useState(false);
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  // Multi-currency FX state
  const [currency, setCurrency] = useState<SupportedCurrency>(() => loadActiveCurrency());
  const [fxRates, setFxRates] = useState<FxRateMap>(() => loadFxRates());
  const [showFxEditor, setShowFxEditor] = useState(false);
  const [activeCustomerTierDiscount, setActiveCustomerTierDiscount] = useState<{
    name: string;
    tier: CustomerContractTier;
    discountPct: number;
  } | null>(null);

  // New Customer form state
  const [newCustomer, setNewCustomer] = useState<{
    customerCode: string;
    companyName: string;
    contractTier: CustomerContractTier;
    discountPct: number;
    defaultIncoterm: Incoterm2020Code;
    preferredCurrency: SupportedCurrency;
    paymentTerms: string;
    tradeLaneFocus: string;
  }>({
    customerCode: 'CUST-105',
    companyName: '',
    contractTier: 'Preferred',
    discountPct: 5,
    defaultIncoterm: 'CIF',
    preferredCurrency: 'EUR',
    paymentTerms: 'Net 30',
    tradeLaneFocus: 'CNSHA → NLRTM',
  });

  const fmtMoney = useCallback(
    (usdVal: number) => formatCurrencyFromUsd(usdVal, currency, fxRates),
    [currency, fxRates]
  );

  const loadPlan = useFreightOpsSyncStore((s) => s.loadPlan);
  const routePlan = useFreightOpsSyncStore((s) => s.routePlan);
  const runnerSnapshot = useFreightOpsSyncStore((s) => s.runnerSnapshot);

  const [request, setRequest] = useState<FreightQuoteRequest>(() => ({
    quoteRef: defaultQuoteRef(),
    customerName: 'Iberia Solar Systems S.L.',
    tradeLane: 'CNSHA → NLRTM',
    equipmentType: '40HC',
    containerCount: 2,
    lclCbm: 12,
    incoterm: 'CIF',
    cargoValueUsd: 145000,
    markupMode: 'percent',
    markupValue: 12,
    disruptionSurchargeUsd: 0,
    routeDelayBufferDays: 0,
    includeMarineInsurance: true,
    validityDays: 14,
    notes: '',
  }));

  const [selectedCarrierId, setSelectedCarrierId] = useState<string>('');
  const [incotermAssumptionsEdited, setIncotermAssumptionsEdited] = useState(false);
  const [incotermAssumptions, setIncotermAssumptions] = useState<IncotermLocalCostAssumptions>(() =>
    getDefaultIncotermCostAssumptions('40HC', 2)
  );

  // Demurrage & Detention state
  const [ddInput, setDdInput] = useState<DemurrageDetentionInput>({
    carrier: 'Maersk',
    portRegion: 'EU_NORTH',
    equipmentType: '40HC',
    containerCount: 2,
    demurrageFreeDays: 5,
    detentionFreeDays: 7,
    actualPortDwellDays: 8,
    actualEquipmentOutDays: 9,
  });

  const refreshSavedQuotes = useCallback(async () => {
    try {
      const rows = await listFreightQuotesFromSqlite(30);
      setSavedQuotes(rows);
    } catch {
      // ignore initial boot race
    }
  }, []);

  const refreshCustomers = useCallback(async () => {
    try {
      const rows = await listCustomersFromSqlite(100);
      setCustomers(rows);
    } catch {
      // ignore initial boot race
    }
  }, []);

  useEffect(() => {
    void refreshSavedQuotes();
    void refreshCustomers();
  }, [refreshSavedQuotes, refreshCustomers]);

  const activeUnitCount =
    request.equipmentType === 'LCL'
      ? Math.max(1, request.lclCbm)
      : Math.max(1, request.containerCount);

  useEffect(() => {
    if (!incotermAssumptionsEdited) {
      setIncotermAssumptions(
        getDefaultIncotermCostAssumptions(request.equipmentType, activeUnitCount)
      );
    }
  }, [request.equipmentType, activeUnitCount, incotermAssumptionsEdited]);

  const evaluatedOptions = useMemo(
    () => evaluateCarrierQuotes(request, rateCards),
    [request, rateCards]
  );

  const selectedOption: EvaluatedCarrierOption | null = useMemo(() => {
    if (evaluatedOptions.length === 0) return null;
    return (
      evaluatedOptions.find((o) => o.rateCardId === selectedCarrierId) ?? evaluatedOptions[0]
    );
  }, [evaluatedOptions, selectedCarrierId]);

  const selectedRateCard: CarrierRateCard | null = useMemo(() => {
    if (!selectedOption) return null;
    return rateCards.find((c) => c.id === selectedOption.rateCardId) ?? null;
  }, [rateCards, selectedOption]);

  const activeIncoterm = useMemo(
    () => getIncotermRule(request.incoterm),
    [request.incoterm]
  );

  const ddResult = useMemo(() => calculateDemurrageDetention(ddInput), [ddInput]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const handleApplySyncedOps = () => {
    setRequest((prev) => ({
      ...prev,
      equipmentType: loadPlan?.equipmentType ?? runnerSnapshot?.equipmentType ?? prev.equipmentType,
      containerCount:
        loadPlan && loadPlan.equipmentType !== 'LCL'
          ? Math.max(1, loadPlan.containerCount)
          : runnerSnapshot?.containerCount ?? prev.containerCount,
      lclCbm:
        loadPlan && loadPlan.equipmentType === 'LCL'
          ? Math.max(1, Math.round(loadPlan.totalVolumeCbm))
          : prev.lclCbm,
      tradeLane:
        routePlan && TRADE_LANE_OPTIONS.includes(routePlan.tradeLane as any)
          ? routePlan.tradeLane
          : runnerSnapshot && TRADE_LANE_OPTIONS.includes(runnerSnapshot.tradeLane as any)
            ? runnerSnapshot.tradeLane
            : prev.tradeLane,
      disruptionSurchargeUsd: routePlan ? routePlan.disruptionSurchargeUsd : prev.disruptionSurchargeUsd,
      routeDelayBufferDays: routePlan ? routePlan.delayBufferDays : prev.routeDelayBufferDays,
      cargoValueUsd: runnerSnapshot?.cargoValueUsd ?? prev.cargoValueUsd,
    }));
    showToast('Applied synced Load Plan, Maritime Route Risk, and Runner context into active quote.');
  };

  const handleSaveQuoteToSqlite = async () => {
    if (!selectedOption) return;
    const validUntil = new Date(Date.now() + Math.max(1, request.validityDays) * 86400000)
      .toISOString()
      .slice(0, 10);

    await saveFreightQuoteToSqlite({
      quoteRef: request.quoteRef,
      customerName: request.customerName,
      tradeLane: request.tradeLane,
      incoterm: request.incoterm,
      equipmentType: request.equipmentType,
      unitCount: request.equipmentType === 'LCL' ? request.lclCbm : request.containerCount,
      selectedCarrier: selectedOption.carrier,
      serviceLoop: selectedOption.serviceLoop,
      buyTotalUsd: selectedOption.buyTotalUsd,
      sellTotalUsd: selectedOption.sellTotalUsd,
      marginUsd: selectedOption.marginUsd,
      marginPct: selectedOption.marginPct,
      transitDays: selectedOption.transitDays,
      validityDate: validUntil,
      status: 'Sent',
      quotePayload: { request, selectedOption },
    });
    await refreshSavedQuotes();
    showToast(`Saved quote ${request.quoteRef} (${selectedOption.carrier}) to local SQLite.`);
  };

  const handleExportPdf = async () => {
    if (!selectedOption) return;
    setIsExportingPdf(true);
    try {
      const fileName = await exportCustomerFreightQuotePdf(
        request,
        evaluatedOptions,
        selectedOption,
        { currency, fxRates }
      );
      showToast(`Exported customer proposal PDF (${currency}): ${fileName}`);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportDossierZip = async () => {
    if (!selectedOption) return;
    setIsExportingZip(true);
    try {
      const res = await exportShipmentDossierZip({
        request,
        options: evaluatedOptions,
        selectedOption,
        selectedRateCard,
        assumptions: incotermAssumptions,
        currencyOptions: { currency, fxRates },
      });
      showToast(`Bundled Shipment Dossier ZIP (${res.filesIncluded.length} files): ${res.fileName}`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleCurrencyChange = (next: SupportedCurrency) => {
    setCurrency(next);
    saveActiveCurrency(next);
  };

  const handleUpdateFxRate = (code: SupportedCurrency, rawValue: string) => {
    const val = Number(rawValue);
    if (!Number.isFinite(val) || val <= 0 || code === 'USD') return;
    setFxRates((prev) => {
      const next = { ...prev, [code]: val };
      saveFxRates(next);
      return next;
    });
  };

  const handleApplyCustomerToQuote = (cust: SqliteCustomerRow) => {
    const safeCurrency = SUPPORTED_CURRENCIES.some((c) => c.code === cust.preferred_currency)
      ? (cust.preferred_currency as SupportedCurrency)
      : 'USD';
    const baseMarkup = cust.contract_tier === 'Enterprise' ? 8 : cust.contract_tier === 'Preferred' ? 10 : 12;
    setRequest((prev) => ({
      ...prev,
      customerName: cust.company_name,
      incoterm: (INCOTERMS_2020_MATRIX.some((i) => i.code === cust.default_incoterm)
        ? cust.default_incoterm
        : prev.incoterm) as Incoterm2020Code,
      tradeLane: TRADE_LANE_OPTIONS.includes(cust.trade_lane_focus as any)
        ? cust.trade_lane_focus
        : prev.tradeLane,
      markupMode: 'percent',
      markupValue: Math.max(4, baseMarkup),
    }));
    handleCurrencyChange(safeCurrency);
    setActiveCustomerTierDiscount({
      name: cust.company_name,
      tier: cust.contract_tier,
      discountPct: cust.discount_pct,
    });
    setSubView('builder');
    showToast(
      `Loaded ${cust.company_name} (${cust.contract_tier} tier · ${cust.default_incoterm} · ${safeCurrency}).`
    );
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomer.companyName.trim()) return;
    await upsertCustomerInSqlite({
      customerCode: newCustomer.customerCode,
      companyName: newCustomer.companyName,
      contractTier: newCustomer.contractTier,
      discountPct: newCustomer.discountPct,
      defaultIncoterm: newCustomer.defaultIncoterm,
      preferredCurrency: newCustomer.preferredCurrency,
      paymentTerms: newCustomer.paymentTerms,
      tradeLaneFocus: newCustomer.tradeLaneFocus,
    });
    await refreshCustomers();
    setNewCustomer((prev) => ({
      ...prev,
      customerCode: `CUST-${createSecureNumericCode(3)}`,
      companyName: '',
    }));
    showToast('Saved customer contract profile to SQLite.');
  };

  const handleSeedDemoCustomers = async () => {
    const count = await seedDemoCustomersToSqlite();
    await refreshCustomers();
    showToast(`Loaded ${count} sample customers with contract tiers into SQLite.`);
  };

  const handleConvertToShipment = async () => {
    if (!selectedOption) return;
    const etd = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const eta = new Date(Date.now() + (5 + selectedOption.transitDays) * 86400000)
      .toISOString()
      .slice(0, 10);
    const vgmCutoff = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const siCutoff = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const prefix = selectedOption.carrier.slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'X');
    const bookingRef = `BKG-${prefix}-${createSecureNumericCode(5)}`;

    await upsertShipmentToSqlite({
      bookingRef,
      customerName: request.customerName,
      carrier: selectedOption.carrier,
      tradeLane: request.tradeLane,
      equipmentType: request.equipmentType,
      containerCount: request.equipmentType === 'LCL' ? 1 : request.containerCount,
      incoterm: request.incoterm,
      currentStage: 'Booked',
      etd,
      eta,
      vgmCutoff,
      siCutoff,
      freeTimeDays: selectedOption.freeTimeDemurrageDays,
      daysAtPort: 0,
      demurrageRiskUsd: 0,
      status: 'On Track',
      quoteRef: request.quoteRef,
      notes: `Converted from ${request.quoteRef} (${selectedOption.serviceLoop} · ${fmtUsd(selectedOption.sellTotalUsd)}).`,
    });
    showToast(`Created active booking ${bookingRef} in SQLite pipeline.`);
    if (onNavigateToShipments) {
      onNavigateToShipments();
    }
  };

  const handleUpdateRateCardField = (
    cardId: string,
    field: keyof CarrierRateCard,
    rawValue: string
  ) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0) return;
    setRateCards((prev) => {
      const next = prev.map((c) => (c.id === cardId ? { ...c, [field]: num } : c));
      saveCarrierRateCards(next);
      return next;
    });
  };

  const handleResetRateCards = () => {
    const defaults = resetCarrierRateCards();
    setRateCards(defaults);
    showToast('Restored default market carrier rate cards.');
  };

  const hasSyncedContext = Boolean(loadPlan || routePlan || runnerSnapshot);

  return (
    <div className="space-y-4">
      {/* Top Sub-Navigation & Status Strip */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-gray-800 p-1 rounded-md">
          {(
            [
              { id: 'builder', label: 'Quote Builder & FX', icon: DollarSign },
              { id: 'customers', label: 'Customers & Tiers', icon: Users },
              { id: 'ratecards', label: 'Rate Cards', icon: FileSpreadsheet },
              { id: 'incoterms', label: 'Incoterms® 2020', icon: Ship },
              { id: 'demurrage', label: 'D&D Risk', icon: Clock },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-gray-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Currency Selector + FX Table Toggle */}
          <div className="flex items-center gap-1 border border-gray-200 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 px-1.5 py-1">
            <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <select
              value={currency}
              onChange={(e) => handleCurrencyChange(e.target.value as SupportedCurrency)}
              aria-label="Quote display currency"
              className="bg-transparent text-xs font-semibold text-gray-800 dark:text-gray-100 outline-none cursor-pointer"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code} className="bg-white dark:bg-gray-900">
                  {c.code}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowFxEditor((v) => !v)}
              className="ml-1 pl-1.5 border-l border-gray-200 dark:border-gray-700 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              FX
            </button>
          </div>

          {hasSyncedContext && subView === 'builder' && (
            <button
              type="button"
              onClick={handleApplySyncedOps}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Apply Synced Context</span>
            </button>
          )}
          <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
            {savedQuotes.length} saved · {customers.length} customers
          </span>
        </div>
      </div>

      {/* Collapsible Editable Manual FX Rate Table */}
      {showFxEditor && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                Manual FX Spot Rate Table (Base: 1 USD)
              </h4>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Edit offline conversion rates used across the Quote Builder KPIs, PDF proposals, and Dossier ZIP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFxRates(resetFxRates());
                showToast('Reset FX table to default spot rates.');
              }}
              className="text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-indigo-600 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {SUPPORTED_CURRENCIES.map((c) => (
              <div key={c.code} className="p-2 rounded border border-gray-200 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-950/60">
                <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400">
                  {c.code} ({c.symbol})
                </label>
                <input
                  type="number"
                  step="0.01"
                  disabled={c.code === 'USD'}
                  value={fxRates[c.code]}
                  onChange={(e) => handleUpdateFxRate(c.code, e.target.value)}
                  className="w-full mt-1 px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 tabular-nums disabled:opacity-60"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="px-3.5 py-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-VIEW 1: QUOTE BUILDER & MULTI-CARRIER COMPARISON                */}
      {/* =================================================================== */}
      {subView === 'builder' && (
        <div className="space-y-4">
          {/* Quote Parameters Strip */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-gray-100 dark:border-gray-800">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Multi-Carrier Freight Quote Builder
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Compare live carrier buy rates, tune forwarder gross margin, export customer-ready PDF quotes, and convert to SQLite bookings.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveQuoteToSqlite}
                  disabled={!selectedOption}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save to SQLite</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={!selectedOption || isExportingPdf}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingPdf ? 'Building PDF...' : `Quote PDF (${currency})`}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDossierZip}
                  disabled={!selectedOption || isExportingZip}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:opacity-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Bundle Quote PDF, Commercial Invoice PDF, Packing List PDF, Ocean B/L PDF, and Incoterms 2020 cost split CSV into one ZIP archive"
                >
                  <FileArchive className="w-3.5 h-3.5" />
                  <span>{isExportingZip ? 'Bundling ZIP...' : 'Export Dossier ZIP'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCompareOpen(true)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Compare up to 4 quote scenarios side by side"
                >
                  <Scale className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Compare</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPortalOpen(true)}
                  disabled={!selectedOption}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 disabled:opacity-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Open customer-facing quote approval and live shipment tracking preview"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Customer Portal</span>
                </button>
                <button
                  type="button"
                  onClick={handleConvertToShipment}
                  disabled={!selectedOption}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Convert to Booking</span>
                </button>
              </div>
            </div>

            {activeCustomerTierDiscount && (
              <div className="mb-3 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium flex items-center justify-between border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/60 dark:bg-indigo-950/30 rounded px-3 py-1.5">
                <span>
                  Contract Profile Active: <strong>{activeCustomerTierDiscount.name}</strong> · {activeCustomerTierDiscount.tier} Tier ({activeCustomerTierDiscount.discountPct}% preferred discount target)
                </span>
                <button
                  type="button"
                  onClick={() => setActiveCustomerTierDiscount(null)}
                  className="hover:underline cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Quote Reference
                </label>
                <input
                  type="text"
                  value={request.quoteRef}
                  onChange={(e) => setRequest((r) => ({ ...r, quoteRef: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Customer / Shipper
                </label>
                <input
                  type="text"
                  value={request.customerName}
                  onChange={(e) => setRequest((r) => ({ ...r, customerName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Trade Lane (POL → POD)
                </label>
                <select
                  value={request.tradeLane}
                  onChange={(e) => setRequest((r) => ({ ...r, tradeLane: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                >
                  {TRADE_LANE_OPTIONS.map((lane) => (
                    <option key={lane} value={lane}>
                      {lane}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Equipment & Volume
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={request.equipmentType}
                    onChange={(e) =>
                      setRequest((r) => ({
                        ...r,
                        equipmentType: e.target.value as SqliteEquipmentType,
                      }))
                    }
                    className="w-24 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    <option value="20DC">20'DC</option>
                    <option value="40DC">40'DC</option>
                    <option value="40HC">40'HC</option>
                    <option value="LCL">LCL</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={request.equipmentType === 'LCL' ? request.lclCbm : request.containerCount}
                    onChange={(e) => {
                      const v = Math.max(1, Number(e.target.value) || 1);
                      setRequest((r) =>
                        r.equipmentType === 'LCL' ? { ...r, lclCbm: v } : { ...r, containerCount: v }
                      );
                    }}
                    className="flex-1 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                    title={request.equipmentType === 'LCL' ? 'CBM Volume' : 'Container Count'}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Incoterms® 2020
                </label>
                <select
                  value={request.incoterm}
                  onChange={(e) =>
                    setRequest((r) => ({ ...r, incoterm: e.target.value as Incoterm2020Code }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                >
                  {INCOTERMS_2020_MATRIX.map((inc) => (
                    <option key={inc.code} value={inc.code}>
                      {inc.code} — {inc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Margin, Cargo Value & Route Disruption Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-3 pt-3 border-t border-gray-100 dark:border-gray-800">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Forwarder Markup
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={request.markupMode}
                    onChange={(e) =>
                      setRequest((r) => ({
                        ...r,
                        markupMode: e.target.value as 'percent' | 'flat_usd',
                        markupValue: e.target.value === 'percent' ? 12 : 350,
                      }))
                    }
                    className="w-24 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    <option value="percent">% Markup</option>
                    <option value="flat_usd">$ / Unit</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={request.markupValue}
                    onChange={(e) =>
                      setRequest((r) => ({ ...r, markupValue: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="flex-1 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Cargo Value (USD)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={request.cargoValueUsd}
                  onChange={(e) =>
                    setRequest((r) => ({ ...r, cargoValueUsd: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Chokepoint Surcharge ($/unit)
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={request.disruptionSurchargeUsd}
                  onChange={(e) =>
                    setRequest((r) => ({
                      ...r,
                      disruptionSurchargeUsd: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Route Delay Buffer (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={request.routeDelayBufferDays}
                  onChange={(e) =>
                    setRequest((r) => ({
                      ...r,
                      routeDelayBufferDays: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Quote Validity (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={request.validityDays}
                  onChange={(e) =>
                    setRequest((r) => ({
                      ...r,
                      validityDays: Math.max(1, Number(e.target.value) || 14),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Selected Option Live KPI Strip */}
          {selectedOption && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800">
              <div className="p-3.5">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Selected Carrier
                </div>
                <div className="text-base font-bold text-gray-900 dark:text-white mt-0.5">
                  {selectedOption.carrier}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400">
                  {selectedOption.serviceLoop} · {selectedOption.transitDays}d transit
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Internal Buy Rate ({currency})
                </div>
                <div className="text-base font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
                  {fmtMoney(selectedOption.buyTotalUsd)}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                  Ocean {fmtMoney(selectedOption.oceanBaseUsd)} + Sur. {fmtMoney(selectedOption.bafAndSurchargesUsd)}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Customer Sell Quote ({currency})
                </div>
                <div className="text-base font-bold text-indigo-700 dark:text-indigo-400 mt-0.5 tabular-nums">
                  {fmtMoney(selectedOption.sellTotalUsd)}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                  {fmtMoney(selectedOption.sellPerUnitUsd)} / {request.equipmentType === 'LCL' ? 'CBM' : request.equipmentType}
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Forwarder Gross Margin
                </div>
                <div className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {fmtMoney(selectedOption.marginUsd)} ({selectedOption.marginPct.toFixed(1)}%)
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400">
                  Hidden on Customer PDF &amp; ZIP
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  Incoterm & Free Time
                </div>
                <div className="text-base font-bold text-gray-900 dark:text-white mt-0.5 tabular-nums">
                  {request.incoterm} · {selectedOption.freeTimeDemurrageDays}d / {selectedOption.freeTimeDetentionDays}d
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {activeIncoterm.riskTransferPoint}
                </div>
              </div>
            </div>
          )}

          {selectedOption && (
            <MarginApprovalCard
              quoteKey={`${request.quoteRef}-${request.tradeLane}-${request.equipmentType}-${selectedOption.carrier}`}
              marginPct={selectedOption.marginPct}
              grossProfitUsd={selectedOption.marginUsd}
            />
          )}

          {/* Live Incoterms 2020 Risk-Transfer & Cost Split Strip */}
          <IncotermsCompactRiskStrip
            request={request}
            selectedOption={selectedOption}
            selectedRateCard={selectedRateCard}
            assumptions={incotermAssumptions}
            onChangeIncoterm={(code) => {
              const rule = getIncotermRule(code);
              setRequest((r) => ({ ...r, incoterm: code }));
              showToast(`Updated active quote Incoterm to ${code} (${rule.name}).`);
            }}
            onOpenFullCalculator={() => setSubView('incoterms')}
          />

          {/* Multi-Carrier Comparison Table */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                Multi-Carrier Comparison ({request.tradeLane} · {request.equipmentType})
              </h4>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                Click any carrier row to select for PDF export or booking conversion
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 bg-slate-50 dark:bg-gray-950/60 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    <th className="py-2.5 px-4">Carrier & Loop</th>
                    <th className="py-2.5 px-3 text-right">Buy Total</th>
                    <th className="py-2.5 px-3 text-right">Margin</th>
                    <th className="py-2.5 px-3 text-right">Sell Total</th>
                    <th className="py-2.5 px-3 text-right">Transit</th>
                    <th className="py-2.5 px-3 text-right">Reliability</th>
                    <th className="py-2.5 px-3 text-right">Free D/D</th>
                    <th className="py-2.5 px-3 text-right">Est. CO₂e</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {evaluatedOptions.map((opt) => {
                    const isSelected = selectedOption?.rateCardId === opt.rateCardId;
                    return (
                      <tr
                        key={opt.rateCardId}
                        onClick={() => setSelectedCarrierId(opt.rateCardId)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-gray-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              checked={isSelected}
                              onChange={() => setSelectedCarrierId(opt.rateCardId)}
                              className="accent-indigo-600"
                            />
                            <div>
                              <div className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                                <span>{opt.carrier}</span>
                                {opt.badges.map((b) => (
                                  <span
                                    key={b}
                                    className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300"
                                  >
                                    · {b}
                                  </span>
                                ))}
                              </div>
                              <div className="text-[11px] text-gray-500 dark:text-gray-400">
                                {opt.serviceLoop} · {opt.alliance}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                          {fmtMoney(opt.buyTotalUsd)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                          {fmtMoney(opt.marginUsd)} ({opt.marginPct}%)
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-gray-900 dark:text-white">
                          {fmtMoney(opt.sellTotalUsd)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                          {opt.transitDays}d
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-gray-700 dark:text-gray-300">
                          {opt.reliabilityPct}%
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-gray-600 dark:text-gray-400">
                          {opt.freeTimeDemurrageDays}d / {opt.freeTimeDetentionDays}d
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-gray-600 dark:text-gray-400">
                          {(opt.co2KgTotal / 1000).toFixed(2)} t
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Saved SQLite Quotes History */}
          {savedQuotes.length > 0 && (
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                  Saved Quotes in SQLite ({savedQuotes.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
                      <th className="py-2 px-4">Ref</th>
                      <th className="py-2 px-3">Customer</th>
                      <th className="py-2 px-3">Lane & Equip.</th>
                      <th className="py-2 px-3">Carrier</th>
                      <th className="py-2 px-3 text-right">Sell Quote</th>
                      <th className="py-2 px-3 text-right">Margin</th>
                      <th className="py-2 px-3">Valid Until</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {savedQuotes.map((q) => (
                      <tr key={q.id} className="hover:bg-slate-50 dark:hover:bg-gray-800/40">
                        <td className="py-2 px-4 font-mono font-semibold text-gray-900 dark:text-white">
                          {q.quote_ref}
                        </td>
                        <td className="py-2 px-3 text-gray-700 dark:text-gray-300">{q.customer_name}</td>
                        <td className="py-2 px-3 text-gray-600 dark:text-gray-400">
                          {q.trade_lane} · {q.unit_count}× {q.equipment_type} · {q.incoterm}
                        </td>
                        <td className="py-2 px-3 font-medium text-gray-800 dark:text-gray-200">
                          {q.selected_carrier}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-bold text-gray-900 dark:text-white">
                          {fmtMoney(q.sell_total_usd)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                          {fmtMoney(q.margin_usd)} ({q.margin_pct}%)
                        </td>
                        <td className="py-2 px-3 tabular-nums text-gray-500 dark:text-gray-400">
                          {q.validity_date}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteFreightQuoteFromSqlite(q.id);
                              await refreshSavedQuotes();
                            }}
                            className="text-gray-400 hover:text-rose-600 p-1 transition-colors"
                            title="Delete saved quote"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-VIEW 1B: CUSTOMERS & CONTRACT RATE TIERS (SQLITE)               */}
      {/* =================================================================== */}
      {subView === 'customers' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-gray-800">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Customer Directory &amp; Contract Rate Tiers</span>
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Persist shipper accounts, Spot/Preferred/Enterprise tiers, default Incoterms, and preferred quoting currencies in local SQLite.
                </p>
              </div>
              {customers.length === 0 && (
                <button
                  type="button"
                  onClick={() => void handleSeedDemoCustomers()}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                >
                  Load 4 Sample Customers
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => void handleAddCustomer(e)}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 mb-1">
                  Code
                </label>
                <input
                  type="text"
                  value={newCustomer.customerCode}
                  onChange={(e) => setNewCustomer((p) => ({ ...p, customerCode: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 font-mono"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Baltic Wind Turbines AB"
                  value={newCustomer.companyName}
                  onChange={(e) => setNewCustomer((p) => ({ ...p, companyName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 mb-1">
                  Contract Tier
                </label>
                <select
                  value={newCustomer.contractTier}
                  onChange={(e) => {
                    const tier = e.target.value as CustomerContractTier;
                    setNewCustomer((p) => ({
                      ...p,
                      contractTier: tier,
                      discountPct: tier === 'Enterprise' ? 8 : tier === 'Preferred' ? 5 : 0,
                    }));
                  }}
                  className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                >
                  <option value="Spot">Spot (0%)</option>
                  <option value="Preferred">Preferred (5%)</option>
                  <option value="Enterprise">Enterprise (8%)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 mb-1">
                  Default Incoterm / FX
                </label>
                <div className="flex gap-1">
                  <select
                    value={newCustomer.defaultIncoterm}
                    onChange={(e) =>
                      setNewCustomer((p) => ({ ...p, defaultIncoterm: e.target.value as Incoterm2020Code }))
                    }
                    className="flex-1 px-1.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    {INCOTERMS_2020_MATRIX.map((i) => (
                      <option key={i.code} value={i.code}>
                        {i.code}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newCustomer.preferredCurrency}
                    onChange={(e) =>
                      setNewCustomer((p) => ({ ...p, preferredCurrency: e.target.value as SupportedCurrency }))
                    }
                    className="w-16 px-1.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 bg-slate-50 dark:bg-gray-950/60 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-3">Tier &amp; Discount</th>
                    <th className="py-2.5 px-3">Lane Focus</th>
                    <th className="py-2.5 px-3">Incoterm</th>
                    <th className="py-2.5 px-3">Currency</th>
                    <th className="py-2.5 px-3">Terms</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-gray-800/40">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-gray-900 dark:text-white">{c.company_name}</div>
                        <div className="text-[10px] font-mono text-gray-500 dark:text-gray-400">{c.customer_code}</div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-gray-800 dark:text-gray-200 tabular-nums">
                        {c.contract_tier} · {c.discount_pct}% off
                      </td>
                      <td className="py-2.5 px-3 text-gray-600 dark:text-gray-400">{c.trade_lane_focus}</td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-700 dark:text-indigo-300">{c.default_incoterm}</td>
                      <td className="py-2.5 px-3 font-mono text-gray-700 dark:text-gray-300">{c.preferred_currency}</td>
                      <td className="py-2.5 px-3 text-gray-600 dark:text-gray-400">{c.payment_terms}</td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApplyCustomerToQuote(c)}
                            className="px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 font-semibold cursor-pointer"
                          >
                            Load into Quote
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCustomerFromSqlite(c.id);
                              await refreshCustomers();
                            }}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                            title="Delete customer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {customers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
                        No customers saved yet. Add one above or click <strong>Load 4 Sample Customers</strong>.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-VIEW 2: EDITABLE CARRIER RATE CARDS                             */}
      {/* =================================================================== */}
      {subView === 'ratecards' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Carrier Rate Card Manager
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Edit contracted ocean buy rates, BAF, THC, or transit days inline. Changes immediately recalculate the Quote Builder.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetRateCards}
              className="px-3 py-1.5 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Market Defaults</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-slate-50 dark:bg-gray-950/60 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                  <th className="py-2.5 px-3">Trade Lane</th>
                  <th className="py-2.5 px-3">Carrier</th>
                  <th className="py-2.5 px-2 text-right">20'DC ($)</th>
                  <th className="py-2.5 px-2 text-right">40'HC ($)</th>
                  <th className="py-2.5 px-2 text-right">LCL ($/CBM)</th>
                  <th className="py-2.5 px-2 text-right">BAF ($)</th>
                  <th className="py-2.5 px-2 text-right">Origin THC</th>
                  <th className="py-2.5 px-2 text-right">Dest THC</th>
                  <th className="py-2.5 px-2 text-right">Transit (d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {rateCards.map((card) => (
                  <tr key={card.id} className="hover:bg-slate-50/70 dark:hover:bg-gray-800/40">
                    <td className="py-2 px-3 font-mono text-[11px] text-gray-600 dark:text-gray-400">
                      {card.tradeLane}
                    </td>
                    <td className="py-2 px-3 font-semibold text-gray-900 dark:text-white">
                      {card.carrier}
                    </td>
                    {(
                      [
                        'base20dcUsd',
                        'base40hcUsd',
                        'lclPerCbmUsd',
                        'bafUsd',
                        'originThcUsd',
                        'destThcUsd',
                        'transitDays',
                      ] as const
                    ).map((field) => (
                      <td key={field} className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          value={card[field]}
                          onChange={(e) => handleUpdateRateCardField(card.id, field, e.target.value)}
                          className="w-20 text-right px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums focus:border-indigo-500 focus:outline-none"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-VIEW 3: INCOTERMS® 2020 CALCULATOR & RISK-TRANSFER MATRIX       */}
      {/* =================================================================== */}
      {subView === 'incoterms' && (
        <div className="space-y-4">
          <IncotermsCalculatorVisualizer
            request={request}
            selectedOption={selectedOption}
            selectedRateCard={selectedRateCard}
            assumptions={incotermAssumptions}
            onChangeIncoterm={(code) => {
              const rule = getIncotermRule(code);
              setRequest((r) => ({ ...r, incoterm: code }));
              showToast(`Applied ${code} (${rule.name}) cost & risk scope to active Quote Builder.`);
            }}
            onChangeAssumptions={(next) => {
              setIncotermAssumptionsEdited(true);
              setIncotermAssumptions(next);
            }}
            onResetAssumptions={() => {
              setIncotermAssumptionsEdited(false);
              setIncotermAssumptions(
                getDefaultIncotermCostAssumptions(request.equipmentType, activeUnitCount)
              );
              showToast('Restored default local drayage, customs, duty, and VAT rates.');
            }}
            onReturnToBuilder={() => setSubView('builder')}
          />

          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                  Full 11-Rule Incoterms® 2020 Responsibility Matrix
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Click any Incoterm row to inspect its cost breakdown and risk transfer chain above.
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-semibold">
                <span className="text-indigo-700 dark:text-indigo-300">S = Seller Pays</span>
                <span className="text-slate-600 dark:text-slate-400">B = Buyer Pays</span>
                <span className="text-amber-700 dark:text-amber-400">S/B = Shared</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 bg-slate-50 dark:bg-gray-950/60 text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                    <th className="py-2.5 px-3">Rule</th>
                    <th className="py-2.5 px-2">Mode</th>
                    {INCOTERM_MILESTONE_LABELS.map((m) => (
                      <th key={m.key} className="py-2.5 px-1.5 text-center">
                        {m.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {INCOTERMS_2020_MATRIX.map((rule) => {
                    const isActive = rule.code === request.incoterm;
                    return (
                      <tr
                        key={rule.code}
                        onClick={() => {
                          setRequest((r) => ({ ...r, incoterm: rule.code }));
                          showToast(`Applied ${rule.code} (${rule.name}) cost scope to Quote Builder.`);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-gray-800/40'
                        }`}
                      >
                        <td className="py-2 px-3 font-bold text-gray-900 dark:text-white whitespace-nowrap">
                          {rule.code}
                          <span className="font-normal text-gray-500 dark:text-gray-400 ml-1.5">
                            {rule.name}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">
                          {rule.transportMode === 'Any Mode' ? 'Multimodal' : 'Ocean'}
                        </td>
                        {INCOTERM_MILESTONE_LABELS.map((m) => {
                          const party = rule.milestones[m.key];
                          const cls =
                            party === 'Seller'
                              ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 font-bold'
                              : party === 'Shared'
                                ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 font-bold'
                                : 'bg-slate-100 dark:bg-gray-800 text-slate-600 dark:text-slate-400';
                          return (
                            <td key={m.key} className="py-1.5 px-1 text-center">
                              <span className={`inline-block w-9 py-0.5 rounded text-[10px] ${cls}`}>
                                {party === 'Seller' ? 'S' : party === 'Shared' ? 'S/B' : 'B'}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SUB-VIEW 4: DEMURRAGE, DETENTION & PORT FREE-TIME RISK CALCULATOR   */}
      {/* =================================================================== */}
      {subView === 'demurrage' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-gray-800">
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Demurrage, Detention & Port Free-Time Risk Calculator</span>
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Model tiered daily port storage (Demurrage) and container return (Detention) exposure before booking arrival.
              </p>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded border ${
                ddResult.riskLevel === 'Low'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : ddResult.riskLevel === 'Elevated'
                    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
            >
              {ddResult.riskLevel} D&D Risk
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Port Region Tariff
              </label>
              <select
                value={ddInput.portRegion}
                onChange={(e) =>
                  setDdInput((d) => ({
                    ...d,
                    portRegion: e.target.value as DemurrageDetentionInput['portRegion'],
                  }))
                }
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                {PORT_REGION_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Carrier
              </label>
              <select
                value={ddInput.carrier}
                onChange={(e) => setDdInput((d) => ({ ...d, carrier: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
              >
                {['Maersk', 'MSC', 'CMA CGM', 'Hapag-Lloyd', 'COSCO'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Equipment & Containers
              </label>
              <div className="flex gap-1.5">
                <select
                  value={ddInput.equipmentType}
                  onChange={(e) =>
                    setDdInput((d) => ({
                      ...d,
                      equipmentType: e.target.value as SqliteEquipmentType,
                    }))
                  }
                  className="w-24 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100"
                >
                  <option value="20DC">20'DC</option>
                  <option value="40DC">40'DC</option>
                  <option value="40HC">40'HC</option>
                  <option value="LCL">LCL</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={ddInput.containerCount}
                  onChange={(e) =>
                    setDdInput((d) => ({ ...d, containerCount: Math.max(1, Number(e.target.value) || 1) }))
                  }
                  className="flex-1 px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Dem. Free (d)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={ddInput.demurrageFreeDays}
                  onChange={(e) =>
                    setDdInput((d) => ({ ...d, demurrageFreeDays: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                  Det. Free (d)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={ddInput.detentionFreeDays}
                  onChange={(e) =>
                    setDdInput((d) => ({ ...d, detentionFreeDays: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-gray-700 dark:text-gray-300">
                  Port Dwell Days (Discharge → Gate-Out)
                </span>
                <span className="font-bold tabular-nums text-gray-900 dark:text-white">
                  {ddInput.actualPortDwellDays}d ({ddResult.chargeableDemurrageDays}d chargeable)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                value={ddInput.actualPortDwellDays}
                onChange={(e) =>
                  setDdInput((d) => ({ ...d, actualPortDwellDays: Number(e.target.value) }))
                }
                className="w-full accent-indigo-600"
              />
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 tabular-nums">
                Tiered tariff: Day 1–4 ${ddResult.tierRatesDemurrage[0]}/d · Day 5–9 ${ddResult.tierRatesDemurrage[1]}/d · Day 10+ ${ddResult.tierRatesDemurrage[2]}/d
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-gray-700 dark:text-gray-300">
                  Equipment Outside Port (Gate-Out → Empty Return)
                </span>
                <span className="font-bold tabular-nums text-gray-900 dark:text-white">
                  {ddInput.actualEquipmentOutDays}d ({ddResult.chargeableDetentionDays}d chargeable)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25}
                value={ddInput.actualEquipmentOutDays}
                onChange={(e) =>
                  setDdInput((d) => ({ ...d, actualEquipmentOutDays: Number(e.target.value) }))
                }
                className="w-full accent-indigo-600"
              />
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 tabular-nums">
                Tiered tariff: Day 1–4 ${ddResult.tierRatesDetention[0]}/d · Day 5–9 ${ddResult.tierRatesDetention[1]}/d · Day 10+ ${ddResult.tierRatesDetention[2]}/d
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 border border-gray-200 dark:border-gray-800 rounded-md divide-y md:divide-y-0 md:divide-x divide-gray-200 dark:divide-gray-800">
            <div className="p-3.5">
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                Demurrage Exposure
              </div>
              <div className="text-lg font-bold text-gray-900 dark:text-white tabular-nums mt-0.5">
                {fmtUsd(ddResult.demurrageUsd)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                Detention Exposure
              </div>
              <div className="text-lg font-bold text-gray-900 dark:text-white tabular-nums mt-0.5">
                {fmtUsd(ddResult.detentionUsd)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                Total D&D Exposure ({ddInput.containerCount}× {ddInput.equipmentType})
              </div>
              <div className="text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
                {fmtUsd(ddResult.totalExposureUsd)}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-md bg-slate-50 dark:bg-gray-950/60 border border-gray-200 dark:border-gray-800 text-xs text-gray-700 dark:text-gray-300 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>{ddResult.mitigationTip}</span>
          </div>
        </div>
      )}

      {selectedOption && (
        <CustomerPortalPreviewModal
          isOpen={isPortalOpen}
          onClose={() => setIsPortalOpen(false)}
          quoteRef={request.quoteRef}
          customerName={request.customerName}
          tradeLane={request.tradeLane}
          carrier={selectedOption.carrier}
          equipmentType={request.equipmentType}
          incoterm={request.incoterm}
          transitDays={selectedOption.transitDays}
          sellTotalFormatted={fmtMoney(selectedOption.sellTotalUsd)}
          validityDays={request.validityDays}
        />
      )}

      <QuoteScenarioComparisonModal
        isOpen={isCompareOpen}
        onClose={() => setIsCompareOpen(false)}
        defaultLane={request.tradeLane}
      />
    </div>
  );
};

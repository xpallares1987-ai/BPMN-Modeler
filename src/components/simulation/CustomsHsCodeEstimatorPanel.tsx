import React, { useMemo, useState } from 'react';
import { Calculator, Globe, Info, Search, ShieldCheck } from 'lucide-react';
import {
  DESTINATION_TAX_PRESETS,
  HS_TARIFF_PRESETS,
  calculateCustomsAndVat,
  type FreightTransportMode,
} from '../../lib/multiModeCustomsCalculator';

function fmtUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export const CustomsHsCodeEstimatorPanel: React.FC = () => {
  const [search, setSearch] = useState('');
  const [selectedHsCode, setSelectedHsCode] = useState(HS_TARIFF_PRESETS[0].code);
  const [customDutyPct, setCustomDutyPct] = useState<number>(HS_TARIFF_PRESETS[0].defaultDutyRatePercent);
  const [destinationId, setDestinationId] = useState(DESTINATION_TAX_PRESETS[0].id);
  const [transportMode, setTransportMode] = useState<FreightTransportMode>('fcl');
  const [commercialInvoiceUsd, setCommercialInvoiceUsd] = useState(125000);
  const [freightCostUsd, setFreightCostUsd] = useState(4100);
  const [insuranceCostUsd, setInsuranceCostUsd] = useState(380);
  const [brokerageUsd, setBrokerageUsd] = useState(DESTINATION_TAX_PRESETS[0].defaultBrokerageUsd);

  const selectedHs = useMemo(
    () => HS_TARIFF_PRESETS.find((h) => h.code === selectedHsCode) || HS_TARIFF_PRESETS[0],
    [selectedHsCode]
  );

  const selectedDest = useMemo(
    () => DESTINATION_TAX_PRESETS.find((d) => d.id === destinationId) || DESTINATION_TAX_PRESETS[0],
    [destinationId]
  );

  const filteredCodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return HS_TARIFF_PRESETS;
    return HS_TARIFF_PRESETS.filter(
      (h) =>
        h.code.toLowerCase().includes(q) ||
        h.description.toLowerCase().includes(q) ||
        h.category.toLowerCase().includes(q)
    );
  }, [search]);

  const breakdown = useMemo(
    () =>
      calculateCustomsAndVat({
        enabled: true,
        hsCode: selectedHs.code,
        hsDescription: selectedHs.description,
        commercialInvoiceUsd,
        dutyRatePercent: customDutyPct,
        vatRatePercent: selectedDest.vatRatePercent,
        destinationTaxPresetId: selectedDest.id,
        customsBrokerageUsd: brokerageUsd,
        freightCostUsd,
        insuranceCostUsd,
        transportMode,
      }),
    [
      selectedHs,
      commercialInvoiceUsd,
      customDutyPct,
      selectedDest,
      brokerageUsd,
      freightCostUsd,
      insuranceCostUsd,
      transportMode,
    ]
  );

  const handleSelectHs = (code: string) => {
    const preset = HS_TARIFF_PRESETS.find((h) => h.code === code);
    if (!preset) return;
    setSelectedHsCode(preset.code);
    setCustomDutyPct(preset.defaultDutyRatePercent);
  };

  const handleSelectDestination = (id: string) => {
    const preset = DESTINATION_TAX_PRESETS.find((d) => d.id === id);
    if (!preset) return;
    setDestinationId(preset.id);
    setBrokerageUsd(preset.defaultBrokerageUsd);
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Customs HS-Code Lookup &amp; Landed Duty Estimator</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Search common ocean tariff codes and calculate WTO CIF/FOB customs duty, US MPF/HMF, and import VAT.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold px-2.5 py-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300">
          <span>HS {selectedHs.code}</span>
          <span>·</span>
          <span>{customDutyPct.toFixed(1)}% duty</span>
        </div>
      </div>

      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Searchable HS Table */}
        <div className="lg:col-span-5 space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search HS code, category, or commodity..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCodes.map((hs) => {
              const active = hs.code === selectedHsCode;
              return (
                <button
                  key={hs.code}
                  type="button"
                  onClick={() => handleSelectHs(hs.code)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{hs.code}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {hs.category}
                      </span>
                      {hs.isHazmat && (
                        <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">DG</span>
                      )}
                      {hs.isColdChain && (
                        <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">Reefer</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{hs.description}</div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                    {hs.defaultDutyRatePercent.toFixed(1)}%
                  </span>
                </button>
              );
            })}
            {filteredCodes.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No tariff presets match &ldquo;{search}&rdquo;.
              </div>
            )}
          </div>
        </div>

        {/* Right: Valuation Inputs & Breakdown */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1 flex items-center gap-1">
                <Globe className="w-3 h-3" /> Destination Customs Regime
              </label>
              <select
                value={destinationId}
                onChange={(e) => handleSelectDestination(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {DESTINATION_TAX_PRESETS.map((dest) => (
                  <option key={dest.id} value={dest.id}>{dest.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Transport Mode
              </label>
              <select
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value as FreightTransportMode)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="fcl">Ocean FCL</option>
                <option value="lcl">Ocean LCL</option>
                <option value="air">Air Freight</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Invoice (USD)
              </label>
              <input
                type="number"
                min={0}
                value={commercialInvoiceUsd}
                onChange={(e) => setCommercialInvoiceUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Freight (USD)
              </label>
              <input
                type="number"
                min={0}
                value={freightCostUsd}
                onChange={(e) => setFreightCostUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Duty Rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.1}
                value={customDutyPct}
                onChange={(e) => setCustomDutyPct(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Insurance (USD)
              </label>
              <input
                type="number"
                min={0}
                value={insuranceCostUsd}
                onChange={(e) => setInsuranceCostUsd(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Landed Duty &amp; Tax Breakdown
              </span>
              <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                Eff. Rate: {breakdown.effectiveTaxRateOnCargoPercent.toFixed(2)}%
              </span>
            </div>
            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">CIF Base</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">{fmtUsd(breakdown.cifValuationBaseUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Import Duty</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">{fmtUsd(breakdown.customsDutyUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Import VAT ({selectedDest.vatRatePercent}%)</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">{fmtUsd(breakdown.importVatUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">MPF / HMF Fees</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">{fmtUsd(breakdown.mpfUsd + breakdown.hmfUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Brokerage</div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">{fmtUsd(breakdown.customsBrokerageUsd)}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-sky-700 dark:text-sky-400 font-semibold">Total Duty &amp; Tax</div>
                <div className="font-mono font-bold text-base text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">{fmtUsd(breakdown.totalCustomsAndTaxUsd)}</div>
              </div>
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 space-y-1">
              {breakdown.notes.map((n, i) => (
                <div key={i} className="text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

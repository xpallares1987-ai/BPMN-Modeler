import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import {
  exportEdiPayload,
  type EdiBookingPayload,
  type EdiExportFormat,
} from '../../lib/ediXmlExporter';
import type { SqliteShipmentRow } from '../../lib/sqlitePersistence';

interface EdiXmlExporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialShipment?: SqliteShipmentRow | null;
}

function splitTradeLane(tradeLane: string): { pol: string; pod: string } {
  const parts = tradeLane.split(/→|->|-/).map((p) => p.trim()).filter(Boolean);
  return {
    pol: (parts[0] || 'CNSHA').slice(0, 5).toUpperCase(),
    pod: (parts[1] || 'NLRTM').slice(0, 5).toUpperCase(),
  };
}

function buildPayloadFromShipment(shipment?: SqliteShipmentRow | null): EdiBookingPayload {
  const { pol, pod } = splitTradeLane(shipment?.trade_lane || 'CNSHA → NLRTM');
  return {
    bookingRef: shipment?.booking_ref || 'BK-2026-0412',
    quoteRef: shipment?.quote_ref || 'QT-2026-0198',
    customerName: shipment?.customer_name || 'Nordic Retail Group',
    shipperName: 'Apex Manufacturing Co.',
    consigneeName: shipment?.customer_name || 'Nordic Retail Group',
    carrier: shipment?.carrier || 'Maersk',
    tradeLane: shipment?.trade_lane || 'CNSHA → NLRTM',
    polCode: pol,
    podCode: pod,
    equipmentType: shipment?.equipment_type || '40HC',
    containerCount: shipment?.container_count || 1,
    incoterm: shipment?.incoterm || 'FOB',
    etdIso: shipment?.etd || new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10),
    etaIso: shipment?.eta || new Date(Date.now() + 36 * 86_400_000).toISOString().slice(0, 10),
    grossWeightKg: (shipment?.container_count || 1) * 18400,
    volumeCbm: (shipment?.container_count || 1) * 58,
    commodityDescription: 'Consumer Electronics & Accessories',
    hsCode: '851762',
    isHazmat: false,
  };
}

const FORMAT_TABS: Array<{ id: EdiExportFormat; label: string; hint: string }> = [
  { id: 'edifact-iftmbf', label: 'EDIFACT IFTMBF', hint: 'Firm Booking' },
  { id: 'edifact-iftmcs', label: 'EDIFACT IFTMCS', hint: 'Shipping Instruction' },
  { id: 'xml-booking', label: 'XML Booking v2.0', hint: 'Structured XML' },
];

export default function EdiXmlExporterModal({
  isOpen,
  onClose,
  initialShipment,
}: EdiXmlExporterModalProps) {
  const [format, setFormat] = useState<EdiExportFormat>('edifact-iftmbf');
  const [payload, setPayload] = useState<EdiBookingPayload>(() =>
    buildPayloadFromShipment(initialShipment)
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPayload(buildPayloadFromShipment(initialShipment));
      setCopied(false);
    }
  }, [initialShipment, isOpen]);

  const exported = useMemo(() => exportEdiPayload(payload, format), [format, payload]);

  if (!isOpen) return null;

  const updateField = <K extends keyof EdiBookingPayload>(key: K, value: EdiBookingPayload[K]) => {
    setPayload((prev) => ({ ...prev, [key]: value }));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exported.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.warn('[EdiXmlExporterModal] Clipboard write failed:', err);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([exported.content], { type: exported.mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exported.filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-violet-100 dark:bg-violet-950/70 text-violet-600 dark:text-violet-400">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                EDI &amp; XML Booking / Shipping Instruction Exporter
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Strict delimiter escaping for UN/EDIFACT IFTMBF, IFTMCS, and XML v2.0 payloads.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close EDI/XML exporter"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Editable Fields */}
          <div className="lg:col-span-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Booking &amp; Cargo Details
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Booking Ref</span>
                <input
                  type="text"
                  value={payload.bookingRef}
                  onChange={(e) => updateField('bookingRef', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Carrier</span>
                <input
                  type="text"
                  value={payload.carrier}
                  onChange={(e) => updateField('carrier', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Shipper</span>
                <input
                  type="text"
                  value={payload.shipperName}
                  onChange={(e) => updateField('shipperName', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Consignee</span>
                <input
                  type="text"
                  value={payload.consigneeName}
                  onChange={(e) => updateField('consigneeName', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">POL (UN/LOCODE)</span>
                <input
                  type="text"
                  value={payload.polCode}
                  onChange={(e) => updateField('polCode', e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">POD (UN/LOCODE)</span>
                <input
                  type="text"
                  value={payload.podCode}
                  onChange={(e) => updateField('podCode', e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">ETD</span>
                <input
                  type="date"
                  value={payload.etdIso}
                  onChange={(e) => updateField('etdIso', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">ETA</span>
                <input
                  type="date"
                  value={payload.etaIso}
                  onChange={(e) => updateField('etaIso', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Equipment</span>
                <input
                  type="text"
                  value={payload.equipmentType}
                  onChange={(e) => updateField('equipmentType', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Units / Qty</span>
                <input
                  type="number"
                  min={1}
                  value={payload.containerCount}
                  onChange={(e) => updateField('containerCount', Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Gross Weight (kg)</span>
                <input
                  type="number"
                  min={0}
                  value={payload.grossWeightKg}
                  onChange={(e) => updateField('grossWeightKg', Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Volume (CBM)</span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={payload.volumeCbm}
                  onChange={(e) => updateField('volumeCbm', Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1 col-span-2">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Commodity Description</span>
                <input
                  type="text"
                  value={payload.commodityDescription}
                  onChange={(e) => updateField('commodityDescription', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">HS Code</span>
                <input
                  type="text"
                  value={payload.hsCode || ''}
                  onChange={(e) => updateField('hsCode', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(payload.isHazmat)}
                  onChange={(e) => updateField('isHazmat', e.target.checked)}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span>Dangerous Goods (DGS)</span>
              </label>
            </div>
          </div>

          {/* Live Message Preview */}
          <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
            <div className="flex flex-wrap gap-1.5">
              {FORMAT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormat(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    format === tab.id
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                  <span className="ml-1.5 text-[10px] opacity-80">{tab.hint}</span>
                </button>
              ))}
            </div>

            <pre className="flex-1 min-h-[260px] max-h-[420px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-emerald-300 p-4 text-[11px] leading-relaxed font-mono whitespace-pre-wrap break-all">
              {exported.content}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono">{exported.filename}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

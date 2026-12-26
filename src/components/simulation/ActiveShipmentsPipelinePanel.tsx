import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createSecureNumericCode } from '../../lib/idUtils';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  Plus,
  Ship,
  Trash2,
  X,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import {
  deleteShipmentFromSqlite,
  listShipmentsFromSqlite,
  seedDemoShipmentsToSqlite,
  upsertShipmentToSqlite,
  type ShipmentStage,
  type ShipmentStatus,
  type SqliteEquipmentType,
  type SqliteShipmentRow,
} from '../../lib/sqlitePersistence';
import { TRADE_LANE_OPTIONS } from '../../lib/freightQuoteEngine';

const STAGES: ShipmentStage[] = [
  'Booked',
  'Gate-In & VGM',
  'Export Customs',
  'On Water',
  'Port Arrival',
  'Import Customs',
  'Delivered',
];

function computeMilestoneAlerts(s: SqliteShipmentRow): string[] {
  const alerts: string[] = [];
  const todayMs = Date.now();
  if (s.current_stage === 'Booked' || s.current_stage === 'Gate-In & VGM') {
    if (s.vgm_cutoff) {
      const diffDays = Math.ceil((new Date(s.vgm_cutoff).getTime() - todayMs) / 86400000);
      if (diffDays <= 2 && diffDays >= -1) {
        alerts.push(diffDays <= 0 ? 'VGM cutoff due today/overdue' : `VGM cutoff in ${diffDays}d`);
      }
    }
    if (s.si_cutoff) {
      const diffDays = Math.ceil((new Date(s.si_cutoff).getTime() - todayMs) / 86400000);
      if (diffDays <= 2 && diffDays >= -1) {
        alerts.push(diffDays <= 0 ? 'SI cutoff due today/overdue' : `SI cutoff in ${diffDays}d`);
      }
    }
  }
  if (s.days_at_port > s.free_time_days) {
    const over = s.days_at_port - s.free_time_days;
    alerts.push(`Demurrage: +${over}d over free time ($${s.demurrage_risk_usd.toLocaleString()})`);
  } else if (
    (s.current_stage === 'Port Arrival' || s.current_stage === 'Import Customs') &&
    s.free_time_days - s.days_at_port <= 1
  ) {
    alerts.push('Port free time expires within 24h');
  }
  return alerts;
}

interface ActiveShipmentsPipelinePanelProps {
  onExportEdi?: (shipment: SqliteShipmentRow) => void;
}

export const ActiveShipmentsPipelinePanel: React.FC<ActiveShipmentsPipelinePanelProps> = ({
  onExportEdi,
}) => {
  const [shipments, setShipments] = useState<SqliteShipmentRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [showAddForm, setShowAddForm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const isoOffset = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

  const [newBooking, setNewBooking] = useState({
    bookingRef: `BKG-MAEU-${createSecureNumericCode(5)}`,
    customerName: 'Mediterranean Tech Imports S.A.',
    carrier: 'Maersk',
    tradeLane: 'CNSHA → ESBCN',
    equipmentType: '40HC' as SqliteEquipmentType,
    containerCount: 2,
    incoterm: 'CIF',
    etd: isoOffset(4),
    eta: isoOffset(35),
    vgmCutoff: isoOffset(1),
    siCutoff: isoOffset(2),
    freeTimeDays: 5,
    notes: '',
  });

  const refresh = useCallback(async () => {
    try {
      const rows = await listShipmentsFromSqlite(100);
      setShipments(rows);
    } catch {
      // ignore initial boot race
    }
  }, []);

  useEffect(() => {
    void refresh();
    const handler = () => void refresh();
    window.addEventListener('sqlite-data-updated', handler);
    return () => window.removeEventListener('sqlite-data-updated', handler);
  }, [refresh]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 3500);
  };

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return shipments;
    return shipments.filter((s) => s.status === statusFilter);
  }, [shipments, statusFilter]);

  const summary = useMemo(() => {
    const active = shipments.filter((s) => s.current_stage !== 'Delivered');
    const alertsCount = shipments.reduce((acc, s) => acc + computeMilestoneAlerts(s).length, 0);
    const totalDemurrage = shipments.reduce((acc, s) => acc + (s.demurrage_risk_usd || 0), 0);
    const totalContainers = active.reduce((acc, s) => acc + (s.container_count || 1), 0);
    return {
      total: shipments.length,
      activeCount: active.length,
      alertsCount,
      totalDemurrage,
      totalContainers,
    };
  }, [shipments]);

  const handleSeedDemo = async () => {
    const count = await seedDemoShipmentsToSqlite();
    await refresh();
    notify(`Loaded ${count} realistic active bookings into SQLite pipeline.`);
  };

  const handleAddShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    await upsertShipmentToSqlite({
      bookingRef: newBooking.bookingRef.trim() || `BKG-${Date.now().toString().slice(-5)}`,
      customerName: newBooking.customerName.trim() || 'Valued Shipper',
      carrier: newBooking.carrier,
      tradeLane: newBooking.tradeLane,
      equipmentType: newBooking.equipmentType,
      containerCount: Math.max(1, newBooking.containerCount),
      incoterm: newBooking.incoterm,
      currentStage: 'Booked',
      etd: newBooking.etd,
      eta: newBooking.eta,
      vgmCutoff: newBooking.vgmCutoff,
      siCutoff: newBooking.siCutoff,
      freeTimeDays: newBooking.freeTimeDays,
      daysAtPort: 0,
      demurrageRiskUsd: 0,
      status: 'On Track',
      notes: newBooking.notes,
    });
    setShowAddForm(false);
    setNewBooking((prev) => ({
      ...prev,
      bookingRef: `BKG-MAEU-${createSecureNumericCode(5)}`,
      notes: '',
    }));
    await refresh();
    notify('Saved new shipment booking to local SQLite.');
  };

  const handleAdvanceStage = async (s: SqliteShipmentRow) => {
    const idx = STAGES.indexOf(s.current_stage);
    if (idx < 0 || idx >= STAGES.length - 1) return;
    const nextStage = STAGES[idx + 1];
    const nextStatus: ShipmentStatus =
      nextStage === 'Delivered'
        ? 'Delivered'
        : s.days_at_port > s.free_time_days
          ? 'Action Required'
          : 'On Track';
    await upsertShipmentToSqlite({
      id: s.id,
      bookingRef: s.booking_ref,
      customerName: s.customer_name,
      carrier: s.carrier,
      tradeLane: s.trade_lane,
      equipmentType: s.equipment_type,
      containerCount: s.container_count,
      incoterm: s.incoterm,
      currentStage: nextStage,
      etd: s.etd,
      eta: s.eta,
      vgmCutoff: s.vgm_cutoff,
      siCutoff: s.si_cutoff,
      freeTimeDays: s.free_time_days,
      daysAtPort: nextStage === 'Delivered' ? s.days_at_port : s.days_at_port,
      demurrageRiskUsd: nextStage === 'Delivered' ? 0 : s.demurrage_risk_usd,
      status: nextStatus,
      quoteRef: s.quote_ref,
      notes: s.notes,
    });
    await refresh();
    notify(`Advanced ${s.booking_ref} to ${nextStage}.`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Booking Ref',
      'Customer',
      'Carrier',
      'Trade Lane',
      'Equipment',
      'Units',
      'Incoterm',
      'Stage',
      'Status',
      'ETD',
      'ETA',
      'VGM Cutoff',
      'Free Days',
      'Days at Port',
      'Demurrage USD',
    ];
    const rows = filtered.map((s) => [
      s.booking_ref,
      s.customer_name,
      s.carrier,
      s.trade_lane,
      s.equipment_type,
      s.container_count,
      s.incoterm,
      s.current_stage,
      s.status,
      s.etd,
      s.eta,
      s.vgm_cutoff,
      s.free_time_days,
      s.days_at_port,
      s.demurrage_risk_usd,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `active-shipments-${new Date().toISOString().slice(0, 10)}.csv`);
    notify(`Exported ${filtered.length} shipments to CSV.`);
  };

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-gray-200 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Ship className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Active Shipments Pipeline & Milestone Alerts (SQLite)</span>
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Track live bookings, VGM/SI cutoffs, port free-time countdowns, and BPMN milestone stages locally in SQLite WASM.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {shipments.length === 0 && (
            <button
              type="button"
              onClick={handleSeedDemo}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100"
            >
              Load 4 Demo Shipments
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 flex items-center gap-1.5"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAddForm ? 'Close Form' : 'New Booking'}</span>
          </button>
          {shipments.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1.5 rounded-md text-xs font-semibold border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-gray-200 dark:border-gray-800 divide-y lg:divide-y-0 lg:divide-x divide-gray-200 dark:divide-gray-800 bg-slate-50/50 dark:bg-gray-950/40">
        <div className="p-3">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">Active Bookings</div>
          <div className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{summary.activeCount}</div>
        </div>
        <div className="p-3">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">Units in Transit</div>
          <div className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{summary.totalContainers}</div>
        </div>
        <div className="p-3">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">Active Milestone Alerts</div>
          <div className={`text-lg font-bold tabular-nums ${summary.alertsCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {summary.alertsCount}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">Accrued Demurrage Risk</div>
          <div className={`text-lg font-bold tabular-nums ${summary.totalDemurrage > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-gray-900 dark:text-white'}`}>
            ${summary.totalDemurrage.toLocaleString()}
          </div>
        </div>
      </div>

      {toast && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Inline New Shipment Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddShipment}
          className="p-4 border-b border-gray-200 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-950/50 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Booking Ref</label>
              <input
                type="text"
                required
                value={newBooking.bookingRef}
                onChange={(e) => setNewBooking((b) => ({ ...b, bookingRef: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Customer</label>
              <input
                type="text"
                required
                value={newBooking.customerName}
                onChange={(e) => setNewBooking((b) => ({ ...b, customerName: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Carrier</label>
              <select
                value={newBooking.carrier}
                onChange={(e) => setNewBooking((b) => ({ ...b, carrier: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              >
                {['Maersk', 'MSC', 'CMA CGM', 'Hapag-Lloyd', 'COSCO'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Trade Lane</label>
              <select
                value={newBooking.tradeLane}
                onChange={(e) => setNewBooking((b) => ({ ...b, tradeLane: e.target.value }))}
                className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              >
                {TRADE_LANE_OPTIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1">Equip.</label>
                <select
                  value={newBooking.equipmentType}
                  onChange={(e) => setNewBooking((b) => ({ ...b, equipmentType: e.target.value as SqliteEquipmentType }))}
                  className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
                >
                  <option value="20DC">20DC</option>
                  <option value="40DC">40DC</option>
                  <option value="40HC">40HC</option>
                  <option value="LCL">LCL</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1">Units</label>
                <input
                  type="number"
                  min={1}
                  value={newBooking.containerCount}
                  onChange={(e) => setNewBooking((b) => ({ ...b, containerCount: Math.max(1, Number(e.target.value) || 1) }))}
                  className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">ETD</label>
              <input
                type="date"
                value={newBooking.etd}
                onChange={(e) => setNewBooking((b) => ({ ...b, etd: e.target.value }))}
                className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">ETA</label>
              <input
                type="date"
                value={newBooking.eta}
                onChange={(e) => setNewBooking((b) => ({ ...b, eta: e.target.value }))}
                className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">VGM Cutoff</label>
              <input
                type="date"
                value={newBooking.vgmCutoff}
                onChange={(e) => setNewBooking((b) => ({ ...b, vgmCutoff: e.target.value }))}
                className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-gray-500 mb-1">Free Time (Days)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={newBooking.freeTimeDays}
                onChange={(e) => setNewBooking((b) => ({ ...b, freeTimeDays: Math.max(1, Number(e.target.value) || 5) }))}
                className="w-full px-2 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Save Booking to SQLite
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Bar */}
      <div className="px-4 py-2.5 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-2">
        {(['ALL', 'Action Required', 'At Risk', 'On Track', 'Delivered'] as const).map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800'
              }`}
            >
              {st === 'ALL' ? `All (${shipments.length})` : st}
            </button>
          );
        })}
      </div>

      {/* Shipments List */}
      {filtered.length === 0 ? (
        <div className="p-8 text-center text-xs text-gray-500 dark:text-gray-400">
          No bookings match this filter. Click <strong>Load 4 Demo Shipments</strong>, add a new booking, or convert a quote from <strong>Quotes & Rates</strong>.
        </div>
      ) : (
        <div className="divide-y divide-gray-200 dark:divide-gray-800">
          {filtered.map((s) => {
            const stageIdx = Math.max(0, STAGES.indexOf(s.current_stage));
            const alerts = computeMilestoneAlerts(s);
            const statusTone =
              s.status === 'Action Required'
                ? 'text-rose-700 dark:text-rose-400'
                : s.status === 'At Risk'
                  ? 'text-amber-700 dark:text-amber-400'
                  : s.status === 'Delivered'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-indigo-700 dark:text-indigo-400';

            return (
              <div key={s.id} className="p-4 space-y-2.5 hover:bg-slate-50/50 dark:hover:bg-gray-800/30 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-gray-900 dark:text-white">
                        {s.booking_ref}
                      </span>
                      <span className="text-gray-400">·</span>
                      <span className="font-semibold text-gray-800 dark:text-gray-200">
                        {s.customer_name}
                      </span>
                      <span className="text-gray-400">·</span>
                      <span className={`font-bold ${statusTone}`}>{s.status}</span>
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
                      {s.carrier} · {s.trade_lane} · {s.container_count}× {s.equipment_type} · {s.incoterm} · ETD {s.etd} → ETA {s.eta} · Free time {s.days_at_port}/{s.free_time_days}d
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {stageIdx < STAGES.length - 1 && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStage(s)}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 flex items-center gap-1"
                      >
                        <span>Advance to {STAGES[stageIdx + 1]}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    {onExportEdi && (
                      <button
                        type="button"
                        onClick={() => onExportEdi(s)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors cursor-pointer"
                        title="Export UN/EDIFACT or XML booking instruction"
                      >
                        <FileCode2 className="w-3 h-3" />
                        EDI
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteShipmentFromSqlite(s.id);
                        await refresh();
                      }}
                      className="p-1 text-gray-400 hover:text-rose-600 transition-colors"
                      title="Delete shipment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Stage Progression Rail */}
                <div className="overflow-x-auto pb-1">
                <div className="grid grid-cols-7 gap-1 min-w-[440px]">
                  {STAGES.map((stage, i) => {
                    const done = i <= stageIdx;
                    const current = i === stageIdx;
                    return (
                      <div key={stage} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full ${
                            done
                              ? current
                                ? 'bg-indigo-600 dark:bg-indigo-400'
                                : 'bg-emerald-500 dark:bg-emerald-400'
                              : 'bg-gray-200 dark:bg-gray-800'
                          }`}
                        />
                        <div
                          className={`text-[10px] truncate ${
                            current
                              ? 'font-bold text-indigo-700 dark:text-indigo-300'
                              : done
                                ? 'text-gray-600 dark:text-gray-400'
                                : 'text-gray-400 dark:text-gray-600'
                          }`}
                        >
                          {stage}
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>

                {/* Alerts & Notes */}
                {(alerts.length > 0 || s.notes) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    {alerts.map((alert) => (
                      <span
                        key={alert}
                        className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400"
                      >
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        {alert}
                      </span>
                    ))}
                    {s.notes && (
                      <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
                        <Clock className="w-3 h-3 shrink-0" />
                        {s.notes}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

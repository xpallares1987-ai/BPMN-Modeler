import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Minus,
  Ship,
  AlertTriangle,
} from 'lucide-react';
import {
  generateVesselSailings,
  getDaysUntilIsoDate,
  getPortCongestionSnapshots,
  type CongestionLevel,
  type PortCongestionSnapshot,
  type VesselSailing,
} from '../../lib/vesselScheduleEngine';
import { formatLocalizedDate } from '../../lib/localeFormatter';

const CONGESTION_BADGE_CLASSES: Record<CongestionLevel, string> = {
  Low: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  Moderate: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  High: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  Severe: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
};

export default function VesselScheduleCalendarPanel() {
  const ports = useMemo<PortCongestionSnapshot[]>(() => getPortCongestionSnapshots(), []);
  const sailings = useMemo<VesselSailing[]>(() => generateVesselSailings(), []);

  const [regionFilter, setRegionFilter] = useState<string>('ALL');
  const [laneFilter, setLaneFilter] = useState<string>('ALL');
  const [selectedSailing, setSelectedSailing] = useState<VesselSailing | null>(sailings[0] ?? null);

  const uniqueLanes = useMemo(
    () => Array.from(new Set(sailings.map((s) => s.laneCode))),
    [sailings]
  );

  const filteredPorts = useMemo(
    () => (regionFilter === 'ALL' ? ports : ports.filter((p) => p.region === regionFilter)),
    [ports, regionFilter]
  );

  const groupedSailings = useMemo(() => {
    const filtered =
      laneFilter === 'ALL' ? sailings : sailings.filter((s) => s.laneCode === laneFilter);
    const map = new Map<string, VesselSailing[]>();
    for (const s of filtered) {
      const existing = map.get(s.weekLabel) ?? [];
      existing.push(s);
      map.set(s.weekLabel, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [laneFilter, sailings]);

  const highCongestionCount = useMemo(
    () => ports.filter((p) => p.congestionLevel === 'High' || p.congestionLevel === 'Severe').length,
    [ports]
  );

  const blankSailingCount = useMemo(
    () => sailings.filter((s) => s.isBlankSailing).length,
    [sailings]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-sky-500" />
            <span>Vessel Schedule &amp; Port Congestion Calendar</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Monitor rolling weekly sailings, SI/VGM cutoffs, blank sailings, and terminal berth delays.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-semibold">
            {highCongestionCount} congested hubs
          </span>
          <span className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
            {blankSailingCount} blank sailing{blankSailingCount === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Port Congestion Index Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Anchor className="w-3.5 h-3.5 text-sky-500" />
            Global Port Congestion Index
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'Asia', 'Europe', 'Mediterranean', 'North America'].map((region) => (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  regionFilter === region
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {region === 'ALL' ? 'All Regions' : region}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {filteredPorts.map((port) => (
            <div
              key={port.portCode}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{port.portName}</div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {port.portCode} · {port.region}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${CONGESTION_BADGE_CLASSES[port.congestionLevel]}`}
                >
                  {port.congestionLevel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Berth Wait</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {port.avgBerthWaitHours}h
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Waiting Ships</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {port.waitingVessels}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-500 dark:text-slate-400">Yard Utilization</span>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-0.5">
                    {port.yardUtilizationPct}%
                    {port.trend === 'Worsening' && <ArrowUpRight className="w-3 h-3 text-rose-500" />}
                    {port.trend === 'Improving' && <ArrowDownRight className="w-3 h-3 text-emerald-500" />}
                    {port.trend === 'Stable' && <Minus className="w-3 h-3 text-slate-400" />}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      port.yardUtilizationPct >= 85
                        ? 'bg-rose-500'
                        : port.yardUtilizationPct >= 75
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, port.yardUtilizationPct)}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Sailing Calendar Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setLaneFilter('ALL')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
            laneFilter === 'ALL'
              ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-500'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          All Lanes ({sailings.length})
        </button>
        {uniqueLanes.map((lane) => (
          <button
            key={lane}
            type="button"
            onClick={() => setLaneFilter(lane)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
              laneFilter === lane
                ? 'bg-slate-900 dark:bg-sky-600 text-white border-slate-900 dark:border-sky-500'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            {lane}
          </button>
        ))}
      </div>

      {/* Rolling Weekly Calendar + Detail Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          {groupedSailings.map(([weekLabel, list]) => (
            <div
              key={weekLabel}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Departure Window {weekLabel}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {list.length} sailing{list.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {list.map((s) => {
                  const selected = selectedSailing?.id === s.id;
                  const daysToSi = getDaysUntilIsoDate(s.siCutoffIso);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSailing(s)}
                      className={`w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-sky-50/70 dark:bg-sky-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Ship className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {s.vesselName} ({s.voyageCode})
                          </span>
                          {s.isBlankSailing && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center gap-1">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              BLANK
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {s.carrier} · {s.serviceLoop} · {s.laneCode}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] shrink-0">
                        <div>
                          <div className="text-slate-400 text-[10px]">SI Cutoff</div>
                          <div
                            className={`font-mono font-semibold ${
                              daysToSi <= 1
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {formatLocalizedDate(s.siCutoffIso)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">ETD → ETA</div>
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {formatLocalizedDate(s.etdIso)} → {formatLocalizedDate(s.etaIso)}
                          </div>
                        </div>
                        <div className="w-16">
                          <div className="text-slate-400 text-[10px]">Space</div>
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {s.isBlankSailing ? '—' : `${s.spaceUtilizationPct}%`}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Selected Sailing Detail Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 h-fit space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Selected Sailing Details
          </h3>
          {selectedSailing ? (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {selectedSailing.vesselName}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {selectedSailing.carrier} · Loop {selectedSailing.serviceLoop} · Voyage {selectedSailing.voyageCode}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">POL → POD</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {selectedSailing.polCode} → {selectedSailing.podCode}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Transit</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {selectedSailing.transitDays} days
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">SI Cutoff</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatLocalizedDate(selectedSailing.siCutoffIso)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">VGM Cutoff</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatLocalizedDate(selectedSailing.vgmCutoffIso)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">ETD</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatLocalizedDate(selectedSailing.etdIso)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500 dark:text-slate-400">ETA</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatLocalizedDate(selectedSailing.etaIso)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">Vessel Space Allocation</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {selectedSailing.isBlankSailing ? 'Cancelled' : `${selectedSailing.spaceUtilizationPct}%`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      selectedSailing.isBlankSailing
                        ? 'bg-rose-500'
                        : selectedSailing.spaceUtilizationPct >= 90
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                    }`}
                    style={{
                      width: `${selectedSailing.isBlankSailing ? 100 : selectedSailing.spaceUtilizationPct}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Carrier Schedule Reliability</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {selectedSailing.reliabilityPct}%
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Select a sailing to inspect details.</p>
          )}
        </div>
      </div>
    </div>
  );
}

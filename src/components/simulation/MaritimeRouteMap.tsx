import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Compass,
  Fuel,
  Navigation,
  ShieldAlert,
  Timer,
  Leaf,
  Link2,
} from 'lucide-react';
import { useFreightOpsSyncStore } from '../../store/freightOpsSyncStore';

interface PortNode {
  code: string;
  name: string;
  region: 'Asia' | 'Europe' | 'Americas';
  x: number;
  y: number;
}

interface ChokepointNode {
  id: 'suez' | 'bab_el_mandeb' | 'cape' | 'malacca' | 'panama';
  name: string;
  region: string;
  x: number;
  y: number;
  severity: 'high' | 'elevated' | 'moderate';
  delayRangeDays: string;
  surchargeUsd: number;
  advisory: string;
  mitigation: string;
}

const PORTS: PortNode[] = [
  { code: 'USLAX', name: 'Los Angeles', region: 'Americas', x: 165, y: 165 },
  { code: 'USNYC', name: 'New York', region: 'Americas', x: 268, y: 145 },
  { code: 'NLRTM', name: 'Rotterdam', region: 'Europe', x: 472, y: 108 },
  { code: 'DEHAM', name: 'Hamburg', region: 'Europe', x: 489, y: 103 },
  { code: 'ESBCN', name: 'Barcelona', region: 'Europe', x: 468, y: 142 },
  { code: 'SGSIN', name: 'Singapore', region: 'Asia', x: 755, y: 248 },
  { code: 'CNSZX', name: 'Shenzhen', region: 'Asia', x: 785, y: 189 },
  { code: 'CNSHA', name: 'Shanghai', region: 'Asia', x: 805, y: 168 },
];

const CHOKEPOINTS: ChokepointNode[] = [
  {
    id: 'suez',
    name: 'Suez Canal',
    region: 'Egypt / Mediterranean–Red Sea',
    x: 545,
    y: 173,
    severity: 'high',
    delayRangeDays: '+10 to +14 days (if bypassed)',
    surchargeUsd: 1150,
    advisory:
      'Red Sea security diversions have pushed mainline Asia–Europe strings onto the Cape of Good Hope loop, tightening vessel capacity and container turnaround.',
    mitigation:
      'Add 12-day transit buffer to SLA commitments, validate War Risk Surcharge (WRS) clauses, and evaluate early booking lock-in.',
  },
  {
    id: 'bab_el_mandeb',
    name: 'Bab el-Mandeb Strait',
    region: 'Red Sea Southern Approach',
    x: 575,
    y: 215,
    severity: 'high',
    delayRangeDays: '+1 to +3 days (convoy)',
    surchargeUsd: 650,
    advisory:
      'Elevated maritime security alert. Major alliances require armed escort assessments or full southern diversion around Africa.',
    mitigation:
      'Confirm carrier Force Majeure routing flexibility and verify Marine War Risk insurance endorsement.',
  },
  {
    id: 'cape',
    name: 'Cape of Good Hope',
    region: 'South Africa Reroute Corridor',
    x: 512,
    y: 342,
    severity: 'moderate',
    delayRangeDays: '+11 days vs. Suez Direct',
    surchargeUsd: 850,
    advisory:
      'Primary safe bypass corridor for Asia–Europe and Asia–US East Coast voyages. Seasonal Southern Ocean swells may impact vessel speed and bunker burn.',
    mitigation:
      'Factor +3,400 nm distance, ~12% higher VLSFO fuel consumption, and bunkering stops at Durban/Port Louis.',
  },
  {
    id: 'malacca',
    name: 'Strait of Malacca',
    region: 'Malaysia / Singapore Hub',
    x: 742,
    y: 242,
    severity: 'moderate',
    delayRangeDays: '+1 to +2 days (anchorage)',
    surchargeUsd: 180,
    advisory:
      'High-density transshipment hub traffic feeding Singapore and Port Klang. Vessel bunching from Cape diversions increases feeder berth wait times.',
    mitigation:
      'Pre-book feeder slots 10 days ahead and allow 48h transshipment dwell buffer.',
  },
  {
    id: 'panama',
    name: 'Panama Canal',
    region: 'Central America Isthmus',
    x: 242,
    y: 229,
    severity: 'elevated',
    delayRangeDays: '+3 to +7 days (slot auction)',
    surchargeUsd: 520,
    advisory:
      'Gatun Lake draft and daily Neopanamax transit slot quotas can trigger wait queues or Suez/Cape diversion for Asia–US East Coast strings.',
    mitigation:
      'Monitor Panama Canal Authority (ACP) draft bulletins or evaluate USLAX Intermodal Rail landbridge.',
  },
];

interface CorridorMetrics {
  directPath: string;
  reroutePath?: string;
  directDistanceNm: number;
  rerouteDistanceNm?: number;
  directDays: number;
  rerouteDays?: number;
  chokepointsDirect: ChokepointNode['id'][];
  chokepointsReroute?: ChokepointNode['id'][];
  rerouteLabel?: string;
}

function getCorridorMetrics(pol: PortNode, pod: PortNode): CorridorMetrics {
  const isAsiaToEurope = pol.region === 'Asia' && pod.region === 'Europe';
  const isAsiaToUSEC = pol.region === 'Asia' && pod.code === 'USNYC';
  const isAsiaToUSWC = pol.region === 'Asia' && pod.code === 'USLAX';
  const isEuropeToUS = pol.region === 'Europe' && pod.region === 'Americas';

  if (isAsiaToEurope) {
    return {
      directPath: `M ${pol.x} ${pol.y} Q 770 235 742 242 Q 655 248 575 215 L 545 173 Q 505 158 468 152 Q 445 135 ${pod.x} ${pod.y}`,
      reroutePath: `M ${pol.x} ${pol.y} Q 770 235 742 242 Q 660 305 512 342 Q 422 285 432 185 Q 438 140 ${pod.x} ${pod.y}`,
      directDistanceNm: pod.code === 'ESBCN' ? 8850 : 10520,
      rerouteDistanceNm: pod.code === 'ESBCN' ? 12350 : 13980,
      directDays: pod.code === 'ESBCN' ? 26 : 31,
      rerouteDays: pod.code === 'ESBCN' ? 37 : 42,
      chokepointsDirect: ['malacca', 'bab_el_mandeb', 'suez'],
      chokepointsReroute: ['malacca', 'cape'],
      rerouteLabel: 'Cape of Good Hope Bypass',
    };
  }

  if (isAsiaToUSEC) {
    return {
      directPath: `M ${pol.x} ${pol.y} Q 875 180 945 192 M 15 195 Q 140 218 242 229 Q 272 195 ${pod.x} ${pod.y}`,
      reroutePath: `M ${pol.x} ${pol.y} Q 770 235 742 242 Q 660 305 512 342 Q 390 295 ${pod.x} ${pod.y}`,
      directDistanceNm: 10680,
      rerouteDistanceNm: 13650,
      directDays: 32,
      rerouteDays: 41,
      chokepointsDirect: ['panama'],
      chokepointsReroute: ['malacca', 'cape'],
      rerouteLabel: 'Cape of Good Hope Reroute',
    };
  }

  if (isAsiaToUSWC) {
    return {
      directPath: `M ${pol.x} ${pol.y} Q 880 140 950 148 M 10 150 Q 90 155 ${pod.x} ${pod.y}`,
      directDistanceNm: 5750,
      directDays: 16,
      chokepointsDirect: [],
    };
  }

  if (isEuropeToUS) {
    return {
      directPath: `M ${pol.x} ${pol.y} Q 375 112 ${pod.x} ${pod.y}`,
      directDistanceNm: pod.code === 'USNYC' ? 3450 : 7950,
      directDays: pod.code === 'USNYC' ? 11 : 24,
      chokepointsDirect: pod.code === 'USLAX' ? ['panama'] : [],
    };
  }

  // Fallback generic ocean arc
  const midX = (pol.x + pod.x) / 2;
  const midY = Math.min(pol.y, pod.y) - 35;
  return {
    directPath: `M ${pol.x} ${pol.y} Q ${midX} ${midY} ${pod.x} ${pod.y}`,
    directDistanceNm: 6800,
    directDays: 21,
    chokepointsDirect: ['malacca'],
  };
}

export default function MaritimeRouteMap() {
  const [polCode, setPolCode] = useState<string>('CNSHA');
  const [podCode, setPodCode] = useState<string>('NLRTM');
  const [routeMode, setRouteMode] = useState<'direct' | 'reroute'>('reroute');
  const [selectedChokepointId, setSelectedChokepointId] = useState<ChokepointNode['id']>('suez');
  const [syncedFlash, setSyncedFlash] = useState(false);
  const syncRoutePlan = useFreightOpsSyncStore((s) => s.syncRoutePlan);

  const pol = useMemo(() => PORTS.find((p) => p.code === polCode) || PORTS[7], [polCode]);
  const pod = useMemo(() => PORTS.find((p) => p.code === podCode) || PORTS[2], [podCode]);
  const corridor = useMemo(() => getCorridorMetrics(pol, pod), [pol, pod]);
  const hasReroute = Boolean(corridor.reroutePath && corridor.rerouteDays && corridor.rerouteDistanceNm);
  const effectiveMode = hasReroute ? routeMode : 'direct';

  const activeDistanceNm =
    effectiveMode === 'reroute' && corridor.rerouteDistanceNm
      ? corridor.rerouteDistanceNm
      : corridor.directDistanceNm;
  const activeDays =
    effectiveMode === 'reroute' && corridor.rerouteDays ? corridor.rerouteDays : corridor.directDays;

  const extraNm = hasReroute && corridor.rerouteDistanceNm ? corridor.rerouteDistanceNm - corridor.directDistanceNm : 0;
  const extraDays = hasReroute && corridor.rerouteDays ? corridor.rerouteDays - corridor.directDays : 0;
  // Indicative per-FEU marginal bunker & CO2 delta for rerouting (+3,400 nm)
  const extraBunkerUsdPerFeu = effectiveMode === 'reroute' ? Math.round((extraNm / 3400) * 680) : 0;
  const extraCo2KgPerFeu = effectiveMode === 'reroute' ? Math.round(extraNm * 0.24) : 0;

  const activeChokepoints =
    effectiveMode === 'reroute' && corridor.chokepointsReroute
      ? corridor.chokepointsReroute
      : corridor.chokepointsDirect;

  const selectedChokepoint =
    CHOKEPOINTS.find((c) => c.id === selectedChokepointId) || CHOKEPOINTS[0];

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
      {/* Header & Controls */}
      <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800 bg-slate-50/70 dark:bg-gray-950/60 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">
              Global Maritime Route & Chokepoint Intelligence Map
            </h3>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Self-contained offline nautical corridor visualizer comparing Suez/Panama Direct vs. Cape of Good Hope Reroutes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* POL */}
          <select
            value={polCode}
            onChange={(e) => setPolCode(e.target.value)}
            aria-label="Port of Loading"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
          >
            {PORTS.filter((p) => p.code !== podCode).map((p) => (
              <option key={p.code} value={p.code}>
                POL: {p.code} ({p.name})
              </option>
            ))}
          </select>

          <span className="text-gray-400 text-xs font-bold">→</span>

          {/* POD */}
          <select
            value={podCode}
            onChange={(e) => setPodCode(e.target.value)}
            aria-label="Port of Discharge"
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
          >
            {PORTS.filter((p) => p.code !== polCode).map((p) => (
              <option key={p.code} value={p.code}>
                POD: {p.code} ({p.name})
              </option>
            ))}
          </select>

          {/* Direct vs Reroute Toggle */}
          {hasReroute && (
            <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 p-0.5">
              <button
                type="button"
                onClick={() => setRouteMode('direct')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors ${
                  effectiveMode === 'direct'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900'
                }`}
              >
                Direct Canal
              </button>
              <button
                type="button"
                onClick={() => setRouteMode('reroute')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors ${
                  effectiveMode === 'reroute'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900'
                }`}
              >
                Cape Reroute (+{extraDays}d)
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const chokepointSurcharge = activeChokepoints.reduce((sum, id) => {
                const node = CHOKEPOINTS.find((c) => c.id === id);
                return sum + (node?.surchargeUsd ?? 0);
              }, 0);
              syncRoutePlan({
                polCode: pol.code,
                podCode: pod.code,
                tradeLane: `${pol.code} → ${pod.code}`,
                corridorName: `${pol.name} → ${pod.name}`,
                transitDays: activeDays,
                delayBufferDays: effectiveMode === 'reroute' ? extraDays : 0,
                disruptionSurchargeUsd: Math.max(extraBunkerUsdPerFeu, Math.round(chokepointSurcharge * 0.5)),
                chokepoints: activeChokepoints,
                rerouteMode: effectiveMode,
              });
              setSyncedFlash(true);
              window.setTimeout(() => setSyncedFlash(false), 2600);
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{syncedFlash ? 'Synced to Quote & Runner' : 'Sync Route & Risk'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-5 py-3 bg-slate-900 border-b border-slate-800 text-white">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
            <Navigation className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Voyage Distance</div>
            <div className="text-sm font-bold font-mono">
              {activeDistanceNm.toLocaleString()} nm
              {effectiveMode === 'reroute' && extraNm > 0 && (
                <span className="ml-1.5 text-[11px] text-amber-400">(+{extraNm.toLocaleString()})</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400">
            <Timer className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Est. Transit Time</div>
            <div className="text-sm font-bold font-mono">
              {activeDays} Days
              {effectiveMode === 'reroute' && extraDays > 0 && (
                <span className="ml-1.5 text-[11px] text-amber-400">(+{extraDays}d)</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400">
            <Fuel className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Reroute Bunker Delta</div>
            <div className="text-sm font-bold font-mono">
              {extraBunkerUsdPerFeu > 0 ? `+$${extraBunkerUsdPerFeu}/FEU` : '$0 (Baseline)'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-400">
            <Leaf className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">CO₂e Emission Delta</div>
            <div className="text-sm font-bold font-mono">
              {extraCo2KgPerFeu > 0 ? `+${extraCo2KgPerFeu.toLocaleString()} kg/FEU` : 'Baseline'}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive SVG World Maritime Chart */}
      <div className="bg-[#081424] relative overflow-hidden">
        <svg
          viewBox="0 0 960 410"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Global maritime trade routes and strategic chokepoints"
        >
          {/* Lat/Lon Graticule Grid */}
          {[80, 160, 240, 320].map((y) => (
            <line key={`lat-${y}`} x1="0" y1={y} x2="960" y2={y} stroke="#162944" strokeWidth="1" strokeDasharray="3 5" />
          ))}
          {[120, 240, 360, 480, 600, 720, 840].map((x) => (
            <line key={`lon-${x}`} x1={x} y1="0" x2={x} y2="410" stroke="#162944" strokeWidth="1" strokeDasharray="3 5" />
          ))}

          {/* Stylized World Landmasses (Self-Contained Vector Geometry) */}
          <g fill="#162b45" stroke="#244266" strokeWidth="1">
            {/* North America */}
            <path d="M 85 55 L 235 48 L 285 92 L 295 142 L 265 170 L 235 188 L 222 212 L 245 232 L 232 238 L 195 208 L 155 172 L 122 135 L 95 95 Z" />
            {/* South America */}
            <path d="M 245 238 L 298 248 L 338 282 L 325 335 L 288 388 L 266 378 L 260 322 L 242 275 Z" />
            {/* Europe */}
            <path d="M 442 78 L 535 66 L 568 102 L 548 135 L 518 148 L 485 145 L 456 150 L 444 128 L 462 110 L 442 96 Z" />
            {/* UK / Ireland */}
            <path d="M 446 96 L 460 94 L 462 112 L 447 112 Z" />
            {/* Africa */}
            <path d="M 442 162 L 532 158 L 568 188 L 592 228 L 562 292 L 522 338 L 495 335 L 472 282 L 455 232 L 428 205 L 430 176 Z" />
            {/* Middle East & Asia */}
            <path d="M 552 138 L 625 90 L 765 72 L 858 98 L 845 152 L 812 182 L 775 215 L 748 238 L 725 225 L 702 195 L 668 218 L 642 188 L 598 208 L 574 206 L 552 174 Z" />
            {/* Japan */}
            <path d="M 838 134 L 856 144 L 848 172 L 832 166 Z" />
            {/* Maritime SE Asia / Indonesia */}
            <path d="M 744 252 L 792 256 L 818 268 L 780 274 L 746 264 Z" />
            {/* Australia */}
            <path d="M 768 296 L 848 292 L 872 334 L 844 366 L 782 356 L 758 326 Z" />
          </g>

          {/* Inactive Alternative Route (Ghost Reference) */}
          {hasReroute && corridor.reroutePath && (
            <path
              d={effectiveMode === 'reroute' ? corridor.directPath : corridor.reroutePath}
              fill="none"
              stroke="#475569"
              strokeWidth="2"
              strokeDasharray="5 5"
              opacity="0.55"
            />
          )}

          {/* Active Trade Corridor Arc */}
          <path
            d={effectiveMode === 'reroute' && corridor.reroutePath ? corridor.reroutePath : corridor.directPath}
            fill="none"
            stroke={effectiveMode === 'reroute' ? '#f59e0b' : '#38bdf8'}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="8 5"
          />

          {/* Strategic Chokepoints */}
          {CHOKEPOINTS.map((cp) => {
            const isSelected = cp.id === selectedChokepointId;
            const isOnActiveRoute = activeChokepoints.includes(cp.id);
            const ringColor =
              cp.severity === 'high' ? '#f43f5e' : cp.severity === 'elevated' ? '#f59e0b' : '#38bdf8';

            return (
              <g
                key={cp.id}
                onClick={() => setSelectedChokepointId(cp.id)}
                className="cursor-pointer"
              >
                {(isSelected || isOnActiveRoute) && (
                  <circle
                    cx={cp.x}
                    cy={cp.y}
                    r={isSelected ? 14 : 10}
                    fill={ringColor}
                    fillOpacity={isSelected ? 0.25 : 0.14}
                    stroke={ringColor}
                    strokeWidth={isSelected ? 1.5 : 1}
                  />
                )}
                <circle
                  cx={cp.x}
                  cy={cp.y}
                  r={5.2}
                  fill={ringColor}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                <text
                  x={cp.x}
                  y={cp.y + 16}
                  fill={isSelected ? '#ffffff' : '#cbd5e1'}
                  fontSize="9.5"
                  fontWeight={isSelected ? '700' : '600'}
                  textAnchor="middle"
                >
                  {cp.name}
                </text>
              </g>
            );
          })}

          {/* Major World Ports */}
          {PORTS.map((port) => {
            const isPol = port.code === pol.code;
            const isPod = port.code === pod.code;
            return (
              <g
                key={port.code}
                onClick={() => {
                  if (port.code !== podCode && port.region === 'Asia') setPolCode(port.code);
                  else if (port.code !== polCode) setPodCode(port.code);
                }}
                className="cursor-pointer"
              >
                <circle
                  cx={port.x}
                  cy={port.y}
                  r={isPol || isPod ? 6 : 4}
                  fill={isPol ? '#10b981' : isPod ? '#6366f1' : '#94a3b8'}
                  stroke="#ffffff"
                  strokeWidth={isPol || isPod ? 2 : 1}
                />
                <text
                  x={port.x}
                  y={port.y - 9}
                  fill={isPol ? '#6ee7b7' : isPod ? '#a5b4fc' : '#94a3b8'}
                  fontSize={isPol || isPod ? '10.5' : '9'}
                  fontWeight={isPol || isPod ? '700' : '500'}
                  textAnchor="middle"
                  fontFamily="monospace"
                >
                  {port.code}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Map Legend Overlay */}
        <div className="px-4 py-2 bg-slate-950/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> POL ({pol.code})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> POD ({pod.code})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> High-Risk Chokepoint
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Elevated / Reroute
            </span>
          </div>
          <span className="text-[10px] text-slate-400">Click any chokepoint marker to inspect risk advisory</span>
        </div>
      </div>

      {/* Selected Chokepoint Advisory + Quick Cards */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white dark:bg-gray-900">
        <div className="lg:col-span-5 flex flex-wrap gap-1.5 content-start">
          {CHOKEPOINTS.map((cp) => {
            const active = cp.id === selectedChokepointId;
            const onLane = activeChokepoints.includes(cp.id);
            return (
              <button
                key={cp.id}
                type="button"
                onClick={() => setSelectedChokepointId(cp.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                  active
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-500'
                    : 'bg-slate-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-slate-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    cp.severity === 'high'
                      ? 'bg-rose-500'
                      : cp.severity === 'elevated'
                        ? 'bg-amber-500'
                        : 'bg-sky-500'
                  }`}
                />
                <span>{cp.name}</span>
                {onLane && (
                  <span className="text-[9px] px-1 py-0.2 rounded bg-white/15 uppercase font-bold">
                    On Route
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 p-3.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-800/60 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {selectedChokepoint.severity === 'high' ? (
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              )}
              <span className="text-sm font-bold text-gray-900 dark:text-white">
                {selectedChokepoint.name}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400">• {selectedChokepoint.region}</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono">
              <span className="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold">
                {selectedChokepoint.delayRangeDays}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                ~${selectedChokepoint.surchargeUsd}/FEU
              </span>
            </div>
          </div>
          <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            {selectedChokepoint.advisory}
          </p>
          <div className="flex items-start gap-1.5 text-xs text-indigo-700 dark:text-indigo-300 font-medium pt-0.5">
            <Anchor className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>Mitigation: {selectedChokepoint.mitigation}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

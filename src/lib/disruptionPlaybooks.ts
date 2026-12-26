/**
 * @fileoverview Automated maritime disruption playbooks for Suez/Red Sea, Panama Canal,
 * port strikes/congestion, and carrier blank sailings. Applying a playbook pushes transit
 * buffer days and surcharge deltas directly into the shared Ops sync store so Quote Builder
 * and simulation views stay synchronized.
 */

export type DisruptionSeverity = 'Critical' | 'High' | 'Elevated';

export interface DisruptionPlaybook {
  id: string;
  title: string;
  corridorName: string;
  affectedLanes: string[];
  chokepoints: string[];
  severity: DisruptionSeverity;
  rerouteMode: string;
  transitBufferDays: number;
  surchargeDeltaUsd: number;
  co2ImpactPct: number;
  estimatedTransitBaselineDays: number;
  summary: string;
  incotermRiskAdvice: string;
  recommendedCarriers: string[];
  actionChecklist: string[];
  customerNoticeTemplate: string;
}

export const DISRUPTION_PLAYBOOKS: DisruptionPlaybook[] = [
  {
    id: 'suez-red-sea-diversion',
    title: 'Suez / Red Sea Diversion via Cape of Good Hope',
    corridorName: 'Cape of Good Hope Diversion',
    affectedLanes: ['CNSHA → NLRTM', 'CNSHA → ESBCN', 'SGSIN → DEHAM'],
    chokepoints: ['Red Sea', 'Bab el-Mandeb', 'Suez Canal'],
    severity: 'Critical',
    rerouteMode: 'Cape Diversion',
    transitBufferDays: 12,
    surchargeDeltaUsd: 850,
    co2ImpactPct: 28,
    estimatedTransitBaselineDays: 31,
    summary:
      'Divert Asia–Europe mainliners south of Africa to bypass Red Sea security closures. Adds bunker consumption, schedule variance, and emergency conflict surcharges.',
    incotermRiskAdvice:
      'Under CIF/CFR/FOB, buyer carries transit delay risk once laden on board. Verify marine war-risk endorsements and quote DAP/DDP validity tightly.',
    recommendedCarriers: ['Maersk', 'CMA CGM', 'Hapag-Lloyd'],
    actionChecklist: [
      'Apply +12d buffer and +$850/FEU contingency surcharge to active customer quotes.',
      'Extend quote validity window to max 7–10 days with GRI/CRS pass-through clause.',
      'Request pre-advised detention free time (10+ days) to absorb shifted berth windows.',
      'Issue proactive ETA update and Cape CO2e delta notice to consignee.',
    ],
    customerNoticeTemplate:
      'Due to ongoing Red Sea corridor diversions around the Cape of Good Hope, vessel transit is adjusted by +12 days with an $850/unit route contingency surcharge.',
  },
  {
    id: 'panama-canal-drought',
    title: 'Panama Canal Draft & Slot Restriction',
    corridorName: 'USWC Rail Intermodal / Suez Alt.',
    affectedLanes: ['CNSZX → USNYC', 'CNSHA → USNYC'],
    chokepoints: ['Panama Canal', 'Gatun Lake Locks'],
    severity: 'High',
    rerouteMode: 'Intermodal Landbridge',
    transitBufferDays: 9,
    surchargeDeltaUsd: 620,
    co2ImpactPct: 14,
    estimatedTransitBaselineDays: 29,
    summary:
      'Neo-Panamax lock slot auctions and draft restrictions limit East Coast direct capacity. Shift high-priority containers to US West Coast rail landbridge or confirm auction slots.',
    incotermRiskAdvice:
      'Review DDP/DAP committed delivery dates before confirming booking; add Force Majeure water-level clause to commercial agreements.',
    recommendedCarriers: ['ONE', 'Hapag-Lloyd', 'Maersk'],
    actionChecklist: [
      'Compare direct Panama auction surcharge vs. USLAX/LGB rail IPI intermodal.',
      'Verify container gross weight against vessel draft reduction thresholds.',
      'Lock rail billing instructions 72h prior to USWC vessel discharge.',
      'Update active bookings in SQLite pipeline with revised ETA.',
    ],
    customerNoticeTemplate:
      'Panama Canal transit slot restrictions require a +9 day buffer or US West Coast intermodal routing (+$620/unit). Please confirm preferred service option.',
  },
  {
    id: 'port-strike-congestion',
    title: 'Major Hub Port Strike & Terminal Congestion',
    corridorName: 'Alternate Gateway Diversion',
    affectedLanes: ['CNSHA → NLRTM', 'CNSZX → USNYC', 'SGSIN → DEHAM'],
    chokepoints: ['Gateway Terminal', 'Rail Yard Gate'],
    severity: 'High',
    rerouteMode: 'Alternate Port Discharge',
    transitBufferDays: 7,
    surchargeDeltaUsd: 480,
    co2ImpactPct: 9,
    estimatedTransitBaselineDays: 28,
    summary:
      'Labor stoppages and berth backlogs spike terminal dwell days beyond standard free time, triggering tiered demurrage and chassis shortages.',
    incotermRiskAdvice:
      'Monitor D&D clock daily at port of discharge. Under DDP/DAP, seller absorbs terminal storage caused by customs or drayage delays.',
    recommendedCarriers: ['MSC', 'Maersk', 'CMA CGM'],
    actionChecklist: [
      'Negotiate extended port demurrage free time (7–10 days) before vessel arrival.',
      'Pre-book drayage appointments and alternate inland rail depots.',
      'Evaluate discharge at adjacent congestion-free gateway port.',
      'Run the D&D calculator with +5 extra dwell days to size financial reserve.',
    ],
    customerNoticeTemplate:
      'Terminal labor disruption at the primary gateway is causing ~7 days of discharge backlog. We recommend +$480/unit diversion/congestion buffer.',
  },
  {
    id: 'carrier-blank-sailing',
    title: 'Carrier Blank Sailing & Vessel Rollover',
    corridorName: 'Next-Week Alliance Loop Transfer',
    affectedLanes: ['CNSHA → NLRTM', 'CNSHA → USLAX', 'CNSHA → ESBCN', 'SGSIN → DEHAM'],
    chokepoints: ['Transshipment Hub', 'POL Cutoff'],
    severity: 'Elevated',
    rerouteMode: 'Split Booking / Next Sailing',
    transitBufferDays: 6,
    surchargeDeltaUsd: 290,
    co2ImpactPct: 4,
    estimatedTransitBaselineDays: 26,
    summary:
      'Ocean alliance voids weekly sailing due to equipment imbalance or schedule recovery. Split urgent SKU containers across alternate alliance loops.',
    incotermRiskAdvice:
      'Confirm SI and VGM cutoffs remain valid on the rolled voyage to prevent origin storage or late-gate fees.',
    recommendedCarriers: ['COSCO', 'MSC', 'Evergreen'],
    actionChecklist: [
      'Re-confirm booking release number and gate-in window for replacement voyage.',
      'Prioritize urgent cargo containers for split shipment on earliest feeder.',
      'Update Bill of Lading vessel/voyage header before draft approval.',
      'Check if container detention clock starts from original empty pickup date.',
    ],
    customerNoticeTemplate:
      'Our booked sailing was blanked by the carrier. Cargo is protected on the next weekly loop (+6 days transit, +$290/unit rebooking allowance).',
  },
];

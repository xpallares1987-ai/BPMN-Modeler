import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeDecisionTable,
  conditionsIntersect,
} from '../src/lib/dmn/dmnConflictAnalyzer.ts';
import type { DmnDecisionTableDef } from '../src/lib/dmn/dmnEvaluator.ts';
import {
  DEFAULT_RFQ_WEIGHTS,
  buildRfqCsv,
  createSeedRfqLanes,
  evaluateRfqLane,
} from '../src/lib/rfqTenderEngine.ts';
import {
  classifyCongestionLevel,
  generateVesselSailings,
  getDaysUntilIsoDate,
  getPortCongestionSnapshots,
} from '../src/lib/vesselScheduleEngine.ts';
import {
  createSeedCfsBoxes,
  evaluateCfsBoxUtilization,
  findBestFitCfsBox,
} from '../src/lib/cfsSchedulerEngine.ts';
import {
  escapeXml,
  exportEdiPayload,
  generateBookingXml,
  generateEdifactMessage,
  type EdiBookingPayload,
} from '../src/lib/ediXmlExporter.ts';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '../src/lib/localeFormatter.ts';

describe('DMN Conflict, Overlap, Shadow & Gap Analyzer', () => {
  it('detects numeric and string condition intersections accurately', () => {
    assert.equal(conditionsIntersect('< 30', '[20..50]', 'number').intersects, true);
    assert.equal(conditionsIntersect('< 10', '>= 20', 'number').intersects, false);
    assert.equal(conditionsIntersect('"CNSHA"', '"CNSHA","CNSZX"', 'string').intersects, true);
    assert.equal(conditionsIntersect('"CNSHA"', '"NLRTM"', 'string').intersects, false);
  });

  it('flags conflict when UNIQUE rules overlap with different outputs', () => {
    const table: DmnDecisionTableDef = {
      id: 'tbl-1',
      decisionId: 'dec-1',
      decisionName: 'Carrier Selector',
      hitPolicy: 'UNIQUE',
      inputs: [{ id: 'i1', label: 'Weight', expression: 'weight', typeRef: 'number', allowedValues: [] }],
      outputs: [{ id: 'o1', name: 'carrier', label: 'Carrier', typeRef: 'string' }],
      rules: [
        { id: 'r1', ruleNumber: 1, description: 'Light', inputs: ['<= 100'], outputs: ['"Maersk"'] },
        { id: 'r2', ruleNumber: 2, description: 'Overlap', inputs: ['[50..150]'], outputs: ['"MSC"'] },
      ],
    };
    const res = analyzeDecisionTable(table);
    assert.equal(res.hasErrors, true);
    assert.ok(res.conflictsCount >= 1);
  });

  it('flags shadowed rule under FIRST hit policy', () => {
    const table: DmnDecisionTableDef = {
      id: 'tbl-2',
      decisionId: 'dec-2',
      decisionName: 'Priority Router',
      hitPolicy: 'FIRST',
      inputs: [{ id: 'i1', label: 'Days', expression: 'days', typeRef: 'number', allowedValues: [] }],
      outputs: [{ id: 'o1', name: 'tier', label: 'Tier', typeRef: 'string' }],
      rules: [
        { id: 'r1', ruleNumber: 1, description: 'Catch-all first', inputs: ['-'], outputs: ['"Standard"'] },
        { id: 'r2', ruleNumber: 2, description: 'Unreachable', inputs: ['< 10'], outputs: ['"Express"'] },
      ],
    };
    const res = analyzeDecisionTable(table);
    assert.ok(res.shadowsCount >= 1);
  });

  it('flags uncovered numeric range gaps', () => {
    const table: DmnDecisionTableDef = {
      id: 'tbl-3',
      decisionId: 'dec-3',
      decisionName: 'Tariff Bands',
      hitPolicy: 'UNIQUE',
      inputs: [{ id: 'i1', label: 'Volume', expression: 'volume', typeRef: 'number', allowedValues: [] }],
      outputs: [{ id: 'o1', name: 'band', label: 'Band', typeRef: 'string' }],
      rules: [
        { id: 'r1', ruleNumber: 1, description: 'Small', inputs: ['< 10'], outputs: ['"A"'] },
        { id: 'r2', ruleNumber: 2, description: 'Large', inputs: ['>= 25'], outputs: ['"B"'] },
      ],
    };
    const res = analyzeDecisionTable(table);
    assert.ok(res.gapsCount >= 1);
  });
});

describe('RFQ Tender Bid Matrix Engine', () => {
  it('scores and ranks bids deterministically with weights', () => {
    const [lane] = createSeedRfqLanes();
    const summary = evaluateRfqLane(lane, DEFAULT_RFQ_WEIGHTS);
    assert.equal(summary.totalAllocationPct, 100);
    assert.equal(summary.scoredBids[0].rank, 1);
    assert.ok(summary.scoredBids[0].weightedScore >= summary.scoredBids[summary.scoredBids.length - 1].weightedScore);

    // Pure cost weighting favors lowest all-in rate
    const costOnly = evaluateRfqLane(lane, { cost: 100, transit: 0, reliability: 0, emissions: 0 });
    const lowestRate = Math.min(...lane.bids.map((b) => b.allInRateUsd));
    assert.equal(costOnly.scoredBids[0].allInRateUsd, lowestRate);
  });

  it('exports properly quoted CSV rows', () => {
    const lanes = createSeedRfqLanes();
    const csv = buildRfqCsv(lanes, DEFAULT_RFQ_WEIGHTS);
    const lines = csv.split('\n');
    assert.ok(lines.length > 5);
    assert.ok(lines[0].includes('"Carrier"'));
    assert.ok(lines[0].includes('"Weighted Score"'));
  });
});

describe('Vessel Schedule & Port Congestion Engine', () => {
  it('classifies congestion levels across berth wait and yard utilization thresholds', () => {
    assert.equal(classifyCongestionLevel(6, 60), 'Low');
    assert.equal(classifyCongestionLevel(12, 65), 'Moderate');
    assert.equal(classifyCongestionLevel(25, 70), 'High');
    assert.equal(classifyCongestionLevel(50, 75), 'Severe');
    assert.equal(classifyCongestionLevel(20, 92), 'Severe');
  });

  it('generates rolling weekly sailings including blank sailings and valid day offsets', () => {
    const anchor = new Date('2026-05-01T00:00:00Z');
    const sailings = generateVesselSailings(anchor);
    assert.ok(sailings.length >= 8);
    assert.ok(sailings.some((s) => s.isBlankSailing));
    const first = sailings[0];
    assert.ok(getDaysUntilIsoDate(first.etdIso, anchor) > 0);
    assert.ok(getPortCongestionSnapshots().length >= 6);
  });
});

describe('CFS Consolidation & Cutoff Scheduler Engine', () => {
  it('calculates utilization status transitions accurately', () => {
    const [box] = createSeedCfsBoxes();
    const util = evaluateCfsBoxUtilization(box);
    assert.equal(util.totalLots, box.lots.length);
    assert.equal(util.status, 'Optimal');

    const overloaded = {
      ...box,
      lots: [...box.lots, { id: 'over', bookingRef: 'LCL-9999', shipper: 'HeavyCo', commodity: 'Steel', pieces: 40, volumeCbm: 30, weightKg: 10000, hazmat: false, received: false }],
    };
    assert.equal(evaluateCfsBoxUtilization(overloaded).status, 'Overloaded');
  });

  it('selects the tightest-fit consolidation box for incoming cargo', () => {
    const boxes = createSeedCfsBoxes();
    const fit = findBestFitCfsBox(boxes, 5, 1000);
    assert.ok(fit !== null);
    assert.equal(fit.id, 'cfs-1'); // remaining cube on cfs-1 (11.6) < cfs-2 (18.3)
    const impossible = findBestFitCfsBox(boxes, 999, 500);
    assert.equal(impossible, null);
  });
});

describe('EDI / XML Booking Exporter', () => {
  const samplePayload: EdiBookingPayload = {
    bookingRef: 'BK:2026+01',
    quoteRef: 'QT-99',
    customerName: 'A & B <Imports>',
    shipperName: "O'Connor Exports?",
    consigneeName: 'A & B "Europe"',
    carrier: 'Maersk',
    tradeLane: 'CNSHA → NLRTM',
    polCode: 'CNSHA',
    podCode: 'NLRTM',
    equipmentType: '40HC',
    containerCount: 2,
    incoterm: 'CIF',
    etdIso: '2026-06-10',
    etaIso: '2026-07-11',
    grossWeightKg: 32500,
    volumeCbm: 112.5,
    commodityDescription: 'Gadgets & Tools: Series+1',
    hsCode: '851762',
    isHazmat: true,
  };

  it('escapes XML special characters strictly', () => {
    assert.equal(escapeXml(`a & b <c> "d" 'e'`), 'a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;');
    const xml = generateBookingXml(samplePayload);
    assert.ok(xml.includes('A &amp; B &lt;Imports&gt;'));
    assert.ok(xml.includes('&lt;Exports&gt;') === false);
    assert.ok(xml.includes('<Hazardous>true</Hazardous>'));
  });

  it('generates valid UN/EDIFACT IFTMBF and IFTMCS messages with escaped delimiters', () => {
    const edi = generateEdifactMessage(samplePayload, 'IFTMBF');
    assert.ok(edi.startsWith("UNA:+.? '"));
    assert.ok(edi.includes('UNH+1+IFTMBF:D:99B:UN'));
    assert.ok(edi.includes('BGM+335+'));
    assert.ok(edi.includes("?'")); // escaped single quote
    assert.ok(edi.includes('?:')); // escaped colon
    assert.ok(edi.includes('?+')); // escaped plus
    assert.ok(edi.includes('??')); // escaped question mark
    assert.ok(edi.includes("DGS+IMD'"));

    const mcs = exportEdiPayload(samplePayload, 'edifact-iftmcs');
    assert.ok(mcs.filename.endsWith('-IFTMCS.edi'));
    assert.ok(mcs.content.includes('BGM+340+'));
  });
});

describe('Multi-Locale Formatter', () => {
  it('formats numbers, currencies, and dates across locales', () => {
    assert.equal(formatLocalizedDate('2026-10-15T12:00:00Z', { dateStyle: 'iso' }), '2026-10-15');
    const deNum = formatLocalizedNumber(1234.5, { locale: 'de-DE', minimumFractionDigits: 2 });
    assert.equal(deNum, '1.234,50');
    const usUsd = formatLocalizedCurrency(2500, 'USD', { locale: 'en-US' });
    assert.ok(usUsd.includes('2,500'));
    const mediumEn = formatLocalizedDate('2026-10-15T12:00:00Z', { locale: 'en-US', dateStyle: 'medium' });
    assert.ok(mediumEn.includes('2026'));
  });
});

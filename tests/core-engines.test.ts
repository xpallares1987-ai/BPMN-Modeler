import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createSecureId,
  createSecureNumericCode,
  createSecureToken,
  createSecureUuid,
} from '../src/lib/idUtils.ts';
import {
  evaluateInputCondition,
  evaluateDmnDecisionTable,
  type DmnDecisionTableDef,
} from '../src/lib/dmn/dmnEvaluator.ts';
import {
  calculateCustomsAndVat,
  calculateLclFreight,
  calculateAirFreight,
  inferDestinationTaxPresetId,
} from '../src/lib/multiModeCustomsCalculator.ts';
import { evaluateContainerLoadPlan } from '../src/lib/containerLoadPlanner.ts';
import {
  calculateDemurrageDetention,
  evaluateCarrierQuotes,
  getIncotermRule,
  loadCarrierRateCards,
} from '../src/lib/freightQuoteEngine.ts';
import { runQuickFclMonteCarlo } from '../src/lib/insightsMonteCarloHelper.ts';

test('idUtils: generates well-formed, unique crypto-safe IDs', () => {
  const token = createSecureToken(12);
  assert.equal(token.length, 12);
  assert.match(token, /^[a-z0-9]+$/);

  const prefixed = createSecureId('quote', 8);
  assert.match(prefixed, /^quote-\d+-[a-z0-9]{8}$/);

  const code5 = createSecureNumericCode(5);
  assert.equal(code5.length, 5);
  assert.match(code5, /^\d{5}$/);
  assert.ok(Number(code5) >= 10000 && Number(code5) <= 99999);

  const uuid1 = createSecureUuid();
  const uuid2 = createSecureUuid();
  assert.notEqual(uuid1, uuid2);
  assert.match(uuid1, /^[0-9a-f-]{36}$/i);
});

test('dmnEvaluator: FEEL condition matching across strings, ranges, booleans, and disjunctions', () => {
  assert.equal(evaluateInputCondition('anything', '-', 'string').passed, true);
  assert.equal(evaluateInputCondition('', '"20DC"', 'string').passed, false);
  assert.equal(evaluateInputCondition('40HC', '"20DC", "40HC"', 'string').passed, true);
  assert.equal(evaluateInputCondition('40DC', '"20DC", "40HC"', 'string').passed, false);
  assert.equal(evaluateInputCondition(15000, '>= 10000', 'number').passed, true);
  assert.equal(evaluateInputCondition(8000, '[10000..25000]', 'number').passed, false);
  assert.equal(evaluateInputCondition(18000, '[10000..25000]', 'number').passed, true);
  assert.equal(evaluateInputCondition(true, 'true', 'boolean').passed, true);
  assert.equal(evaluateInputCondition(false, 'true', 'boolean').passed, false);
});

test('dmnEvaluator: evaluates FIRST hit policy decision tables accurately', () => {
  const table: DmnDecisionTableDef = {
    id: 'dt-test',
    decisionId: 'Decision_Carrier',
    decisionName: 'Carrier Routing Test',
    hitPolicy: 'FIRST',
    inputs: [
      { id: 'in-1', label: 'Weight (kg)', expression: 'weightKg', typeRef: 'number', allowedValues: [] },
      { id: 'in-2', label: 'Hazmat', expression: 'isHazmat', typeRef: 'boolean', allowedValues: [] },
    ],
    outputs: [
      { id: 'out-1', label: 'Carrier', name: 'carrier', typeRef: 'string' },
      { id: 'out-2', label: 'Priority', name: 'priority', typeRef: 'string' },
    ],
    rules: [
      {
        id: 'r1',
        ruleNumber: 1,
        description: 'DG express rule',
        inputs: ['-', 'true'],
        outputs: ['"Hapag-Lloyd"', '"DG-Express"'],
      },
      {
        id: 'r2',
        ruleNumber: 2,
        description: 'Heavy FCL rule',
        inputs: ['> 18000', 'false'],
        outputs: ['"Maersk"', '"Heavy-FCL"'],
      },
      {
        id: 'r3',
        ruleNumber: 3,
        description: 'Standard rule',
        inputs: ['<= 18000', 'false'],
        outputs: ['"MSC"', '"Standard"'],
      },
    ],
  };

  const dgResult = evaluateDmnDecisionTable(table, { 'in-1': 9000, 'in-2': true });
  assert.equal(dgResult.status, 'SUCCESS');
  assert.equal(dgResult.matchedRules.length, 1);
  assert.equal(dgResult.calculatedOutputs.Carrier, 'Hapag-Lloyd');

  const heavyResult = evaluateDmnDecisionTable(table, { 'in-1': 22000, 'in-2': false });
  assert.equal(heavyResult.status, 'SUCCESS');
  assert.equal(heavyResult.calculatedOutputs.Carrier, 'Maersk');

  const stdResult = evaluateDmnDecisionTable(table, { 'in-1': 12000, 'in-2': false });
  assert.equal(stdResult.status, 'SUCCESS');
  assert.equal(stdResult.calculatedOutputs.Carrier, 'MSC');
});

test('multiModeCustomsCalculator: differentiates US MPF/HMF vs EU CIF/VAT correctly', () => {
  assert.equal(inferDestinationTaxPresetId('USLAX'), 'US');
  assert.equal(inferDestinationTaxPresetId('NLRTM'), 'EU-NL');

  const usResult = calculateCustomsAndVat({
    enabled: true,
    hsCode: '8471.30',
    hsDescription: 'Laptops',
    commercialInvoiceUsd: 100000,
    dutyRatePercent: 0,
    vatRatePercent: 0,
    destinationTaxPresetId: 'US',
    customsBrokerageUsd: 250,
    freightCostUsd: 4000,
    insuranceCostUsd: 500,
    transportMode: 'fcl',
  });
  assert.ok(usResult.mpfUsd > 0, 'US ocean FCL should include MPF');
  assert.ok(usResult.hmfUsd > 0, 'US ocean FCL should include HMF');
  assert.equal(usResult.importVatUsd, 0);

  const euResult = calculateCustomsAndVat({
    enabled: true,
    hsCode: '8504.40',
    hsDescription: 'Power supplies',
    commercialInvoiceUsd: 50000,
    dutyRatePercent: 3.3,
    vatRatePercent: 21,
    destinationTaxPresetId: 'EU-NL',
    customsBrokerageUsd: 195,
    freightCostUsd: 3000,
    insuranceCostUsd: 200,
    transportMode: 'fcl',
  });
  assert.equal(euResult.cifValuationBaseUsd, 53200);
  assert.ok(euResult.customsDutyUsd > 0);
  assert.ok(euResult.importVatUsd > 0);
  assert.equal(euResult.mpfUsd, 0);
  assert.equal(euResult.hmfUsd, 0);
});

test('multiModeCustomsCalculator: LCL and Air chargeable weight logic', () => {
  const lcl = calculateLclFreight({
    volumeCbm: 3.2,
    grossWeightKg: 4800,
    oceanRatePerWmUsd: 95,
    lclBafPerWmUsd: 18,
    originCfsPerWmUsd: 35,
    destCfsPerWmUsd: 42,
    docAndBlFeeUsd: 110,
    pickupAndDeliveryUsd: 260,
    transitDays: 34,
    fcl20DcBenchmarkTotalUsd: 2800,
  });
  assert.equal(lcl.chargeableWm, 4.8);
  assert.equal(lcl.pricingBasis, 'Weight (MT)');
  assert.ok(lcl.totalFreightUsd > 0);

  const air = calculateAirFreight({
    grossWeightKg: 250,
    volumeCbm: 2.0,
    serviceTier: 'express',
    baseRatePerKgUsd: 5.5,
    fuelSurchargePerKgUsd: 0.9,
    securitySurchargePerKgUsd: 0.2,
    awbAndHandlingUsd: 145,
    originDestTransferUsd: 220,
  });
  assert.ok(air.chargeableWeightKg >= 333, 'Air volumetric weight exceeds 250 kg gross');
  assert.equal(air.pricingBasis, 'Volumetric (1:6000)');
  assert.ok(air.totalFreightUsd > 0);
});

test('containerLoadPlanner: evaluates container fit, payload utilization, and recommendations', () => {
  const plan = evaluateContainerLoadPlan({
    presetId: 'euro_pallet',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 140,
    weightKg: 650,
    quantity: 10,
    stackable: false,
    allowRotation: true,
  });

  assert.equal(plan.totalUnits, 10);
  assert.equal(plan.totalWeightKg, 6500);
  assert.ok(plan.totalVolumeCbm > 13);
  assert.ok(
    plan.evaluations['20DC'].containersRequired >= 1 &&
      plan.evaluations['40DC'].containersRequired >= 1 &&
      plan.evaluations['40HC'].containersRequired >= 1
  );
  assert.ok(['20DC', '40DC', '40HC', 'LCL'].includes(plan.recommendedMode));
});

test('freightQuoteEngine: demurrage tiers, incoterms, and carrier quote evaluation', () => {
  const lowRisk = calculateDemurrageDetention({
    carrier: 'Maersk',
    portRegion: 'EU_NORTH',
    equipmentType: '40HC',
    containerCount: 2,
    demurrageFreeDays: 5,
    detentionFreeDays: 7,
    actualPortDwellDays: 4,
    actualEquipmentOutDays: 5,
  });
  assert.equal(lowRisk.totalExposureUsd, 0);
  assert.equal(lowRisk.riskLevel, 'Low');

  const highRisk = calculateDemurrageDetention({
    carrier: 'Maersk',
    portRegion: 'US_WEST',
    equipmentType: '40HC',
    containerCount: 2,
    demurrageFreeDays: 4,
    detentionFreeDays: 5,
    actualPortDwellDays: 14,
    actualEquipmentOutDays: 12,
  });
  assert.equal(highRisk.chargeableDemurrageDays, 10);
  assert.equal(highRisk.chargeableDetentionDays, 7);
  assert.ok(highRisk.totalExposureUsd > 1000);
  assert.notEqual(highRisk.riskLevel, 'Low');

  const cif = getIncotermRule('CIF');
  assert.equal(cif.code, 'CIF');

  const rateCards = loadCarrierRateCards();
  assert.ok(rateCards.length > 0);
  const evaluated = evaluateCarrierQuotes(
    {
      quoteRef: 'QT-TEST-001',
      customerName: 'Test Shipper GmbH',
      tradeLane: rateCards[0].tradeLane,
      equipmentType: '40HC',
      containerCount: 2,
      lclCbm: 0,
      incoterm: 'CIF',
      cargoValueUsd: 80000,
      markupMode: 'percent',
      markupValue: 14,
      disruptionSurchargeUsd: 0,
      routeDelayBufferDays: 0,
      includeMarineInsurance: true,
      validityDays: 14,
      notes: 'Unit test quote',
    },
    rateCards
  );
  assert.ok(evaluated.length > 0);
  assert.ok(evaluated[0].sellTotalUsd > evaluated[0].buyTotalUsd);
});

test('insightsMonteCarloHelper: produces ordered percentiles and bounded probabilities', () => {
  const { config, result } = runQuickFclMonteCarlo({
    presetIndex: 0,
    fclVolume: 8,
    iterations: 200,
    equipmentType: 'FCL',
  });
  assert.equal(config.iterations, 200);
  assert.equal(result.samplesCount, 200);
  assert.ok(result.min <= result.p50);
  assert.ok(result.p50 <= result.p90);
  assert.ok(result.p90 <= result.p99);
  assert.ok(result.p99 <= result.max);
  assert.ok(result.riskPercentage >= 0 && result.riskPercentage <= 100);
  assert.ok(Math.abs(result.riskPercentage + result.onTimePercentage - 100) < 0.01);
});

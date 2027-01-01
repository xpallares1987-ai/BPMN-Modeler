import test from 'node:test';
import assert from 'node:assert/strict';
import { fclExportBpmn } from '../src/data/examples/bpmn/fcl-export';
import { DmnDecisionTableDef } from '../src/lib/dmn/dmnEvaluator';
import {
  DEFAULT_SIMULATION_PAYLOAD,
  parseBpmnSimulationGraph,
  runBpmnStepSimulation,
  validateSimulationGsid,
} from '../src/lib/bpmnStepSimulator';

const CARRIER_SELECTION_TABLE: DmnDecisionTableDef = {
  id: 'DecisionTable_14w3a45',
  decisionId: 'Decision_13kxt8',
  decisionName: 'Carrier Selection',
  hitPolicy: 'UNIQUE',
  inputs: [
    { id: 'Input_1', label: 'POL', expression: 'POL', typeRef: 'string', allowedValues: ['CNSHA', 'DEHAM', 'SGSIN'] },
    { id: 'Input_2', label: 'POD', expression: 'POD', typeRef: 'string', allowedValues: ['ESBCN', 'USNYC', 'NLRTM'] },
    { id: 'Input_3', label: 'ContainerType', expression: 'ContainerType', typeRef: 'string', allowedValues: ['40HC', '20DC'] },
  ],
  outputs: [
    { id: 'Output_1', name: 'CarrierName', label: 'CarrierName', typeRef: 'string' },
    { id: 'Output_2', name: 'TransitTime', label: 'TransitTime', typeRef: 'integer' },
    { id: 'Output_3', name: 'BaseRateUSD', label: 'BaseRateUSD', typeRef: 'integer' },
  ],
  rules: [
    { id: 'DecisionRule_1', ruleNumber: 1, description: '', inputs: ['"CNSHA"', '"ESBCN"', '"40HC"'], outputs: ['"MSC"', '32', '3200'] },
    { id: 'DecisionRule_2', ruleNumber: 2, description: '', inputs: ['"CNSHA"', '"ESBCN"', '"20DC"'], outputs: ['"Maersk"', '30', '1800'] },
    { id: 'DecisionRule_3', ruleNumber: 3, description: '', inputs: ['"DEHAM"', '"USNYC"', '"40HC"'], outputs: ['"Hapag-Lloyd"', '14', '2100'] },
    { id: 'DecisionRule_4', ruleNumber: 4, description: '', inputs: ['"SGSIN"', '"NLRTM"', '"40HC"'], outputs: ['"CMA CGM"', '28', '2800'] },
  ],
};

test('bpmnStepSimulator: parses FCL Export BPMN into ordered step-by-step trace', () => {
  const graph = parseBpmnSimulationGraph(fclExportBpmn);
  assert.equal(graph.startNodeId, 'StartEvent_1');
  assert.equal(graph.nodes.size, 12);

  const trace = runBpmnStepSimulation(fclExportBpmn, CARRIER_SELECTION_TABLE, DEFAULT_SIMULATION_PAYLOAD);
  assert.equal(trace.steps.length, 12);
  assert.equal(trace.steps[0].node.id, 'StartEvent_1');
  assert.equal(trace.steps[2].node.name, 'Validate GSID');
  assert.equal(trace.steps[2].triggersGsidValidation, true);
  assert.equal(trace.steps[2].status, 'ok');
  assert.equal(trace.steps[3].node.name, 'Select Ocean Carrier');
  assert.equal(trace.steps[3].triggersDmn, true);
  assert.equal(trace.selectedCarrier, 'MSC');
  assert.equal(trace.transitDays, 32);
  assert.equal(trace.baseRateUsd, 3200);
  assert.equal(trace.steps[3].variablesDelta.CarrierName, 'MSC');
  assert.equal(trace.steps[4].variablesSnapshot.CarrierName, 'MSC');
  assert.equal(trace.steps[11].node.id, 'EndEvent_1');
});

test('bpmnStepSimulator: validates GSID format and Spain duplicate forwarding ref compliance', () => {
  const validTrace = validateSimulationGsid(DEFAULT_SIMULATION_PAYLOAD);
  assert.equal(validTrace.valid, true);
  assert.equal(validTrace.extractedPortHint, 'CNSHA');

  const invalidTrace = validateSimulationGsid({
    ...DEFAULT_SIMULATION_PAYLOAD,
    gsid: 'BAD-12',
  });
  assert.equal(invalidTrace.valid, false);

  const esDuplicateTrace = validateSimulationGsid({
    ...DEFAULT_SIMULATION_PAYLOAD,
    simulateDuplicateEsRef: true,
  });
  assert.equal(esDuplicateTrace.valid, false);

  const simWithError = runBpmnStepSimulation(fclExportBpmn, CARRIER_SELECTION_TABLE, {
    ...DEFAULT_SIMULATION_PAYLOAD,
    gsid: 'BAD-12',
  });
  assert.equal(simWithError.steps[2].status, 'error');
  assert.equal(simWithError.haltedAtStepIndex, 2);
});

test('bpmnStepSimulator: switches DMN carrier match dynamically and handles NO_MATCH lanes', () => {
  const maerskTrace = runBpmnStepSimulation(fclExportBpmn, CARRIER_SELECTION_TABLE, {
    ...DEFAULT_SIMULATION_PAYLOAD,
    containerType: '20DC',
  });
  assert.equal(maerskTrace.selectedCarrier, 'Maersk');
  assert.equal(maerskTrace.baseRateUsd, 1800);
  assert.equal(maerskTrace.dmnEvaluation?.matchedRules[0]?.rule.ruleNumber, 2);

  const unmatchedTrace = runBpmnStepSimulation(fclExportBpmn, CARRIER_SELECTION_TABLE, {
    ...DEFAULT_SIMULATION_PAYLOAD,
    pol: 'USLAX',
    pod: 'JPYOK',
    containerType: '40RF',
  });
  assert.equal(unmatchedTrace.selectedCarrier, null);
  assert.equal(unmatchedTrace.dmnEvaluation?.status, 'NO_MATCH');
  assert.equal(unmatchedTrace.steps[3].status, 'warning');
});

test('bpmnStepSimulator: branches exclusive gateways using conditionExpression and skips untaken path', () => {
  const branchingBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_Branch">
  <bpmn:process id="Proc_Branch">
    <bpmn:startEvent id="Start_1" name="Start" />
    <bpmn:userTask id="Intake_1" name="Receive Booking Request" />
    <bpmn:exclusiveGateway id="Gw_1" name="Hazardous?" />
    <bpmn:task id="Task_DG" name="DG Inspection" />
    <bpmn:task id="Task_Std" name="Standard Release" />
    <bpmn:endEvent id="End_1" name="Done" />
    <bpmn:sequenceFlow id="F1" sourceRef="Start_1" targetRef="Intake_1" />
    <bpmn:sequenceFlow id="F2" sourceRef="Intake_1" targetRef="Gw_1" />
    <bpmn:sequenceFlow id="F_DG" name="Hazmat" sourceRef="Gw_1" targetRef="Task_DG">
      <bpmn:conditionExpression>IsHazardous == true</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="F_Std" name="Standard" sourceRef="Gw_1" targetRef="Task_Std">
      <bpmn:conditionExpression>IsHazardous == false</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="F_End1" sourceRef="Task_DG" targetRef="End_1" />
    <bpmn:sequenceFlow id="F_End2" sourceRef="Task_Std" targetRef="End_1" />
  </bpmn:process>
</bpmn:definitions>`;

  const hazmatTrace = runBpmnStepSimulation(branchingBpmn, CARRIER_SELECTION_TABLE, {
    ...DEFAULT_SIMULATION_PAYLOAD,
    isHazardous: true,
  });
  const visitedIds = hazmatTrace.steps.map((s) => s.node.id);
  assert.ok(visitedIds.includes('Task_DG'));
  assert.ok(!visitedIds.includes('Task_Std'));
  assert.ok(hazmatTrace.skippedNodeIds.includes('Task_Std'));
  assert.ok(hazmatTrace.skippedFlowIds.includes('F_Std'));
});

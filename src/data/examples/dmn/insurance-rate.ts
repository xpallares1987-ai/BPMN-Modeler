export const cargoInsuranceRateDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Insurance_Rate_Definitions" name="Insurance Rate Assessment" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="InsuranceRateDecision" name="Determine Insurance Rate">
    <decisionTable id="DecisionTable_1" hitPolicy="FIRST">
      <input id="Input_1" label="Commodity Type">
        <inputExpression id="InputExpression_1" typeRef="string">
          <text>CommodityType</text>
        </inputExpression>
      </input>
      <input id="Input_2" label="Transport Mode">
        <inputExpression id="InputExpression_2" typeRef="string">
          <text>TransportMode</text>
        </inputExpression>
      </input>
      <output id="Output_1" label="Insurance Rate (%)" name="InsuranceRate" typeRef="number" />
      <rule id="Rule_1">
        <inputEntry id="InputEntry_1_1">
          <text>"Electronics"</text>
        </inputEntry>
        <inputEntry id="InputEntry_1_2">
          <text>"Air"</text>
        </inputEntry>
        <outputEntry id="OutputEntry_1">
          <text>1.5</text>
        </outputEntry>
      </rule>
      <rule id="Rule_2">
        <inputEntry id="InputEntry_2_1">
          <text>"Electronics"</text>
        </inputEntry>
        <inputEntry id="InputEntry_2_2">
          <text>"Ocean"</text>
        </inputEntry>
        <outputEntry id="OutputEntry_2">
          <text>2.0</text>
        </outputEntry>
      </rule>
      <rule id="Rule_3">
        <inputEntry id="InputEntry_3_1">
          <text>"General Cargo"</text>
        </inputEntry>
        <inputEntry id="InputEntry_3_2">
          <text>-</text>
        </inputEntry>
        <outputEntry id="OutputEntry_3">
          <text>0.5</text>
        </outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram>
      <dmndi:DMNShape dmnElementRef="InsuranceRateDecision">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

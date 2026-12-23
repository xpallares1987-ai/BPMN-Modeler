export const carrierSelectionDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_0l8y29g" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_13kxt8" name="Carrier Selection">
    <decisionTable id="DecisionTable_14w3a45" hitPolicy="UNIQUE">
      <input id="Input_1" label="POL">
        <inputExpression id="InputExpression_1" typeRef="string">
          <text>POL</text>
        </inputExpression>
      </input>
      <input id="Input_2" label="POD">
        <inputExpression id="InputExpression_2" typeRef="string">
          <text>POD</text>
        </inputExpression>
      </input>
      <input id="Input_3" label="ContainerType">
        <inputExpression id="InputExpression_3" typeRef="string">
          <text>ContainerType</text>
        </inputExpression>
      </input>
      <output id="Output_1" label="CarrierName" name="CarrierName" typeRef="string" />
      <output id="Output_2" label="TransitTime" name="TransitTime" typeRef="integer" />
      <output id="Output_3" label="BaseRateUSD" name="BaseRateUSD" typeRef="integer" />
      <rule id="DecisionRule_1">
        <inputEntry id="UnaryTests_1"><text>"CNSHA"</text></inputEntry>
        <inputEntry id="UnaryTests_2"><text>"ESBCN"</text></inputEntry>
        <inputEntry id="UnaryTests_3"><text>"40HC"</text></inputEntry>
        <outputEntry id="LiteralExpression_1"><text>"MSC"</text></outputEntry>
        <outputEntry id="LiteralExpression_2"><text>32</text></outputEntry>
        <outputEntry id="LiteralExpression_3"><text>3200</text></outputEntry>
      </rule>
      <rule id="DecisionRule_2">
        <inputEntry id="UnaryTests_2_1"><text>"CNSHA"</text></inputEntry>
        <inputEntry id="UnaryTests_2_2"><text>"ESBCN"</text></inputEntry>
        <inputEntry id="UnaryTests_2_3"><text>"20DC"</text></inputEntry>
        <outputEntry id="LiteralExpression_2_1"><text>"Maersk"</text></outputEntry>
        <outputEntry id="LiteralExpression_2_2"><text>30</text></outputEntry>
        <outputEntry id="LiteralExpression_2_3"><text>1800</text></outputEntry>
      </rule>
      <rule id="DecisionRule_3">
        <inputEntry id="UnaryTests_3_1"><text>"DEHAM"</text></inputEntry>
        <inputEntry id="UnaryTests_3_2"><text>"USNYC"</text></inputEntry>
        <inputEntry id="UnaryTests_3_3"><text>"40HC"</text></inputEntry>
        <outputEntry id="LiteralExpression_3_1"><text>"Hapag-Lloyd"</text></outputEntry>
        <outputEntry id="LiteralExpression_3_2"><text>14</text></outputEntry>
        <outputEntry id="LiteralExpression_3_3"><text>2100</text></outputEntry>
      </rule>
      <rule id="DecisionRule_4">
        <inputEntry id="UnaryTests_4_1"><text>"SGSIN"</text></inputEntry>
        <inputEntry id="UnaryTests_4_2"><text>"NLRTM"</text></inputEntry>
        <inputEntry id="UnaryTests_4_3"><text>"40HC"</text></inputEntry>
        <outputEntry id="LiteralExpression_4_1"><text>"CMA CGM"</text></outputEntry>
        <outputEntry id="LiteralExpression_4_2"><text>28</text></outputEntry>
        <outputEntry id="LiteralExpression_4_3"><text>2800</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_153b87q">
      <dmndi:DMNShape id="DMNShape_1q8z9b8" dmnElementRef="Decision_13kxt8">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

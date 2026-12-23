export const freightFeeCalculationDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="Definitions_FreightFee" name="Freight Fee Calculation" namespace="http://camunda.org/schema/1.0/dmn" exporter="dmn-js (https://demo.bpmn.io/dmn)" exporterVersion="17.10.1">
  <decision id="Decision_FreightFee" name="Calculate Freight Fee">
    <decisionTable id="DecisionTable_FreightFee" hitPolicy="UNIQUE">
      <input id="InputClause_Route" label="Route Type">
        <inputExpression id="LiteralExpression_Route" typeRef="string">
          <text>routeType</text>
        </inputExpression>
      </input>
      <input id="InputClause_Weight" label="Weight (kg)">
        <inputExpression id="LiteralExpression_Weight" typeRef="integer">
          <text>weightKg</text>
        </inputExpression>
      </input>
      <output id="OutputClause_Fee" label="Base Fee ($)" name="baseFee" typeRef="integer" />
      <rule id="DecisionRule_1">
        <inputEntry id="UnaryTests_1">
          <text>"Domestic"</text>
        </inputEntry>
        <inputEntry id="UnaryTests_2">
          <text>&lt; 1000</text>
        </inputEntry>
        <outputEntry id="LiteralExpression_1">
          <text>500</text>
        </outputEntry>
      </rule>
      <rule id="DecisionRule_2">
        <inputEntry id="UnaryTests_3">
          <text>"Domestic"</text>
        </inputEntry>
        <inputEntry id="UnaryTests_4">
          <text>&gt;= 1000</text>
        </inputEntry>
        <outputEntry id="LiteralExpression_2">
          <text>1200</text>
        </outputEntry>
      </rule>
      <rule id="DecisionRule_3">
        <inputEntry id="UnaryTests_5">
          <text>"International"</text>
        </inputEntry>
        <inputEntry id="UnaryTests_6">
          <text>&lt; 1000</text>
        </inputEntry>
        <outputEntry id="LiteralExpression_3">
          <text>1500</text>
        </outputEntry>
      </rule>
      <rule id="DecisionRule_4">
        <inputEntry id="UnaryTests_7">
          <text>"International"</text>
        </inputEntry>
        <inputEntry id="UnaryTests_8">
          <text>&gt;= 1000</text>
        </inputEntry>
        <outputEntry id="LiteralExpression_4">
          <text>3000</text>
        </outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>`;

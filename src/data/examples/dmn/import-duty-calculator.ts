export const importDutyCalculatorDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_DutyCalc" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Duty" name="Import Duty Calculator">
    <decisionTable id="DecisionTable_Duty" hitPolicy="UNIQUE">
      <input id="Input_HS" label="HS Code Group">
        <inputExpression id="InputExpr_HS" typeRef="string">
          <text>HS_Code_Group</text>
        </inputExpression>
      </input>
      <input id="Input_FTA" label="Free Trade Agreement?">
        <inputExpression id="InputExpr_FTA" typeRef="boolean">
          <text>Has_FTA</text>
        </inputExpression>
      </input>
      <output id="Output_Duty" label="Duty Percentage" name="DutyPercentage" typeRef="integer" />
      <rule id="Rule_1">
        <inputEntry id="In_1_1">
          <text>"Electronics"</text>
        </inputEntry>
        <inputEntry id="In_1_2">
          <text>false</text>
        </inputEntry>
        <outputEntry id="Out_1">
          <text>10</text>
        </outputEntry>
      </rule>
      <rule id="Rule_2">
        <inputEntry id="In_2_1">
          <text>"Textiles"</text>
        </inputEntry>
        <inputEntry id="In_2_2">
          <text>false</text>
        </inputEntry>
        <outputEntry id="Out_2">
          <text>15</text>
        </outputEntry>
      </rule>
      <rule id="Rule_3">
        <inputEntry id="In_3_1">
          <text>-</text>
        </inputEntry>
        <inputEntry id="In_3_2">
          <text>true</text>
        </inputEntry>
        <outputEntry id="Out_3">
          <text>0</text>
        </outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram>
      <dmndi:DMNShape dmnElementRef="Decision_Duty">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

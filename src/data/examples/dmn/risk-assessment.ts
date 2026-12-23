export const riskAssessmentDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_Risk" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Risk" name="Customs Risk Assessment">
    <decisionTable id="DecisionTable_Risk" hitPolicy="FIRST">
      <input id="Input_Commodity" label="CommodityType">
        <inputExpression id="InputExpr_Commodity" typeRef="string">
          <text>CommodityType</text>
        </inputExpression>
      </input>
      <input id="Input_Origin" label="OriginCountry">
        <inputExpression id="InputExpr_Origin" typeRef="string">
          <text>OriginCountry</text>
        </inputExpression>
      </input>
      <output id="Output_Inspection" label="InspectionRequired" name="InspectionRequired" typeRef="boolean" />
      <output id="Output_RiskLevel" label="RiskLevel" name="RiskLevel" typeRef="string" />
      
      <rule id="Rule_1">
        <inputEntry id="In_1_1"><text>"Chemicals"</text></inputEntry>
        <inputEntry id="In_1_2"><text>"CN"</text></inputEntry>
        <outputEntry id="Out_1_1"><text>true</text></outputEntry>
        <outputEntry id="Out_1_2"><text>"HIGH"</text></outputEntry>
      </rule>
      <rule id="Rule_2">
        <inputEntry id="In_2_1"><text>"Electronics"</text></inputEntry>
        <inputEntry id="In_2_2"><text>"TW"</text></inputEntry>
        <outputEntry id="Out_2_1"><text>false</text></outputEntry>
        <outputEntry id="Out_2_2"><text>"LOW"</text></outputEntry>
      </rule>
      <rule id="Rule_3">
        <inputEntry id="In_3_1"><text>"Foodstuffs"</text></inputEntry>
        <inputEntry id="In_3_2"><text>"BR"</text></inputEntry>
        <outputEntry id="Out_3_1"><text>true</text></outputEntry>
        <outputEntry id="Out_3_2"><text>"MEDIUM"</text></outputEntry>
      </rule>
      <rule id="Rule_4">
        <inputEntry id="In_4_1"><text></text></inputEntry>
        <inputEntry id="In_4_2"><text></text></inputEntry>
        <outputEntry id="Out_4_1"><text>false</text></outputEntry>
        <outputEntry id="Out_4_2"><text>"LOW"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Risk">
      <dmndi:DMNShape id="DMNShape_Risk" dmnElementRef="Decision_Risk">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

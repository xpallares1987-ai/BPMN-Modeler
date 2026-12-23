export const freightRateRoutingDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_Routing" name="Freight Rate Routing Optimization" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Routing" name="LCL / FCL Routing Optimization">
    <decisionTable id="DecisionTable_Routing" hitPolicy="FIRST">
      <input id="Input_LoadType" label="Load Type (LCL / FCL)">
        <inputExpression id="InputExpr_LoadType" typeRef="string">
          <text>LoadType</text>
        </inputExpression>
      </input>
      <input id="Input_Priority" label="Urgency Priority">
        <inputExpression id="InputExpr_Priority" typeRef="string">
          <text>Priority</text>
        </inputExpression>
      </input>
      <output id="Output_Route" label="Recommended Route" name="RecommendedRoute" typeRef="string" />
      <output id="Output_Carrier" label="Carrier Class" name="CarrierClass" typeRef="string" />
      <output id="Output_Cost" label="Est. Cost Multiplier" name="CostMultiplier" typeRef="number" />
      
      <rule id="Rule_R1">
        <inputEntry id="In_R1_1"><text>"LCL"</text></inputEntry>
        <inputEntry id="In_R1_2"><text>"Urgent"</text></inputEntry>
        <outputEntry id="Out_R1_1"><text>"Air Freight Direct"</text></outputEntry>
        <outputEntry id="Out_R1_2"><text>"Tier 1 Airline"</text></outputEntry>
        <outputEntry id="Out_R1_3"><text>3.5</text></outputEntry>
      </rule>
      <rule id="Rule_R2">
        <inputEntry id="In_R2_1"><text>"LCL"</text></inputEntry>
        <inputEntry id="In_R2_2"><text>"Standard"</text></inputEntry>
        <outputEntry id="Out_R2_1"><text>"Ocean Freight Consolidation"</text></outputEntry>
        <outputEntry id="Out_R2_2"><text>"NVOCC Alliance"</text></outputEntry>
        <outputEntry id="Out_R2_3"><text>1.0</text></outputEntry>
      </rule>
      <rule id="Rule_R3">
        <inputEntry id="In_R3_1"><text>"FCL"</text></inputEntry>
        <inputEntry id="In_R3_2"><text>"Urgent"</text></inputEntry>
        <outputEntry id="Out_R3_1"><text>"Ocean Express (Fast Transit)"</text></outputEntry>
        <outputEntry id="Out_R3_2"><text>"Premium Ocean Carrier"</text></outputEntry>
        <outputEntry id="Out_R3_3"><text>1.5</text></outputEntry>
      </rule>
      <rule id="Rule_R4">
        <inputEntry id="In_R4_1"><text>"FCL"</text></inputEntry>
        <inputEntry id="In_R4_2"><text>"Standard"</text></inputEntry>
        <outputEntry id="Out_R4_1"><text>"Ocean Standard (Transshipment allowed)"</text></outputEntry>
        <outputEntry id="Out_R4_2"><text>"Value Ocean Carrier"</text></outputEntry>
        <outputEntry id="Out_R4_3"><text>0.8</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Routing">
      <dmndi:DMNShape id="DMNShape_Routing" dmnElementRef="Decision_Routing">
        <dc:Bounds height="80" width="180" x="160" y="80" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

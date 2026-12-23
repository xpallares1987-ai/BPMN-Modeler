export const containerDemurrageDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_Demurrage" name="Demurrage and Detention Rules" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Demurrage" name="Port Demurrage &amp; Detention Calculation">
    <decisionTable id="DecisionTable_Demurrage" hitPolicy="FIRST">
      <input id="Input_Equipment" label="Equipment / Container Type">
        <inputExpression id="InputExpr_Equipment" typeRef="string">
          <text>ContainerType</text>
        </inputExpression>
      </input>
      <input id="Input_CustomerTier" label="Customer Account Tier">
        <inputExpression id="InputExpr_CustomerTier" typeRef="string">
          <text>CustomerTier</text>
        </inputExpression>
      </input>
      <output id="Output_FreeDays" label="Free Days Standard" name="FreeDays" typeRef="number" />
      <output id="Output_DailyRateTier1" label="Daily Rate Days 1-5 (USD)" name="DailyRateTier1USD" typeRef="number" />
      <output id="Output_DailyRateTier2" label="Daily Rate Days 6+ (USD)" name="DailyRateTier2USD" typeRef="number" />
      <output id="Output_BillingPolicy" label="Detention Billing Policy" name="BillingPolicy" typeRef="string" />

      <rule id="Rule_Dem_1">
        <inputEntry id="In_Dem1_1"><text>"20DC", "40DC", "40HC"</text></inputEntry>
        <inputEntry id="In_Dem1_2"><text>"VIP / Global Contract"</text></inputEntry>
        <outputEntry id="Out_Dem1_1"><text>14</text></outputEntry>
        <outputEntry id="Out_Dem1_2"><text>75</text></outputEntry>
        <outputEntry id="Out_Dem1_3"><text>140</text></outputEntry>
        <outputEntry id="Out_Dem1_4"><text>"Extended Free Time Included"</text></outputEntry>
      </rule>

      <rule id="Rule_Dem_2">
        <inputEntry id="In_Dem2_1"><text>"20DC", "40DC", "40HC"</text></inputEntry>
        <inputEntry id="In_Dem2_2"><text>"Standard"</text></inputEntry>
        <outputEntry id="Out_Dem2_1"><text>7</text></outputEntry>
        <outputEntry id="Out_Dem2_2"><text>95</text></outputEntry>
        <outputEntry id="Out_Dem2_3"><text>175</text></outputEntry>
        <outputEntry id="Out_Dem2_4"><text>"Standard Carrier Tariff"</text></outputEntry>
      </rule>

      <rule id="Rule_Dem_3">
        <inputEntry id="In_Dem3_1"><text>"Reefer (20RF / 40RH)"</text></inputEntry>
        <inputEntry id="In_Dem3_2"><text>-</text></inputEntry>
        <outputEntry id="Out_Dem3_1"><text>4</text></outputEntry>
        <outputEntry id="Out_Dem3_2"><text>220</text></outputEntry>
        <outputEntry id="Out_Dem3_3"><text>380</text></outputEntry>
        <outputEntry id="Out_Dem3_4"><text>"Includes Active Electricity Plug-in Surcharge"</text></outputEntry>
      </rule>

      <rule id="Rule_Dem_4">
        <inputEntry id="In_Dem4_1"><text>"Special Equipment (Open Top / Flat Rack)"</text></inputEntry>
        <inputEntry id="In_Dem4_2"><text>-</text></inputEntry>
        <outputEntry id="Out_Dem4_1"><text>5</text></outputEntry>
        <outputEntry id="Out_Dem4_2"><text>160</text></outputEntry>
        <outputEntry id="Out_Dem4_3"><text>290</text></outputEntry>
        <outputEntry id="Out_Dem4_4"><text>"Out-of-Gauge Yard Surcharge Applies"</text></outputEntry>
      </rule>

      <rule id="Rule_Dem_Default">
        <inputEntry id="In_DemD_1"><text></text></inputEntry>
        <inputEntry id="In_DemD_2"><text></text></inputEntry>
        <outputEntry id="Out_DemD_1"><text>5</text></outputEntry>
        <outputEntry id="Out_DemD_2"><text>100</text></outputEntry>
        <outputEntry id="Out_DemD_3"><text>180</text></outputEntry>
        <outputEntry id="Out_DemD_4"><text>"General Tariff"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Demurrage">
      <dmndi:DMNShape id="DMNShape_Demurrage" dmnElementRef="Decision_Demurrage">
        <dc:Bounds height="80" width="220" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

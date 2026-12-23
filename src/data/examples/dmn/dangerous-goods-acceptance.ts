export const dangerousGoodsAcceptanceDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_DGAcceptance" name="Dangerous Goods Acceptance Matrix" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_DGAcceptance" name="DG Modal Acceptance &amp; Surcharge Rules">
    <decisionTable id="DecisionTable_DGAcceptance" hitPolicy="FIRST">
      <input id="Input_DGClass" label="Hazard Class">
        <inputExpression id="InputExpr_DGClass" typeRef="string">
          <text>HazardClass</text>
        </inputExpression>
      </input>
      <input id="Input_PackingGroup" label="Packing Group">
        <inputExpression id="InputExpr_PackingGroup" typeRef="string">
          <text>PackingGroup</text>
        </inputExpression>
      </input>
      <input id="Input_TransportMode" label="Transport Mode">
        <inputExpression id="InputExpr_TransportMode" typeRef="string">
          <text>TransportMode</text>
        </inputExpression>
      </input>
      <output id="Output_Status" label="Acceptance Status" name="AcceptanceStatus" typeRef="string" />
      <output id="Output_EmergencyCode" label="Emergency Response Code" name="EmergencyResponseCode" typeRef="string" />
      <output id="Output_SurchargeUSD" label="DG Surcharge (USD)" name="DGSurchargeUSD" typeRef="number" />

      <rule id="Rule_DG1">
        <inputEntry id="In_DG1_1"><text>"Class 1 - Explosives"</text></inputEntry>
        <inputEntry id="In_DG1_2"><text>-</text></inputEntry>
        <inputEntry id="In_DG1_3"><text>"Air"</text></inputEntry>
        <outputEntry id="Out_DG1_1"><text>"PROHIBITED - Passenger &amp; CAO"</text></outputEntry>
        <outputEntry id="Out_DG1_2"><text>"ERG-112 (Explosives Special)"</text></outputEntry>
        <outputEntry id="Out_DG1_3"><text>0</text></outputEntry>
      </rule>

      <rule id="Rule_DG2">
        <inputEntry id="In_DG2_1"><text>"Class 3 - Flammable Liquids"</text></inputEntry>
        <inputEntry id="In_DG2_2"><text>"PG I"</text></inputEntry>
        <inputEntry id="In_DG2_3"><text>"Air"</text></inputEntry>
        <outputEntry id="Out_DG2_1"><text>"Cargo Aircraft Only (CAO)"</text></outputEntry>
        <outputEntry id="Out_DG2_2"><text>"ERG-128 (Flammables)"</text></outputEntry>
        <outputEntry id="Out_DG2_3"><text>450</text></outputEntry>
      </rule>

      <rule id="Rule_DG3">
        <inputEntry id="In_DG3_1"><text>"Class 3 - Flammable Liquids"</text></inputEntry>
        <inputEntry id="In_DG3_2"><text>"PG II", "PG III"</text></inputEntry>
        <inputEntry id="In_DG3_3"><text>-</text></inputEntry>
        <outputEntry id="Out_DG3_1"><text>"ACCEPTED (Standard DG Stowage)"</text></outputEntry>
        <outputEntry id="Out_DG3_2"><text>"ERG-128 (Flammables)"</text></outputEntry>
        <outputEntry id="Out_DG3_3"><text>250</text></outputEntry>
      </rule>

      <rule id="Rule_DG4">
        <inputEntry id="In_DG4_1"><text>"Class 7 - Radioactive"</text></inputEntry>
        <inputEntry id="In_DG4_2"><text>-</text></inputEntry>
        <inputEntry id="In_DG4_3"><text>-</text></inputEntry>
        <outputEntry id="Out_DG4_1"><text>"SPECIAL PORT &amp; CARRIER PERMIT REQUIRED"</text></outputEntry>
        <outputEntry id="Out_DG4_2"><text>"ERG-163 (Radioactive Materials)"</text></outputEntry>
        <outputEntry id="Out_DG4_3"><text>1200</text></outputEntry>
      </rule>

      <rule id="Rule_DG5">
        <inputEntry id="In_DG5_1"><text>"Class 9 - Lithium Batteries (UN3480/UN3481)"</text></inputEntry>
        <inputEntry id="In_DG5_2"><text>"PG II"</text></inputEntry>
        <inputEntry id="In_DG5_3"><text>"Air"</text></inputEntry>
        <outputEntry id="Out_DG5_1"><text>"ACCEPTED (Section IB / Section II Compliance)"</text></outputEntry>
        <outputEntry id="Out_DG5_2"><text>"ERG-147 (Lithium Batteries)"</text></outputEntry>
        <outputEntry id="Out_DG5_3"><text>180</text></outputEntry>
      </rule>

      <rule id="Rule_DG_Default">
        <inputEntry id="In_DGD_1"><text></text></inputEntry>
        <inputEntry id="In_DGD_2"><text></text></inputEntry>
        <inputEntry id="In_DGD_3"><text></text></inputEntry>
        <outputEntry id="Out_DGD_1"><text>"STANDARD HAZMAT ACCEPTANCE"</text></outputEntry>
        <outputEntry id="Out_DGD_2"><text>"ERG-171 (General HazMat)"</text></outputEntry>
        <outputEntry id="Out_DGD_3"><text>150</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_DGAcceptance">
      <dmndi:DMNShape id="DMNShape_DGAcceptance" dmnElementRef="Decision_DGAcceptance">
        <dc:Bounds height="80" width="220" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

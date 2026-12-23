export const carbonEmissionCalculatorDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_Carbon" name="Scope 3 Carbon Emission Calculator" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Carbon" name="Carbon Emission Calculator">
    <decisionTable id="DecisionTable_Carbon" hitPolicy="FIRST">
      <input id="Input_TransportMode" label="Transport Mode">
        <inputExpression id="InputExpr_TransportMode" typeRef="string">
          <text>TransportMode</text>
        </inputExpression>
      </input>
      <input id="Input_FuelType" label="Fuel Type">
        <inputExpression id="InputExpr_FuelType" typeRef="string">
          <text>FuelType</text>
        </inputExpression>
      </input>
      <output id="Output_CO2_Per_TEU" label="CO2 (kg) per TEU-km" name="CO2PerTEUKm" typeRef="number" />
      <output id="Output_GreenRating" label="Green Rating" name="GreenRating" typeRef="string" />
      
      <rule id="Rule_C1">
        <inputEntry id="In_C1_1"><text>"Ocean"</text></inputEntry>
        <inputEntry id="In_C1_2"><text>"HFO (Heavy Fuel Oil)"</text></inputEntry>
        <outputEntry id="Out_C1_1"><text>0.015</text></outputEntry>
        <outputEntry id="Out_C1_2"><text>"D"</text></outputEntry>
      </rule>
      <rule id="Rule_C2">
        <inputEntry id="In_C2_1"><text>"Ocean"</text></inputEntry>
        <inputEntry id="In_C2_2"><text>"MGO (Marine Gas Oil)"</text></inputEntry>
        <outputEntry id="Out_C2_1"><text>0.013</text></outputEntry>
        <outputEntry id="Out_C2_2"><text>"C"</text></outputEntry>
      </rule>
      <rule id="Rule_C3">
        <inputEntry id="In_C3_1"><text>"Ocean"</text></inputEntry>
        <inputEntry id="In_C3_2"><text>"LNG"</text></inputEntry>
        <outputEntry id="Out_C3_1"><text>0.010</text></outputEntry>
        <outputEntry id="Out_C3_2"><text>"B"</text></outputEntry>
      </rule>
      <rule id="Rule_C4">
        <inputEntry id="In_C4_1"><text>"Ocean"</text></inputEntry>
        <inputEntry id="In_C4_2"><text>"Green Methanol"</text></inputEntry>
        <outputEntry id="Out_C4_1"><text>0.002</text></outputEntry>
        <outputEntry id="Out_C4_2"><text>"A+"</text></outputEntry>
      </rule>
      <rule id="Rule_C5">
        <inputEntry id="In_C5_1"><text>"Air"</text></inputEntry>
        <inputEntry id="In_C5_2"><text>"Jet-A"</text></inputEntry>
        <outputEntry id="Out_C5_1"><text>0.500</text></outputEntry>
        <outputEntry id="Out_C5_2"><text>"F"</text></outputEntry>
      </rule>
      <rule id="Rule_C6">
        <inputEntry id="In_C6_1"><text>"Air"</text></inputEntry>
        <inputEntry id="In_C6_2"><text>"SAF (Sustainable Aviation Fuel)"</text></inputEntry>
        <outputEntry id="Out_C6_1"><text>0.100</text></outputEntry>
        <outputEntry id="Out_C6_2"><text>"B"</text></outputEntry>
      </rule>
      <rule id="Rule_C7">
        <inputEntry id="In_C7_1"><text>"Rail"</text></inputEntry>
        <inputEntry id="In_C7_2"><text>"Diesel"</text></inputEntry>
        <outputEntry id="Out_C7_1"><text>0.025</text></outputEntry>
        <outputEntry id="Out_C7_2"><text>"C"</text></outputEntry>
      </rule>
      <rule id="Rule_C8">
        <inputEntry id="In_C8_1"><text>"Rail"</text></inputEntry>
        <inputEntry id="In_C8_2"><text>"Electric"</text></inputEntry>
        <outputEntry id="Out_C8_1"><text>0.005</text></outputEntry>
        <outputEntry id="Out_C8_2"><text>"A"</text></outputEntry>
      </rule>
      <rule id="Rule_C9">
        <inputEntry id="In_C9_1"><text>"Road"</text></inputEntry>
        <inputEntry id="In_C9_2"><text>"Diesel"</text></inputEntry>
        <outputEntry id="Out_C9_1"><text>0.050</text></outputEntry>
        <outputEntry id="Out_C9_2"><text>"D"</text></outputEntry>
      </rule>
      <rule id="Rule_C10">
        <inputEntry id="In_C10_1"><text>"Road"</text></inputEntry>
        <inputEntry id="In_C10_2"><text>"Electric (BEV)"</text></inputEntry>
        <outputEntry id="Out_C10_1"><text>0.001</text></outputEntry>
        <outputEntry id="Out_C10_2"><text>"A+"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Carbon">
      <dmndi:DMNShape id="DMNShape_Carbon" dmnElementRef="Decision_Carbon">
        <dc:Bounds height="80" width="180" x="160" y="80" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

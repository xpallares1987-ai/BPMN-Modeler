export const routingContainerSelectionDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_RoutingContainer" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_RoutingContainer" name="Ocean Freight Routing &amp; Container Selection">
    <decisionTable id="DecisionTable_RoutingContainer" hitPolicy="FIRST">
      <input id="Input_Origin" label="Origin Region">
        <inputExpression id="InputExpression_Origin" typeRef="string">
          <text>OriginRegion</text>
        </inputExpression>
      </input>
      <input id="Input_Dest" label="Destination Region">
        <inputExpression id="InputExpression_Dest" typeRef="string">
          <text>DestinationRegion</text>
        </inputExpression>
      </input>
      <input id="Input_Volume" label="Cargo Volume (CBM)">
        <inputExpression id="InputExpression_Volume" typeRef="integer">
          <text>CargoVolumeCBM</text>
        </inputExpression>
      </input>
      <input id="Input_Hazmat" label="Is Hazardous">
        <inputExpression id="InputExpression_Hazmat" typeRef="boolean">
          <text>IsHazardous</text>
        </inputExpression>
      </input>
      
      <output id="Output_Route" label="Routing Path" name="RoutingPath" typeRef="string" />
      <output id="Output_Container" label="Container Type" name="ContainerType" typeRef="string" />
      <output id="Output_Carrier" label="Recommended Carrier" name="RecommendedCarrier" typeRef="string" />
      
      <rule id="Rule_1">
        <inputEntry id="In1_1"><text>"Asia"</text></inputEntry>
        <inputEntry id="In1_2"><text>"Europe"</text></inputEntry>
        <inputEntry id="In1_3"><text>&lt; 30</text></inputEntry>
        <inputEntry id="In1_4"><text>false</text></inputEntry>
        <outputEntry id="Out1_1"><text>"Asia-Europe via Suez"</text></outputEntry>
        <outputEntry id="Out1_2"><text>"20DC"</text></outputEntry>
        <outputEntry id="Out1_3"><text>"Maersk"</text></outputEntry>
      </rule>
      
      <rule id="Rule_2">
        <inputEntry id="In2_1"><text>"Asia"</text></inputEntry>
        <inputEntry id="In2_2"><text>"Europe"</text></inputEntry>
        <inputEntry id="In2_3"><text>&gt;= 30</text></inputEntry>
        <inputEntry id="In2_4"><text>false</text></inputEntry>
        <outputEntry id="Out2_1"><text>"Asia-Europe via Suez"</text></outputEntry>
        <outputEntry id="Out2_2"><text>"40HC"</text></outputEntry>
        <outputEntry id="Out2_3"><text>"MSC"</text></outputEntry>
      </rule>

      <rule id="Rule_3">
        <inputEntry id="In3_1"><text>"Asia"</text></inputEntry>
        <inputEntry id="In3_2"><text>"North America"</text></inputEntry>
        <inputEntry id="In3_3"><text>-</text></inputEntry>
        <inputEntry id="In3_4"><text>true</text></inputEntry>
        <outputEntry id="Out3_1"><text>"Transpacific Direct"</text></outputEntry>
        <outputEntry id="Out3_2"><text>"40HC DG Approved"</text></outputEntry>
        <outputEntry id="Out3_3"><text>"Hapag-Lloyd"</text></outputEntry>
      </rule>

      <rule id="Rule_4">
        <inputEntry id="In4_1"><text>"Asia"</text></inputEntry>
        <inputEntry id="In4_2"><text>"North America"</text></inputEntry>
        <inputEntry id="In4_3"><text>&lt; 30</text></inputEntry>
        <inputEntry id="In4_4"><text>false</text></inputEntry>
        <outputEntry id="Out4_1"><text>"Transpacific Direct"</text></outputEntry>
        <outputEntry id="Out4_2"><text>"20DC"</text></outputEntry>
        <outputEntry id="Out4_3"><text>"ONE"</text></outputEntry>
      </rule>
      
      <rule id="Rule_5">
        <inputEntry id="In5_1"><text>"Asia"</text></inputEntry>
        <inputEntry id="In5_2"><text>"North America"</text></inputEntry>
        <inputEntry id="In5_3"><text>&gt;= 30</text></inputEntry>
        <inputEntry id="In5_4"><text>false</text></inputEntry>
        <outputEntry id="Out5_1"><text>"Transpacific Direct"</text></outputEntry>
        <outputEntry id="Out5_2"><text>"40HC"</text></outputEntry>
        <outputEntry id="Out5_3"><text>"CMA CGM"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Routing">
      <dmndi:DMNShape id="DMNShape_RoutingContainer" dmnElementRef="Decision_RoutingContainer">
        <dc:Bounds height="80" width="180" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

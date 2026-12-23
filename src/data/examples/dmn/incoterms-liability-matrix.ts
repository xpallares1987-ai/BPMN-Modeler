export const incotermsLiabilityDmn = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="Definitions_Incoterms" name="Incoterms 2020 Rules Engine" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_Incoterms" name="Incoterms 2020 Liability &amp; Cost Allocation">
    <decisionTable id="DecisionTable_Incoterms" hitPolicy="FIRST">
      <input id="Input_Incoterm" label="Incoterm Code">
        <inputExpression id="InputExpr_Incoterm" typeRef="string">
          <text>Incoterm</text>
        </inputExpression>
      </input>
      <input id="Input_Mode" label="Transport Mode">
        <inputExpression id="InputExpr_Mode" typeRef="string">
          <text>TransportMode</text>
        </inputExpression>
      </input>
      <output id="Output_MainCarriage" label="Main Carriage Paid By" name="MainCarriagePaidBy" typeRef="string" />
      <output id="Output_ExportClearance" label="Export Clearance By" name="ExportClearanceBy" typeRef="string" />
      <output id="Output_ImportClearance" label="Import Clearance By" name="ImportClearanceBy" typeRef="string" />
      <output id="Output_RiskTransfer" label="Risk Transfer Point" name="RiskTransferPoint" typeRef="string" />
      <output id="Output_Insurance" label="Mandatory Insurance Obligation" name="InsuranceObligation" typeRef="string" />

      <rule id="Rule_EXW">
        <inputEntry id="In_EXW_1"><text>"EXW"</text></inputEntry>
        <inputEntry id="In_EXW_2"><text>-</text></inputEntry>
        <outputEntry id="Out_EXW_1"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_EXW_2"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_EXW_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_EXW_4"><text>"Seller premises / factory floor"</text></outputEntry>
        <outputEntry id="Out_EXW_5"><text>"None (Buyer option)"</text></outputEntry>
      </rule>

      <rule id="Rule_FCA">
        <inputEntry id="In_FCA_1"><text>"FCA"</text></inputEntry>
        <inputEntry id="In_FCA_2"><text>-</text></inputEntry>
        <outputEntry id="Out_FCA_1"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_FCA_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_FCA_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_FCA_4"><text>"Loaded onto buyer carrier at named place"</text></outputEntry>
        <outputEntry id="Out_FCA_5"><text>"None (Buyer option)"</text></outputEntry>
      </rule>

      <rule id="Rule_FOB">
        <inputEntry id="In_FOB_1"><text>"FOB"</text></inputEntry>
        <inputEntry id="In_FOB_2"><text>"Ocean"</text></inputEntry>
        <outputEntry id="Out_FOB_1"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_FOB_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_FOB_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_FOB_4"><text>"On board vessel at Port of Loading"</text></outputEntry>
        <outputEntry id="Out_FOB_5"><text>"None (Buyer option)"</text></outputEntry>
      </rule>

      <rule id="Rule_CIF">
        <inputEntry id="In_CIF_1"><text>"CIF"</text></inputEntry>
        <inputEntry id="In_CIF_2"><text>"Ocean"</text></inputEntry>
        <outputEntry id="Out_CIF_1"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_CIF_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_CIF_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_CIF_4"><text>"On board vessel at Port of Loading"</text></outputEntry>
        <outputEntry id="Out_CIF_5"><text>"Seller (Institute Cargo Clauses C min)"</text></outputEntry>
      </rule>

      <rule id="Rule_CIP">
        <inputEntry id="In_CIP_1"><text>"CIP"</text></inputEntry>
        <inputEntry id="In_CIP_2"><text>-</text></inputEntry>
        <outputEntry id="Out_CIP_1"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_CIP_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_CIP_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_CIP_4"><text>"Handover to first carrier"</text></outputEntry>
        <outputEntry id="Out_CIP_5"><text>"Seller (Institute Cargo Clauses A / All Risks)"</text></outputEntry>
      </rule>

      <rule id="Rule_DAP">
        <inputEntry id="In_DAP_1"><text>"DAP"</text></inputEntry>
        <inputEntry id="In_DAP_2"><text>-</text></inputEntry>
        <outputEntry id="Out_DAP_1"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_DAP_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_DAP_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_DAP_4"><text>"At disposal of buyer on arriving transport, ready for unloading"</text></outputEntry>
        <outputEntry id="Out_DAP_5"><text>"None (Seller option)"</text></outputEntry>
      </rule>

      <rule id="Rule_DDP">
        <inputEntry id="In_DDP_1"><text>"DDP"</text></inputEntry>
        <inputEntry id="In_DDP_2"><text>-</text></inputEntry>
        <outputEntry id="Out_DDP_1"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_DDP_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_DDP_3"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_DDP_4"><text>"At named place of destination, customs duties paid"</text></outputEntry>
        <outputEntry id="Out_DDP_5"><text>"None (Seller option)"</text></outputEntry>
      </rule>

      <rule id="Rule_Default">
        <inputEntry id="In_Def_1"><text></text></inputEntry>
        <inputEntry id="In_Def_2"><text></text></inputEntry>
        <outputEntry id="Out_Def_1"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_Def_2"><text>"Seller"</text></outputEntry>
        <outputEntry id="Out_Def_3"><text>"Buyer"</text></outputEntry>
        <outputEntry id="Out_Def_4"><text>"Standard Carrier Handover"</text></outputEntry>
        <outputEntry id="Out_Def_5"><text>"None"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_Incoterms">
      <dmndi:DMNShape id="DMNShape_Incoterms" dmnElementRef="Decision_Incoterms">
        <dc:Bounds height="80" width="220" x="160" y="100" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

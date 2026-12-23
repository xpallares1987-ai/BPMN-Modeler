export const crossDockTransshipmentBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_CrossDock" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="CrossDock_Transshipment" name="Cross-Dock &amp; Transshipment Hub Process" isExecutable="true">
    <bpmn:startEvent id="Start_Inbound" name="Inbound Truck / Feeder Arrival">
      <bpmn:outgoing>Flow_CD1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_UnloadScan" name="Unload Pallets &amp; Scan Barcodes">
      <bpmn:incoming>Flow_CD1</bpmn:incoming>
      <bpmn:outgoing>Flow_CD2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_MatchWMS" name="Reconcile with WMS Manifest">
      <bpmn:incoming>Flow_CD2</bpmn:incoming>
      <bpmn:outgoing>Flow_CD3</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:exclusiveGateway id="Gateway_Discrepancy" name="Discrepancy / Damage?">
      <bpmn:incoming>Flow_CD3</bpmn:incoming>
      <bpmn:outgoing>Flow_Disc_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_Disc_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_Quarantine" name="Quarantine &amp; Exception Logging">
      <bpmn:incoming>Flow_Disc_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_CD4</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_Join">
      <bpmn:incoming>Flow_Disc_No</bpmn:incoming>
      <bpmn:incoming>Flow_CD4</bpmn:incoming>
      <bpmn:outgoing>Flow_CD5</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_SortStage" name="Sort &amp; Stage by Outbound Bay">
      <bpmn:incoming>Flow_CD5</bpmn:incoming>
      <bpmn:outgoing>Flow_CD6</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_GenLoadPlan" name="Generate Load Plan &amp; CMR/e-AWB">
      <bpmn:incoming>Flow_CD6</bpmn:incoming>
      <bpmn:outgoing>Flow_CD7</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_LoadOutbound" name="Load Outbound Linehaul Vehicle">
      <bpmn:incoming>Flow_CD7</bpmn:incoming>
      <bpmn:outgoing>Flow_CD8</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="End_Dispatched" name="Consolidated &amp; Dispatched">
      <bpmn:incoming>Flow_CD8</bpmn:incoming>
    </bpmn:endEvent>

    <bpmn:sequenceFlow id="Flow_CD1" sourceRef="Start_Inbound" targetRef="Task_UnloadScan" />
    <bpmn:sequenceFlow id="Flow_CD2" sourceRef="Task_UnloadScan" targetRef="Task_MatchWMS" />
    <bpmn:sequenceFlow id="Flow_CD3" sourceRef="Task_MatchWMS" targetRef="Gateway_Discrepancy" />
    <bpmn:sequenceFlow id="Flow_Disc_Yes" name="Yes" sourceRef="Gateway_Discrepancy" targetRef="Task_Quarantine" />
    <bpmn:sequenceFlow id="Flow_Disc_No" name="No" sourceRef="Gateway_Discrepancy" targetRef="Gateway_Join" />
    <bpmn:sequenceFlow id="Flow_CD4" sourceRef="Task_Quarantine" targetRef="Gateway_Join" />
    <bpmn:sequenceFlow id="Flow_CD5" sourceRef="Gateway_Join" targetRef="Task_SortStage" />
    <bpmn:sequenceFlow id="Flow_CD6" sourceRef="Task_SortStage" targetRef="Task_GenLoadPlan" />
    <bpmn:sequenceFlow id="Flow_CD7" sourceRef="Task_GenLoadPlan" targetRef="Task_LoadOutbound" />
    <bpmn:sequenceFlow id="Flow_CD8" sourceRef="Task_LoadOutbound" targetRef="End_Dispatched" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_CrossDock">
    <bpmndi:BPMNPlane id="BPMNPlane_CrossDock" bpmnElement="CrossDock_Transshipment">
      <bpmndi:BPMNShape id="Start_Inbound_di" bpmnElement="Start_Inbound">
        <dc:Bounds x="120" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_UnloadScan_di" bpmnElement="Task_UnloadScan">
        <dc:Bounds x="200" y="78" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_MatchWMS_di" bpmnElement="Task_MatchWMS">
        <dc:Bounds x="350" y="78" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Discrepancy_di" bpmnElement="Gateway_Discrepancy" isMarkerVisible="true">
        <dc:Bounds x="500" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Quarantine_di" bpmnElement="Task_Quarantine">
        <dc:Bounds x="590" y="190" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Join_di" bpmnElement="Gateway_Join" isMarkerVisible="true">
        <dc:Bounds x="740" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_SortStage_di" bpmnElement="Task_SortStage">
        <dc:Bounds x="830" y="78" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_GenLoadPlan_di" bpmnElement="Task_GenLoadPlan">
        <dc:Bounds x="980" y="78" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_LoadOutbound_di" bpmnElement="Task_LoadOutbound">
        <dc:Bounds x="1140" y="78" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_Dispatched_di" bpmnElement="End_Dispatched">
        <dc:Bounds x="1290" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Flow_CD1_di" bpmnElement="Flow_CD1">
        <di:waypoint x="156" y="118" />
        <di:waypoint x="200" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD2_di" bpmnElement="Flow_CD2">
        <di:waypoint x="310" y="118" />
        <di:waypoint x="350" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD3_di" bpmnElement="Flow_CD3">
        <di:waypoint x="460" y="118" />
        <di:waypoint x="500" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Disc_Yes_di" bpmnElement="Flow_Disc_Yes">
        <di:waypoint x="525" y="143" />
        <di:waypoint x="525" y="230" />
        <di:waypoint x="590" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Disc_No_di" bpmnElement="Flow_Disc_No">
        <di:waypoint x="550" y="118" />
        <di:waypoint x="740" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD4_di" bpmnElement="Flow_CD4">
        <di:waypoint x="700" y="230" />
        <di:waypoint x="765" y="230" />
        <di:waypoint x="765" y="143" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD5_di" bpmnElement="Flow_CD5">
        <di:waypoint x="790" y="118" />
        <di:waypoint x="830" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD6_di" bpmnElement="Flow_CD6">
        <di:waypoint x="940" y="118" />
        <di:waypoint x="980" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD7_di" bpmnElement="Flow_CD7">
        <di:waypoint x="1100" y="118" />
        <di:waypoint x="1140" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CD8_di" bpmnElement="Flow_CD8">
        <di:waypoint x="1250" y="118" />
        <di:waypoint x="1290" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

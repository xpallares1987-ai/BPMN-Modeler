export const coldChainPharmaBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_ColdChain" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Cold_Chain_Pharma_Process" name="GDP Cold-Chain Pharma Transport" isExecutable="true">
    <bpmn:startEvent id="Start_PickUp" name="Pharma Goods Picked Up (+2°C to +8°C)">
      <bpmn:outgoing>Flow_CC1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_ActivateLoggers" name="Activate &amp; Calibrate Data Loggers">
      <bpmn:incoming>Flow_CC1</bpmn:incoming>
      <bpmn:outgoing>Flow_CC2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_TelemetryMonitor" name="Real-time IoT Reefer Telematics Monitoring">
      <bpmn:incoming>Flow_CC2</bpmn:incoming>
      <bpmn:outgoing>Flow_CC3</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:exclusiveGateway id="Gateway_Excursion" name="Temperature Excursion?">
      <bpmn:incoming>Flow_CC3</bpmn:incoming>
      <bpmn:outgoing>Flow_Excursion_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_Excursion_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_EmergencyCooling" name="Dry-Ice Re-icing / Rapid Reefer Swap">
      <bpmn:incoming>Flow_Excursion_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_CC4</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_CCJoin">
      <bpmn:incoming>Flow_Excursion_No</bpmn:incoming>
      <bpmn:incoming>Flow_CC4</bpmn:incoming>
      <bpmn:outgoing>Flow_CC5</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_GDPInspection" name="GDP Quality Release &amp; Logger Download">
      <bpmn:incoming>Flow_CC5</bpmn:incoming>
      <bpmn:outgoing>Flow_CC6</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="End_DeliveredPharma" name="Delivered with Intact Thermal Integrity">
      <bpmn:incoming>Flow_CC6</bpmn:incoming>
    </bpmn:endEvent>

    <bpmn:sequenceFlow id="Flow_CC1" sourceRef="Start_PickUp" targetRef="Task_ActivateLoggers" />
    <bpmn:sequenceFlow id="Flow_CC2" sourceRef="Task_ActivateLoggers" targetRef="Task_TelemetryMonitor" />
    <bpmn:sequenceFlow id="Flow_CC3" sourceRef="Task_TelemetryMonitor" targetRef="Gateway_Excursion" />
    <bpmn:sequenceFlow id="Flow_Excursion_Yes" name="Excursion >8°C" sourceRef="Gateway_Excursion" targetRef="Task_EmergencyCooling" />
    <bpmn:sequenceFlow id="Flow_Excursion_No" name="Within Spec" sourceRef="Gateway_Excursion" targetRef="Gateway_CCJoin" />
    <bpmn:sequenceFlow id="Flow_CC4" sourceRef="Task_EmergencyCooling" targetRef="Gateway_CCJoin" />
    <bpmn:sequenceFlow id="Flow_CC5" sourceRef="Gateway_CCJoin" targetRef="Task_GDPInspection" />
    <bpmn:sequenceFlow id="Flow_CC6" sourceRef="Task_GDPInspection" targetRef="End_DeliveredPharma" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_ColdChain">
    <bpmndi:BPMNPlane id="BPMNPlane_ColdChain" bpmnElement="Cold_Chain_Pharma_Process">
      <bpmndi:BPMNShape id="Start_PickUp_di" bpmnElement="Start_PickUp">
        <dc:Bounds x="120" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ActivateLoggers_di" bpmnElement="Task_ActivateLoggers">
        <dc:Bounds x="210" y="78" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_TelemetryMonitor_di" bpmnElement="Task_TelemetryMonitor">
        <dc:Bounds x="380" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Excursion_di" bpmnElement="Gateway_Excursion" isMarkerVisible="true">
        <dc:Bounds x="560" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_EmergencyCooling_di" bpmnElement="Task_EmergencyCooling">
        <dc:Bounds x="650" y="190" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CCJoin_di" bpmnElement="Gateway_CCJoin" isMarkerVisible="true">
        <dc:Bounds x="820" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_GDPInspection_di" bpmnElement="Task_GDPInspection">
        <dc:Bounds x="910" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_DeliveredPharma_di" bpmnElement="End_DeliveredPharma">
        <dc:Bounds x="1090" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Flow_CC1_di" bpmnElement="Flow_CC1">
        <di:waypoint x="156" y="118" />
        <di:waypoint x="210" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CC2_di" bpmnElement="Flow_CC2">
        <di:waypoint x="330" y="118" />
        <di:waypoint x="380" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CC3_di" bpmnElement="Flow_CC3">
        <di:waypoint x="510" y="118" />
        <di:waypoint x="560" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Excursion_Yes_di" bpmnElement="Flow_Excursion_Yes">
        <di:waypoint x="585" y="143" />
        <di:waypoint x="585" y="230" />
        <di:waypoint x="650" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Excursion_No_di" bpmnElement="Flow_Excursion_No">
        <di:waypoint x="610" y="118" />
        <di:waypoint x="820" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CC4_di" bpmnElement="Flow_CC4">
        <di:waypoint x="780" y="230" />
        <di:waypoint x="845" y="230" />
        <di:waypoint x="845" y="143" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CC5_di" bpmnElement="Flow_CC5">
        <di:waypoint x="870" y="118" />
        <di:waypoint x="910" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CC6_di" bpmnElement="Flow_CC6">
        <di:waypoint x="1040" y="118" />
        <di:waypoint x="1090" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

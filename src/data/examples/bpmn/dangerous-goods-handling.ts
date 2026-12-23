export const dangerousGoodsHandlingBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_DG" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Dangerous_Goods_Process" name="Dangerous Goods (IMDG/IATA) Compliance" isExecutable="true">
    <bpmn:startEvent id="Start_DGBooking" name="DG Booking &amp; DGD Received">
      <bpmn:outgoing>Flow_DG1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_AuditDGD" name="Audit Shipper DGD &amp; SDS">
      <bpmn:incoming>Flow_DG1</bpmn:incoming>
      <bpmn:outgoing>Flow_DG2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:businessRuleTask id="Task_CheckSegregation" name="Validate UN Packaging &amp; Segregation">
      <bpmn:incoming>Flow_DG2</bpmn:incoming>
      <bpmn:outgoing>Flow_DG3</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:exclusiveGateway id="Gateway_DGCompliant" name="Compliant?">
      <bpmn:incoming>Flow_DG3</bpmn:incoming>
      <bpmn:outgoing>Flow_DG_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_DG_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_Rectification" name="Request Shipper Correction">
      <bpmn:incoming>Flow_DG_No</bpmn:incoming>
      <bpmn:outgoing>Flow_DG_Retry</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_NotifyCarrier" name="Submit Dangerous Cargo Declaration (DCD)">
      <bpmn:incoming>Flow_DG_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_DG4</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_ApplyPlacards" name="Affix IMO/ADR Hazard Placards">
      <bpmn:incoming>Flow_DG4</bpmn:incoming>
      <bpmn:outgoing>Flow_DG5</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="End_DGApproved" name="DG Approved &amp; Stowed">
      <bpmn:incoming>Flow_DG5</bpmn:incoming>
    </bpmn:endEvent>

    <bpmn:sequenceFlow id="Flow_DG1" sourceRef="Start_DGBooking" targetRef="Task_AuditDGD" />
    <bpmn:sequenceFlow id="Flow_DG2" sourceRef="Task_AuditDGD" targetRef="Task_CheckSegregation" />
    <bpmn:sequenceFlow id="Flow_DG3" sourceRef="Task_CheckSegregation" targetRef="Gateway_DGCompliant" />
    <bpmn:sequenceFlow id="Flow_DG_No" name="No" sourceRef="Gateway_DGCompliant" targetRef="Task_Rectification" />
    <bpmn:sequenceFlow id="Flow_DG_Retry" sourceRef="Task_Rectification" targetRef="Task_AuditDGD" />
    <bpmn:sequenceFlow id="Flow_DG_Yes" name="Yes" sourceRef="Gateway_DGCompliant" targetRef="Task_NotifyCarrier" />
    <bpmn:sequenceFlow id="Flow_DG4" sourceRef="Task_NotifyCarrier" targetRef="Task_ApplyPlacards" />
    <bpmn:sequenceFlow id="Flow_DG5" sourceRef="Task_ApplyPlacards" targetRef="End_DGApproved" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_DG">
    <bpmndi:BPMNPlane id="BPMNPlane_DG" bpmnElement="Dangerous_Goods_Process">
      <bpmndi:BPMNShape id="Start_DGBooking_di" bpmnElement="Start_DGBooking">
        <dc:Bounds x="120" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_AuditDGD_di" bpmnElement="Task_AuditDGD">
        <dc:Bounds x="210" y="78" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CheckSegregation_di" bpmnElement="Task_CheckSegregation">
        <dc:Bounds x="370" y="78" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_DGCompliant_di" bpmnElement="Gateway_DGCompliant" isMarkerVisible="true">
        <dc:Bounds x="540" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Rectification_di" bpmnElement="Task_Rectification">
        <dc:Bounds x="370" y="210" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_NotifyCarrier_di" bpmnElement="Task_NotifyCarrier">
        <dc:Bounds x="650" y="78" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ApplyPlacards_di" bpmnElement="Task_ApplyPlacards">
        <dc:Bounds x="820" y="78" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_DGApproved_di" bpmnElement="End_DGApproved">
        <dc:Bounds x="990" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Flow_DG1_di" bpmnElement="Flow_DG1">
        <di:waypoint x="156" y="118" />
        <di:waypoint x="210" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG2_di" bpmnElement="Flow_DG2">
        <di:waypoint x="320" y="118" />
        <di:waypoint x="370" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG3_di" bpmnElement="Flow_DG3">
        <di:waypoint x="490" y="118" />
        <di:waypoint x="540" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG_No_di" bpmnElement="Flow_DG_No">
        <di:waypoint x="565" y="143" />
        <di:waypoint x="565" y="250" />
        <di:waypoint x="490" y="250" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG_Retry_di" bpmnElement="Flow_DG_Retry">
        <di:waypoint x="370" y="250" />
        <di:waypoint x="265" y="250" />
        <di:waypoint x="265" y="158" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG_Yes_di" bpmnElement="Flow_DG_Yes">
        <di:waypoint x="590" y="118" />
        <di:waypoint x="650" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG4_di" bpmnElement="Flow_DG4">
        <di:waypoint x="770" y="118" />
        <di:waypoint x="820" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DG5_di" bpmnElement="Flow_DG5">
        <di:waypoint x="940" y="118" />
        <di:waypoint x="990" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

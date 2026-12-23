export const customsClearanceBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_Customs" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Customs_Process_1" isExecutable="true">
    <bpmn:startEvent id="Start_Customs" name="Receive Documents">
      <bpmn:outgoing>Flow_C1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_Audit" name="Audit Commercial Invoice &#38; Packing List">
      <bpmn:incoming>Flow_C1</bpmn:incoming>
      <bpmn:outgoing>Flow_C2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:businessRuleTask id="Task_HSCode" name="Determine HS Code &#38; Tariffs">
      <bpmn:incoming>Flow_C2</bpmn:incoming>
      <bpmn:outgoing>Flow_C3</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:serviceTask id="Task_Submit" name="Submit Declaration to Customs API">
      <bpmn:incoming>Flow_C3</bpmn:incoming>
      <bpmn:outgoing>Flow_C4</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:exclusiveGateway id="Gateway_Hold" name="Customs Hold?">
      <bpmn:incoming>Flow_C4</bpmn:incoming>
      <bpmn:outgoing>Flow_Hold_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_Hold_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_Resolve" name="Resolve Customs Hold / Exam">
      <bpmn:incoming>Flow_Hold_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_C5</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_Merge">
      <bpmn:incoming>Flow_Hold_No</bpmn:incoming>
      <bpmn:incoming>Flow_C5</bpmn:incoming>
      <bpmn:outgoing>Flow_C6</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_Duties" name="Pay Duties &#38; Taxes">
      <bpmn:incoming>Flow_C6</bpmn:incoming>
      <bpmn:outgoing>Flow_C7</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="End_Customs" name="Release Granted">
      <bpmn:incoming>Flow_C7</bpmn:incoming>
    </bpmn:endEvent>
    
    <bpmn:sequenceFlow id="Flow_C1" sourceRef="Start_Customs" targetRef="Task_Audit" />
    <bpmn:sequenceFlow id="Flow_C2" sourceRef="Task_Audit" targetRef="Task_HSCode" />
    <bpmn:sequenceFlow id="Flow_C3" sourceRef="Task_HSCode" targetRef="Task_Submit" />
    <bpmn:sequenceFlow id="Flow_C4" sourceRef="Task_Submit" targetRef="Gateway_Hold" />
    <bpmn:sequenceFlow id="Flow_Hold_Yes" name="Yes" sourceRef="Gateway_Hold" targetRef="Task_Resolve" />
    <bpmn:sequenceFlow id="Flow_Hold_No" name="No" sourceRef="Gateway_Hold" targetRef="Gateway_Merge" />
    <bpmn:sequenceFlow id="Flow_C5" sourceRef="Task_Resolve" targetRef="Gateway_Merge" />
    <bpmn:sequenceFlow id="Flow_C6" sourceRef="Gateway_Merge" targetRef="Task_Duties" />
    <bpmn:sequenceFlow id="Flow_C7" sourceRef="Task_Duties" targetRef="End_Customs" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Customs_Process_1">
      <bpmndi:BPMNShape id="Start_Customs_di" bpmnElement="Start_Customs">
        <dc:Bounds x="100" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Audit_di" bpmnElement="Task_Audit">
        <dc:Bounds x="190" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_HSCode_di" bpmnElement="Task_HSCode">
        <dc:Bounds x="350" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Submit_di" bpmnElement="Task_Submit">
        <dc:Bounds x="510" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Hold_di" bpmnElement="Gateway_Hold" isMarkerVisible="true">
        <dc:Bounds x="670" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Resolve_di" bpmnElement="Task_Resolve">
        <dc:Bounds x="780" y="190" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Merge_di" bpmnElement="Gateway_Merge" isMarkerVisible="true">
        <dc:Bounds x="940" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Duties_di" bpmnElement="Task_Duties">
        <dc:Bounds x="1050" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_Customs_di" bpmnElement="End_Customs">
        <dc:Bounds x="1210" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      
      <bpmndi:BPMNEdge id="Flow_C1_di" bpmnElement="Flow_C1">
        <di:waypoint x="136" y="118" />
        <di:waypoint x="190" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C2_di" bpmnElement="Flow_C2">
        <di:waypoint x="290" y="118" />
        <di:waypoint x="350" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C3_di" bpmnElement="Flow_C3">
        <di:waypoint x="450" y="118" />
        <di:waypoint x="510" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C4_di" bpmnElement="Flow_C4">
        <di:waypoint x="610" y="118" />
        <di:waypoint x="670" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Hold_Yes_di" bpmnElement="Flow_Hold_Yes">
        <di:waypoint x="695" y="143" />
        <di:waypoint x="695" y="230" />
        <di:waypoint x="780" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Hold_No_di" bpmnElement="Flow_Hold_No">
        <di:waypoint x="720" y="118" />
        <di:waypoint x="940" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C5_di" bpmnElement="Flow_C5">
        <di:waypoint x="880" y="230" />
        <di:waypoint x="965" y="230" />
        <di:waypoint x="965" y="143" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C6_di" bpmnElement="Flow_C6">
        <di:waypoint x="990" y="118" />
        <di:waypoint x="1050" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_C7_di" bpmnElement="Flow_C7">
        <di:waypoint x="1150" y="118" />
        <di:waypoint x="1210" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

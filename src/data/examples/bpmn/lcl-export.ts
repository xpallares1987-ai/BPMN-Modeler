export const lclExportBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_LCLExport" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_LCLExport" isExecutable="true">
    <bpmn:startEvent id="Start_LCLExport" name="LCL Booking Received">
      <bpmn:outgoing>Flow_L1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_Consolidation" name="Plan Container Consolidation">
      <bpmn:incoming>Flow_L1</bpmn:incoming>
      <bpmn:outgoing>Flow_L2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_L1" sourceRef="Start_LCLExport" targetRef="Task_Consolidation" />
    <bpmn:userTask id="Task_Warehouse" name="Receive Cargo at CFS">
      <bpmn:incoming>Flow_L2</bpmn:incoming>
      <bpmn:outgoing>Flow_L3</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_L2" sourceRef="Task_Consolidation" targetRef="Task_Warehouse" />
    <bpmn:userTask id="Task_Stuffing" name="Container Stuffing">
      <bpmn:incoming>Flow_L3</bpmn:incoming>
      <bpmn:outgoing>Flow_L4</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_L3" sourceRef="Task_Warehouse" targetRef="Task_Stuffing" />
    <bpmn:endEvent id="End_LCLExport" name="Container Moved to CY">
      <bpmn:incoming>Flow_L4</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_L4" sourceRef="Task_Stuffing" targetRef="End_LCLExport" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_LCLExport">
      <bpmndi:BPMNShape id="_BPMNShape_StartEvent_2" bpmnElement="Start_LCLExport">
        <dc:Bounds x="150" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Activity_1xyj1q_di" bpmnElement="Task_Consolidation">
        <dc:Bounds x="240" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_L1_di" bpmnElement="Flow_L1">
        <di:waypoint x="186" y="118" />
        <di:waypoint x="240" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNShape id="Activity_1xyj2q_di" bpmnElement="Task_Warehouse">
        <dc:Bounds x="400" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_L2_di" bpmnElement="Flow_L2">
        <di:waypoint x="340" y="118" />
        <di:waypoint x="400" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNShape id="Activity_1xyj3q_di" bpmnElement="Task_Stuffing">
        <dc:Bounds x="560" y="78" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_L3_di" bpmnElement="Flow_L3">
        <di:waypoint x="500" y="118" />
        <di:waypoint x="560" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNShape id="Event_1xyj4q_di" bpmnElement="End_LCLExport">
        <dc:Bounds x="720" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_L4_di" bpmnElement="Flow_L4">
        <di:waypoint x="660" y="118" />
        <di:waypoint x="720" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

export const freightForwardingBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_FreightForwarderEndToEnd" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Customer Requests Quote">
      <bpmn:outgoing>Flow_1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_1" targetRef="Task_FillQuoteForm" />
    
    <!-- Connected to Form -->
    <bpmn:userTask id="Task_FillQuoteForm" name="Fill Freight Quote Form" camunda:formKey="freight-quote-form">
      <bpmn:incoming>Flow_1</bpmn:incoming>
      <bpmn:outgoing>Flow_2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_FillQuoteForm" targetRef="Task_CalculateFee" />
    
    <!-- Connected to DMN -->
    <bpmn:businessRuleTask id="Task_CalculateFee" name="Calculate Freight Fee (DMN)" camunda:decisionRef="Decision_FreightFee">
      <bpmn:incoming>Flow_2</bpmn:incoming>
      <bpmn:outgoing>Flow_3</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:sequenceFlow id="Flow_3" sourceRef="Task_CalculateFee" targetRef="Gateway_Approval" />
    
    <bpmn:exclusiveGateway id="Gateway_Approval" name="Quote Approved?">
      <bpmn:incoming>Flow_3</bpmn:incoming>
      <bpmn:outgoing>Flow_Approved</bpmn:outgoing>
      <bpmn:outgoing>Flow_Rejected</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    
    <bpmn:sequenceFlow id="Flow_Approved" name="Yes" sourceRef="Gateway_Approval" targetRef="Task_BookCarrier" />
    <bpmn:sequenceFlow id="Flow_Rejected" name="No" sourceRef="Gateway_Approval" targetRef="EndEvent_Rejected" />

    <bpmn:endEvent id="EndEvent_Rejected" name="Quote Rejected">
      <bpmn:incoming>Flow_Rejected</bpmn:incoming>
    </bpmn:endEvent>
    
    <!-- Connected to another DMN -->
    <bpmn:businessRuleTask id="Task_BookCarrier" name="Determine Ocean Carrier (DMN)" camunda:decisionRef="carrier-selection">
      <bpmn:incoming>Flow_Approved</bpmn:incoming>
      <bpmn:outgoing>Flow_4</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:sequenceFlow id="Flow_4" sourceRef="Task_BookCarrier" targetRef="Task_Customs" />

    <!-- Connected to another Form -->
    <bpmn:userTask id="Task_Customs" name="Submit Customs Declaration" camunda:formKey="customs-declaration">
      <bpmn:incoming>Flow_4</bpmn:incoming>
      <bpmn:outgoing>Flow_5</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Task_Customs" targetRef="Task_Dispatch" />

    <bpmn:serviceTask id="Task_Dispatch" name="Dispatch Shipment">
      <bpmn:incoming>Flow_5</bpmn:incoming>
      <bpmn:outgoing>Flow_6</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:sequenceFlow id="Flow_6" sourceRef="Task_Dispatch" targetRef="EndEvent_Success" />

    <bpmn:endEvent id="EndEvent_Success" name="Shipment Dispatched">
      <bpmn:incoming>Flow_6</bpmn:incoming>
    </bpmn:endEvent>
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_FreightForwarderEndToEnd">
    <bpmndi:BPMNPlane id="BPMNPlane_FreightForwarderEndToEnd" bpmnElement="Process_FreightForwarderEndToEnd">
      <bpmndi:BPMNShape id="Shape_StartEvent_1" bpmnElement="StartEvent_1">
        <dc:Bounds x="152" y="182" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="128" y="225" width="84" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_FillQuoteForm" bpmnElement="Task_FillQuoteForm">
        <dc:Bounds x="250" y="160" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_CalculateFee" bpmnElement="Task_CalculateFee">
        <dc:Bounds x="410" y="160" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Gateway_Approval" bpmnElement="Gateway_Approval" isMarkerVisible="true">
        <dc:Bounds x="575" y="175" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="558" y="145" width="84" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_EndEvent_Rejected" bpmnElement="EndEvent_Rejected">
        <dc:Bounds x="582" y="312" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="562" y="355" width="76" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_BookCarrier" bpmnElement="Task_BookCarrier">
        <dc:Bounds x="690" y="160" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_Customs" bpmnElement="Task_Customs">
        <dc:Bounds x="850" y="160" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_Task_Dispatch" bpmnElement="Task_Dispatch">
        <dc:Bounds x="1010" y="160" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Shape_EndEvent_Success" bpmnElement="EndEvent_Success">
        <dc:Bounds x="1172" y="182" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1152" y="225" width="76" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Edge_Flow_1" bpmnElement="Flow_1">
        <di:waypoint x="188" y="200" />
        <di:waypoint x="250" y="200" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_2" bpmnElement="Flow_2">
        <di:waypoint x="350" y="200" />
        <di:waypoint x="410" y="200" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_3" bpmnElement="Flow_3">
        <di:waypoint x="510" y="200" />
        <di:waypoint x="575" y="200" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_Approved" bpmnElement="Flow_Approved">
        <di:waypoint x="625" y="200" />
        <di:waypoint x="690" y="200" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="649" y="182" width="18" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_Rejected" bpmnElement="Flow_Rejected">
        <di:waypoint x="600" y="225" />
        <di:waypoint x="600" y="312" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="608" y="263" width="15" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_4" bpmnElement="Flow_4">
        <di:waypoint x="790" y="200" />
        <di:waypoint x="850" y="200" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_5" bpmnElement="Flow_5">
        <di:waypoint x="950" y="200" />
        <di:waypoint x="1010" y="200" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Edge_Flow_6" bpmnElement="Flow_6">
        <di:waypoint x="1110" y="200" />
        <di:waypoint x="1172" y="200" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

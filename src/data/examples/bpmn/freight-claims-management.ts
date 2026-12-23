export const freightClaimsManagementBpmn = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_Claims" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Freight_Claims_Process" name="Cargo Damage &amp; Freight Claims Management" isExecutable="true">
    <bpmn:startEvent id="Start_ClaimFiled" name="Discrepancy Notice / Claim Received">
      <bpmn:outgoing>Flow_CLM1</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_CollectEvidence" name="Compile Bill of Lading, Photos &amp; Survey Report">
      <bpmn:incoming>Flow_CLM1</bpmn:incoming>
      <bpmn:outgoing>Flow_CLM2</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:businessRuleTask id="Task_AssessLiability" name="Calculate Carrier Liability (SDR / Hague-Visby)">
      <bpmn:incoming>Flow_CLM2</bpmn:incoming>
      <bpmn:outgoing>Flow_CLM3</bpmn:outgoing>
    </bpmn:businessRuleTask>
    <bpmn:exclusiveGateway id="Gateway_ClaimValid" name="Carrier Liable?">
      <bpmn:incoming>Flow_CLM3</bpmn:incoming>
      <bpmn:outgoing>Flow_Liable_Yes</bpmn:outgoing>
      <bpmn:outgoing>Flow_Liable_No</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_IssueRejection" name="Issue Formal Claim Rejection Letter">
      <bpmn:incoming>Flow_Liable_No</bpmn:incoming>
      <bpmn:outgoing>Flow_CLM4</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_FileSubrogation" name="File Marine Insurance Subrogation Claim">
      <bpmn:incoming>Flow_Liable_Yes</bpmn:incoming>
      <bpmn:outgoing>Flow_CLM5</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_DisburseSettlement" name="Disburse Indemnity Settlement to Client">
      <bpmn:incoming>Flow_CLM5</bpmn:incoming>
      <bpmn:outgoing>Flow_CLM6</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="End_ClaimClosed" name="Claim Case Closed">
      <bpmn:incoming>Flow_CLM4</bpmn:incoming>
      <bpmn:incoming>Flow_CLM6</bpmn:incoming>
    </bpmn:endEvent>

    <bpmn:sequenceFlow id="Flow_CLM1" sourceRef="Start_ClaimFiled" targetRef="Task_CollectEvidence" />
    <bpmn:sequenceFlow id="Flow_CLM2" sourceRef="Task_CollectEvidence" targetRef="Task_AssessLiability" />
    <bpmn:sequenceFlow id="Flow_CLM3" sourceRef="Task_AssessLiability" targetRef="Gateway_ClaimValid" />
    <bpmn:sequenceFlow id="Flow_Liable_No" name="Excluded / Act of God" sourceRef="Gateway_ClaimValid" targetRef="Task_IssueRejection" />
    <bpmn:sequenceFlow id="Flow_Liable_Yes" name="Carrier At Fault" sourceRef="Gateway_ClaimValid" targetRef="Task_FileSubrogation" />
    <bpmn:sequenceFlow id="Flow_CLM4" sourceRef="Task_IssueRejection" targetRef="End_ClaimClosed" />
    <bpmn:sequenceFlow id="Flow_CLM5" sourceRef="Task_FileSubrogation" targetRef="Task_DisburseSettlement" />
    <bpmn:sequenceFlow id="Flow_CLM6" sourceRef="Task_DisburseSettlement" targetRef="End_ClaimClosed" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_Claims">
    <bpmndi:BPMNPlane id="BPMNPlane_Claims" bpmnElement="Freight_Claims_Process">
      <bpmndi:BPMNShape id="Start_ClaimFiled_di" bpmnElement="Start_ClaimFiled">
        <dc:Bounds x="120" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CollectEvidence_di" bpmnElement="Task_CollectEvidence">
        <dc:Bounds x="210" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_AssessLiability_di" bpmnElement="Task_AssessLiability">
        <dc:Bounds x="390" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_ClaimValid_di" bpmnElement="Gateway_ClaimValid" isMarkerVisible="true">
        <dc:Bounds x="570" y="93" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_IssueRejection_di" bpmnElement="Task_IssueRejection">
        <dc:Bounds x="670" y="200" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_FileSubrogation_di" bpmnElement="Task_FileSubrogation">
        <dc:Bounds x="670" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_DisburseSettlement_di" bpmnElement="Task_DisburseSettlement">
        <dc:Bounds x="850" y="78" width="130" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_ClaimClosed_di" bpmnElement="End_ClaimClosed">
        <dc:Bounds x="1030" y="100" width="36" height="36" />
      </bpmndi:BPMNShape>

      <bpmndi:BPMNEdge id="Flow_CLM1_di" bpmnElement="Flow_CLM1">
        <di:waypoint x="156" y="118" />
        <di:waypoint x="210" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CLM2_di" bpmnElement="Flow_CLM2">
        <di:waypoint x="340" y="118" />
        <di:waypoint x="390" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CLM3_di" bpmnElement="Flow_CLM3">
        <di:waypoint x="520" y="118" />
        <di:waypoint x="570" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Liable_No_di" bpmnElement="Flow_Liable_No">
        <di:waypoint x="595" y="143" />
        <di:waypoint x="595" y="240" />
        <di:waypoint x="670" y="240" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Liable_Yes_di" bpmnElement="Flow_Liable_Yes">
        <di:waypoint x="620" y="118" />
        <di:waypoint x="670" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CLM4_di" bpmnElement="Flow_CLM4">
        <di:waypoint x="800" y="240" />
        <di:waypoint x="1048" y="240" />
        <di:waypoint x="1048" y="136" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CLM5_di" bpmnElement="Flow_CLM5">
        <di:waypoint x="800" y="118" />
        <di:waypoint x="850" y="118" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CLM6_di" bpmnElement="Flow_CLM6">
        <di:waypoint x="980" y="118" />
        <di:waypoint x="1030" y="118" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

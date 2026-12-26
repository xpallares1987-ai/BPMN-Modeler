import React, { useState } from 'react';
import { X, Play, ArrowRight, Zap } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

export default function InteractiveDmnSimulator({ isOpen, onClose, modeler }: Props) {
  const [weight, setWeight] = useState<number>(500);
  const [priority, setPriority] = useState<string>('Standard');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const executeDmn = async () => {
    if (!modeler) return;
    setErrorMessage(null);
    
    // Simple mock DMN evaluation based on the prompt
    let route = 'Ocean Freight';
    let costMultiplier = 1.0;
    
    if (weight < 1000 || priority === 'Urgent') {
      route = 'Air Freight';
      costMultiplier = 3.5;
    } else {
      route = 'Ocean Freight';
      costMultiplier = 1.0;
    }

    try {
      // Create a dynamic BPMN diagram representing this flow
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_DmnInject" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_Routing" isExecutable="true">
    <bpmn:startEvent id="StartEvent_1" name="Shipment Requested">
      <bpmn:outgoing>Flow_Start</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:exclusiveGateway id="Gateway_Routing" name="Weight &lt; 1000kg or Urgent?">
      <bpmn:incoming>Flow_Start</bpmn:incoming>
      <bpmn:outgoing>Flow_Air</bpmn:outgoing>
      <bpmn:outgoing>Flow_Ocean</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:sequenceFlow id="Flow_Start" sourceRef="StartEvent_1" targetRef="Gateway_Routing" />
    
    <bpmn:task id="Task_Air" name="Air Freight Direct">
      <bpmn:incoming>Flow_Air</bpmn:incoming>
      <bpmn:outgoing>Flow_AirEnd</bpmn:outgoing>
    </bpmn:task>
    <bpmn:sequenceFlow id="Flow_Air" name="Yes" sourceRef="Gateway_Routing" targetRef="Task_Air" />
    
    <bpmn:task id="Task_Ocean" name="Ocean Freight Consolidation">
      <bpmn:incoming>Flow_Ocean</bpmn:incoming>
      <bpmn:outgoing>Flow_OceanEnd</bpmn:outgoing>
    </bpmn:task>
    <bpmn:sequenceFlow id="Flow_Ocean" name="No" sourceRef="Gateway_Routing" targetRef="Task_Ocean" />
    
    <bpmn:endEvent id="EndEvent_1" name="Shipment Delivered">
      <bpmn:incoming>Flow_AirEnd</bpmn:incoming>
      <bpmn:incoming>Flow_OceanEnd</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_AirEnd" sourceRef="Task_Air" targetRef="EndEvent_1" />
    <bpmn:sequenceFlow id="Flow_OceanEnd" sourceRef="Task_Ocean" targetRef="EndEvent_1" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_Routing">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <dc:Bounds x="150" y="200" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Routing_di" bpmnElement="Gateway_Routing" isMarkerVisible="true">
        <dc:Bounds x="250" y="193" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Air_di" bpmnElement="Task_Air">
        <dc:Bounds x="370" y="80" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_Ocean_di" bpmnElement="Task_Ocean">
        <dc:Bounds x="370" y="280" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_1_di" bpmnElement="EndEvent_1">
        <dc:Bounds x="550" y="200" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_Start_di" bpmnElement="Flow_Start">
        <di:waypoint x="186" y="218" />
        <di:waypoint x="250" y="218" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Air_di" bpmnElement="Flow_Air">
        <di:waypoint x="275" y="193" />
        <di:waypoint x="275" y="120" />
        <di:waypoint x="370" y="120" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Ocean_di" bpmnElement="Flow_Ocean">
        <di:waypoint x="275" y="243" />
        <di:waypoint x="275" y="320" />
        <di:waypoint x="370" y="320" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AirEnd_di" bpmnElement="Flow_AirEnd">
        <di:waypoint x="470" y="120" />
        <di:waypoint x="510" y="120" />
        <di:waypoint x="510" y="218" />
        <di:waypoint x="550" y="218" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_OceanEnd_di" bpmnElement="Flow_OceanEnd">
        <di:waypoint x="470" y="320" />
        <di:waypoint x="510" y="320" />
        <di:waypoint x="510" y="218" />
        <di:waypoint x="550" y="218" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

      await modeler.importXML(xml);
      const modeling = modeler.get('modeling');
      const elementRegistry = modeler.get('elementRegistry');
      
      const elementsToColor: string[] = [];
      const elementsToGray: string[] = [];

      if (route === 'Air Freight') {
        elementsToColor.push('Task_Air', 'Flow_Air', 'Flow_AirEnd');
        elementsToGray.push('Task_Ocean', 'Flow_Ocean', 'Flow_OceanEnd');
      } else {
        elementsToColor.push('Task_Ocean', 'Flow_Ocean', 'Flow_OceanEnd');
        elementsToGray.push('Task_Air', 'Flow_Air', 'Flow_AirEnd');
      }

      elementsToColor.forEach(id => {
        const el = elementRegistry.get(id);
        if (el) modeling.setColor(el, { fill: '#dcfce7', stroke: '#16a34a' });
      });

      elementsToGray.forEach(id => {
        const el = elementRegistry.get(id);
        if (el) modeling.setColor(el, { fill: '#f3f4f6', stroke: '#9ca3af' });
      });
      
      try {
        modeler.get('canvas').zoom('fit-viewport');
      } catch(e) {}

      onClose();
    } catch(err) {
      console.error(err);
      setErrorMessage('Failed to generate interactive flow. Verify the active BPMN canvas is ready.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-emerald-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center">
              <Zap className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Interactive DMN Engine Linkage</h2>
              <p className="text-sm text-gray-500">Dynamically update BPMN routes from DMN rules</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {errorMessage && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {errorMessage}
            </div>
          )}
          <p className="text-sm text-gray-600 mb-6">
            Input parameters below. The DMN Engine will evaluate the rules and programmatically alter the BPMN flow.
          </p>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Cargo Weight (kg)</label>
              <input 
                type="number" 
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-shadow outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Urgency Priority</label>
              <select 
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-shadow outline-none"
              >
                <option value="Standard">Standard</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div className="mt-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
            <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Live DMN Evaluation Preview</h4>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Selected Route:</span>
              <span className={`text-sm font-bold ${weight < 1000 || priority === 'Urgent' ? 'text-blue-600' : 'text-teal-600'}`}>
                {weight < 1000 || priority === 'Urgent' ? 'Air Freight Direct' : 'Ocean Freight Consolidation'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors">
            Cancel
          </button>
          <button 
            onClick={executeDmn}
            className="flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg shadow-sm transition-colors"
          >
            <Play className="w-4 h-4" />
            Inject Dynamic Flow
          </button>
        </div>
      </div>
    </div>
  );
}

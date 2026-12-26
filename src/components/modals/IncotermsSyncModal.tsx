import React, { useState, useEffect } from 'react';
import { RefreshCw, X, Box, ArrowRight, Layers } from 'lucide-react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { db } from '../../lib/db';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

const INCOTERMS_TASKS = {
  EXW: {
    seller: ['Export Packaging'],
    buyer: ['Loading at Origin', 'Export Customs', 'Origin Inland Freight', 'Origin Terminal Handling', 'Main Carriage', 'Destination Terminal Handling', 'Import Customs', 'Delivery to Destination', 'Unloading']
  },
  FCA: {
    seller: ['Export Packaging', 'Loading at Origin', 'Export Customs', 'Origin Inland Freight'],
    buyer: ['Origin Terminal Handling', 'Main Carriage', 'Destination Terminal Handling', 'Import Customs', 'Delivery to Destination', 'Unloading']
  },
  FOB: {
    seller: ['Export Packaging', 'Loading at Origin', 'Export Customs', 'Origin Inland Freight', 'Origin Terminal Handling', 'Loading on Vessel'],
    buyer: ['Main Carriage', 'Destination Terminal Handling', 'Import Customs', 'Delivery to Destination', 'Unloading']
  },
  CIF: {
    seller: ['Export Packaging', 'Loading at Origin', 'Export Customs', 'Origin Inland Freight', 'Origin Terminal Handling', 'Loading on Vessel', 'Main Carriage', 'Cargo Insurance'],
    buyer: ['Destination Terminal Handling', 'Import Customs', 'Delivery to Destination', 'Unloading']
  },
  DAP: {
    seller: ['Export Packaging', 'Loading at Origin', 'Export Customs', 'Origin Inland Freight', 'Origin Terminal Handling', 'Loading on Vessel', 'Main Carriage', 'Destination Terminal Handling', 'Delivery to Destination'],
    buyer: ['Import Customs', 'Unloading']
  },
  DDP: {
    seller: ['Export Packaging', 'Loading at Origin', 'Export Customs', 'Origin Inland Freight', 'Origin Terminal Handling', 'Loading on Vessel', 'Main Carriage', 'Destination Terminal Handling', 'Import Customs', 'Delivery to Destination'],
    buyer: ['Unloading']
  }
};

export default function IncotermsSyncModal({ isOpen, onClose, modeler }: Props) {
  const [availableTerms, setAvailableTerms] = useState<string[]>([]);
  const [selectedTerm, setSelectedTerm] = useState<string>('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadIncotermsFromDmn();
    }
  }, [isOpen]);

  const loadIncotermsFromDmn = async () => {
    const versions = useWorkspaceStore.getState().dmnVersions;
    if (versions.length === 0) return;
    
    try {
      const latest = await db.payloads.get(versions[0].id);
      if (!latest || !latest.data) return;

      const parser = new DOMParser();
      const doc = parser.parseFromString(latest.data, 'application/xml');
      
      const rules = Array.from(doc.querySelectorAll('decision[id="Decision_Incoterms"] rule inputEntry text'));
      const terms = rules.map(r => r.textContent?.replace(/"/g, '') || '').filter(t => t);
      
      // Filter only those we have detailed task mappings for, or fallback
      const supported = terms.filter(t => INCOTERMS_TASKS[t as keyof typeof INCOTERMS_TASKS]);
      if (supported.length > 0) {
        setAvailableTerms(supported);
        setSelectedTerm(supported[0]);
      } else {
        // Fallback default
        setAvailableTerms(['EXW', 'FCA', 'FOB', 'CIF', 'DAP', 'DDP']);
        setSelectedTerm('EXW');
      }
    } catch(err) {
      console.error(err);
      setAvailableTerms(['EXW', 'FCA', 'FOB', 'CIF', 'DAP', 'DDP']);
      setSelectedTerm('EXW');
    }
  };

  const generateProcess = async () => {
    if (!modeler || !selectedTerm) return;
    const tasks = INCOTERMS_TASKS[selectedTerm as keyof typeof INCOTERMS_TASKS];
    if (!tasks) return;

    try {
      // Clear current and start new collaboration
      const cli = modeler.get('cli');
      if (!cli) {
        setErrorNotice("BPMN CLI extension is required for auto-generation. Please ensure it's loaded.");
        return;
      }

      // 1. Create base diagram
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_Incoterm" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:collaboration id="Collaboration_1">
    <bpmn:participant id="Participant_Seller" name="Seller" processRef="Process_Seller" />
    <bpmn:participant id="Participant_Buyer" name="Buyer" processRef="Process_Buyer" />
  </bpmn:collaboration>
  <bpmn:process id="Process_Seller" isExecutable="false" />
  <bpmn:process id="Process_Buyer" isExecutable="false" />
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_1">
      <bpmndi:BPMNShape id="Participant_Seller_di" bpmnElement="Participant_Seller" isHorizontal="true">
        <dc:Bounds x="150" y="100" width="1200" height="250" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Participant_Buyer_di" bpmnElement="Participant_Buyer" isHorizontal="true">
        <dc:Bounds x="150" y="400" width="1200" height="250" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

      await modeler.importXML(xml);

      const modeling = modeler.get('modeling');
      const elementRegistry = modeler.get('elementRegistry');
      const elementFactory = modeler.get('elementFactory');
      
      const sellerPool = elementRegistry.get('Participant_Seller');
      const buyerPool = elementRegistry.get('Participant_Buyer');

      let currentX = 250;
      let lastElement: unknown = null;

      // Start Event (Seller)
      const startEvent = elementFactory.createShape({ type: 'bpmn:StartEvent' });
      modeling.createShape(startEvent, { x: 200, y: 225 }, sellerPool, { attach: false });
      lastElement = startEvent;

      const createTasks = (taskList: string[], pool: any, y: number, color: any) => {
        taskList.forEach(taskName => {
          const task = elementFactory.createShape({ type: 'bpmn:Task' });
          modeling.createShape(task, { x: currentX, y }, pool);
          modeling.updateProperties(task, { name: taskName });
          modeling.setColor(task, color);
          
          modeling.createConnection(lastElement, task, { type: 'bpmn:SequenceFlow' }, pool);
          
          lastElement = task;
          currentX += 150;
        });
      };

      // Create Seller Tasks
      createTasks(tasks.seller, sellerPool, 225, { fill: '#dcfce7', stroke: '#16a34a' });
      
      // If there are buyer tasks, create an intermediate message flow, then buyer tasks
      if (tasks.buyer.length > 0) {
        const handoverEvent = elementFactory.createShape({ type: 'bpmn:IntermediateCatchEvent' });
        modeling.createShape(handoverEvent, { x: currentX - 75, y: 525 }, buyerPool);
        modeling.updateProperties(handoverEvent, { name: 'Risk Handover' });
        
        modeling.createConnection(lastElement, handoverEvent, { type: 'bpmn:MessageFlow' });
        lastElement = handoverEvent;
        
        createTasks(tasks.buyer, buyerPool, 525, { fill: '#e0f2fe', stroke: '#0284c7' });
      }

      // End Event
      const endEvent = elementFactory.createShape({ type: 'bpmn:EndEvent' });
      modeling.createShape(endEvent, { x: currentX, y: tasks.buyer.length > 0 ? 525 : 225 }, tasks.buyer.length > 0 ? buyerPool : sellerPool);
      modeling.createConnection(lastElement, endEvent, { type: 'bpmn:SequenceFlow' }, tasks.buyer.length > 0 ? buyerPool : sellerPool);

      // Auto Layout (if available)
      try {
        // Just fit viewport
        const canvas = modeler.get('canvas');
        canvas.zoom('fit-viewport');
      } catch(e) {}

      onClose();
    } catch(err) {
      console.error(err);
      setErrorNotice('Failed to generate Incoterm BPMN process.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-indigo-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center">
              <RefreshCw className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Auto-Link Incoterms</h2>
              <p className="text-sm text-gray-500">Generate BPMN responsibilities from DMN variables</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorNotice && (
          <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between">
            <span>{errorNotice}</span>
            <button onClick={() => setErrorNotice(null)} className="text-rose-500 hover:text-rose-700 font-bold ml-2">✕</button>
          </div>
        )}

        <div className="p-6">
          {availableTerms.length === 0 ? (
            <div className="text-center py-6 text-gray-500 text-sm">
              No Incoterms found in your DMN models. Please configure the Incoterms Validator in the DMN tab first.
            </div>
          ) : (
            <>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Detected Incoterms from DMN
              </label>
              <div className="grid grid-cols-3 gap-3 mb-6">
                {availableTerms.map(term => (
                  <button
                    key={term}
                    onClick={() => setSelectedTerm(term)}
                    className={`py-2 px-3 rounded-lg border-2 text-sm font-bold transition-all ${selectedTerm === term ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:border-indigo-300'}`}
                  >
                    {term}
                  </button>
                ))}
              </div>

              {selectedTerm && INCOTERMS_TASKS[selectedTerm as keyof typeof INCOTERMS_TASKS] && (
                <div className="bg-gray-50 rounded-lg p-4 mb-2 text-sm">
                  <div className="flex items-start gap-4 mb-4">
                    <div className="w-20 font-bold text-green-700">Seller Tasks</div>
                    <div className="flex-1 flex flex-wrap gap-1.5">
                      {INCOTERMS_TASKS[selectedTerm as keyof typeof INCOTERMS_TASKS].seller.map(t => (
                        <span key={t} className="bg-green-100 text-green-800 text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap">{t}</span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="w-20 font-bold text-sky-700">Buyer Tasks</div>
                    <div className="flex-1 flex flex-wrap gap-1.5">
                      {INCOTERMS_TASKS[selectedTerm as keyof typeof INCOTERMS_TASKS].buyer.map(t => (
                        <span key={t} className="bg-sky-100 text-sky-800 text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap">{t}</span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition-colors">
            Cancel
          </button>
          <button 
            onClick={generateProcess}
            disabled={!selectedTerm}
            className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            <Layers className="w-4 h-4" />
            Generate Swimlanes
          </button>
        </div>
      </div>
    </div>
  );
}

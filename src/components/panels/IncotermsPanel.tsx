import React, { useState } from 'react';
import { Shield, Check, X, Box, Info } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  modeler: any;
}

const INCOTERMS = [
  { code: 'EXW', name: 'Ex Works', risk: 'Named Place', cost: 'Named Place', ins: 'false' },
  { code: 'FCA', name: 'Free Carrier', risk: 'Named Place', cost: 'Named Place', ins: 'false' },
  { code: 'CPT', name: 'Carriage Paid To', risk: 'Handover to Carrier', cost: 'Destination', ins: 'false' },
  { code: 'CIP', name: 'Carriage and Ins. Paid To', risk: 'Handover to Carrier', cost: 'Destination', ins: 'true' },
  { code: 'DAP', name: 'Delivered at Place', risk: 'Destination', cost: 'Destination', ins: 'false' },
  { code: 'DPU', name: 'Delivered at Place Unloaded', risk: 'Destination Unloaded', cost: 'Destination Unloaded', ins: 'false' },
  { code: 'DDP', name: 'Delivered Duty Paid', risk: 'Destination', cost: 'Destination', ins: 'false' },
  { code: 'FAS', name: 'Free Alongside Ship', risk: 'Alongside Ship', cost: 'Alongside Ship', ins: 'false' },
  { code: 'FOB', name: 'Free On Board', risk: 'On Board Vessel', cost: 'On Board Vessel', ins: 'false' },
  { code: 'CFR', name: 'Cost and Freight', risk: 'On Board Vessel', cost: 'Destination Port', ins: 'false' },
  { code: 'CIF', name: 'Cost, Insurance, Freight', risk: 'On Board Vessel', cost: 'Destination Port', ins: 'true' }
];

export default function IncotermsPanel({ isOpen, onClose, modeler }: Props) {
  const [selectedTerms, setSelectedTerms] = useState<string[]>(['EXW', 'FOB', 'CIF', 'DDP']);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const toggleTerm = (code: string) => {
    setSelectedTerms(prev => 
      prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]
    );
  };

  const injectIncoterms = async () => {
    if (!modeler) return;
    try {
      const { xml } = await modeler.saveXML({ format: true });
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');

      const definitions = doc.querySelector('definitions') || doc.querySelector('dmn\\:definitions');
      if (!definitions) return;

      // Check if it already exists, remove it if so to replace
      const existingDecision = doc.querySelector('decision[id="Decision_Incoterms"]');
      if (existingDecision) {
        existingDecision.remove();
      }

      // Build decision node
      const decisionEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'decision');
      decisionEl.setAttribute('id', 'Decision_Incoterms');
      decisionEl.setAttribute('name', 'Incoterms 2020 Parameters');

      const decisionTableEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'decisionTable');
      decisionTableEl.setAttribute('id', 'DecisionTable_Incoterms');
      decisionTableEl.setAttribute('hitPolicy', 'UNIQUE');

      // Input
      const inputEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'input');
      inputEl.setAttribute('id', 'Input_Incoterm');
      inputEl.setAttribute('label', 'Incoterm');
      const inputExpEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'inputExpression');
      inputExpEl.setAttribute('id', 'InputExpression_Incoterm');
      inputExpEl.setAttribute('typeRef', 'string');
      const inputTextEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'text');
      inputTextEl.textContent = 'Incoterm';
      inputExpEl.appendChild(inputTextEl);
      inputEl.appendChild(inputExpEl);
      decisionTableEl.appendChild(inputEl);

      // Outputs
      const outputs = [
        { id: 'Output_Risk', label: 'Risk Transfer Point', name: 'RiskTransferPoint', typeRef: 'string' },
        { id: 'Output_Cost', label: 'Cost Transfer Point', name: 'CostTransferPoint', typeRef: 'string' },
        { id: 'Output_Insurance', label: 'Insurance Required', name: 'InsuranceRequired', typeRef: 'boolean' }
      ];

      outputs.forEach(o => {
        const outEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'output');
        outEl.setAttribute('id', o.id);
        outEl.setAttribute('label', o.label);
        outEl.setAttribute('name', o.name);
        outEl.setAttribute('typeRef', o.typeRef);
        decisionTableEl.appendChild(outEl);
      });

      // Add rules
      const termsToInject = INCOTERMS.filter(t => selectedTerms.includes(t.code));
      termsToInject.forEach((term, idx) => {
        const ruleEl = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'rule');
        ruleEl.setAttribute('id', `Rule_Incoterm_${term.code}`);

        const inEntry = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'inputEntry');
        inEntry.setAttribute('id', `In_${term.code}`);
        const inText = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'text');
        inText.textContent = `"${term.code}"`;
        inEntry.appendChild(inText);
        ruleEl.appendChild(inEntry);

        const outs = [
          { val: `"${term.risk}"`, id: `Out_${term.code}_Risk` },
          { val: `"${term.cost}"`, id: `Out_${term.code}_Cost` },
          { val: term.ins, id: `Out_${term.code}_Ins` }
        ];

        outs.forEach(o => {
          const outEntry = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'outputEntry');
          outEntry.setAttribute('id', o.id);
          const outText = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/MODEL/', 'text');
          outText.textContent = o.val;
          outEntry.appendChild(outText);
          ruleEl.appendChild(outEntry);
        });

        decisionTableEl.appendChild(ruleEl);
      });

      decisionEl.appendChild(decisionTableEl);
      definitions.appendChild(decisionEl);

      // Handle DI
      const dmndi = doc.querySelector('DMNDiagram') || doc.querySelector('dmndi\\:DMNDiagram');
      if (dmndi) {
        const existingShape = dmndi.querySelector('DMNShape[dmnElementRef="Decision_Incoterms"]') || dmndi.querySelector('dmndi\\:DMNShape[dmnElementRef="Decision_Incoterms"]');
        if (!existingShape) {
          const shape = doc.createElementNS('https://www.omg.org/spec/DMN/20191111/DMNDI/', 'dmndi:DMNShape');
          shape.setAttribute('id', 'DMNShape_Incoterms');
          shape.setAttribute('dmnElementRef', 'Decision_Incoterms');
          
          const bounds = doc.createElementNS('http://www.omg.org/spec/DMN/20180521/DC/', 'dc:Bounds');
          bounds.setAttribute('height', '80');
          bounds.setAttribute('width', '180');
          bounds.setAttribute('x', '150');
          bounds.setAttribute('y', '150');
          shape.appendChild(bounds);
          dmndi.appendChild(shape);
        }
      }

      const serializer = new XMLSerializer();
      const newXml = serializer.serializeToString(doc);
      
      await modeler.importXML(newXml);
      
      // Select the new node
      try {
        const activeViewer = modeler.getActiveViewer();
        const registry = activeViewer.get('elementRegistry');
        const selection = activeViewer.get('selection');
        const el = registry.get('Decision_Incoterms');
        if (el && selection) {
          selection.select(el);
        }
      } catch(e) {}
      
      onClose();
    } catch(err) {
      console.error(err);
      setErrorNotice('Failed to inject Incoterms');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="absolute top-16 right-4 w-96 bg-white shadow-xl border border-gray-200 rounded-lg flex flex-col z-30 overflow-hidden animate-fade-in max-h-[80%]">
      <div className="flex justify-between items-center p-4 border-b border-gray-200 bg-indigo-50">
        <h3 className="text-sm font-bold text-indigo-900 flex items-center gap-2">
          <Box className="w-5 h-5 text-indigo-600" />
          Incoterms 2020 Validator
        </h3>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      {errorNotice && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs flex justify-between items-center">
          <span>{errorNotice}</span>
          <button onClick={() => setErrorNotice(null)} className="font-bold ml-2">✕</button>
        </div>
      )}
      
      <div className="flex-1 overflow-y-auto p-4 bg-gray-50/50">
        <div className="mb-4">
          <p className="text-xs text-gray-600 leading-relaxed mb-3">
            Select the Incoterms rules to support in your freight decision model. We will automatically generate a Decision Table mapping each term to its Risk Transfer, Cost Transfer, and Insurance requirements.
          </p>
        </div>

        <div className="space-y-2 mb-4">
          {INCOTERMS.map((term) => {
            const isSelected = selectedTerms.includes(term.code);
            return (
              <div 
                key={term.code}
                className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50/60 border-indigo-200' : 'bg-white border-gray-200 hover:border-indigo-300'}`}
                onClick={() => toggleTerm(term.code)}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-4 h-4 rounded border flex items-center justify-center ${isSelected ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300'}`}>
                    {isSelected && <Check className="w-3 h-3 text-white" />}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-gray-800">{term.code}</div>
                    <div className="text-[10px] text-gray-500">{term.name}</div>
                  </div>
                </div>
                {isSelected && (
                  <div className="text-[10px] text-indigo-700 bg-indigo-100/50 px-2 py-0.5 rounded text-right leading-tight max-w-[120px]">
                    Risk: {term.risk}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="p-4 border-t border-gray-200 bg-white">
        <button
          onClick={injectIncoterms}
          disabled={selectedTerms.length === 0}
          className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold py-2.5 rounded shadow-sm transition-colors flex items-center justify-center gap-2"
        >
          <Shield className="w-4 h-4" />
          Inject Parameters Table
        </button>
      </div>
    </div>
  );
}

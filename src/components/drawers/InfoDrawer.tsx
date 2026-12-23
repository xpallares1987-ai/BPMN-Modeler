import React from 'react';
import { Info, X } from 'lucide-react';

interface Props {
  element: { id: string; type: string; name: string } | null;
  isOpen: boolean;
  onClose: () => void;
}

const getDocsForType = (type: string) => {
  if (type.includes('StartEvent')) return "Start Events indicate where a particular Process will start. They have no incoming Sequence Flows.";
  if (type.includes('EndEvent')) return "End Events indicate where a Process will end. They have no outgoing Sequence Flows.";
  if (type.includes('UserTask')) return "A User Task represents that a human performer executes the Task with the assistance of a software application.";
  if (type.includes('ServiceTask')) return "A Service Task is a Task that uses some sort of service, which could be a Web service or an automated application.";
  if (type.includes('BusinessRuleTask')) return "A Business Rule Task provides a mechanism for the Process to provide input to a Business Rules Engine and to get the output of calculations.";
  if (type.includes('ManualTask')) return "A Manual Task is a Task that is expected to be performed without the aid of any business process execution engine or any application.";
  if (type.includes('SequenceFlow')) return "A Sequence Flow is used to show the order that activities will be performed in a Process.";
  if (type.includes('ExclusiveGateway')) return "An Exclusive Gateway is used to create alternative paths within a Process flow.";
  if (type.includes('ParallelGateway')) return "A Parallel Gateway is used to synchronize concurrent paths or to create concurrent paths.";
  if (type.includes('IntermediateCatchEvent')) return "An Intermediate Catch Event waits for a specific trigger (like a message or timer) before continuing the flow.";
  if (type === 'dmn:Decision') return "A Decision represents the act of determining an output value from a number of input values, using logic defined in a Decision Table or Expression.";
  if (type === 'dmn:InputData') return "Input Data denotes information used as an input by one or more Decisions.";
  if (type === 'dmn:DecisionTable') return "A Decision Table is a tabular representation of a set of related input and output expressions, organized into rules.";
  
  return "General element without specific contextual hints available. Ensure it is configured properly according to the schema.";
}

export default function InfoDrawer({ element, isOpen, onClose }: Props) {
  if (!isOpen) return null;
  
  return (
    <div className="absolute right-0 top-0 bottom-0 w-72 bg-white shadow-xl border-l border-gray-200 flex flex-col z-30 transform transition-transform">
      <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-gray-50 flex-shrink-0">
         <div className="flex items-center space-x-2">
           <Info className="w-4 h-4 text-blue-600" />
           <h3 className="text-sm font-bold text-gray-800">Element Info</h3>
         </div>
         <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
           <X className="w-4 h-4" />
         </button>
      </div>
      <div className="flex-1 p-4 overflow-y-auto">
        {element ? (
          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Type</div>
              <div className="text-sm font-mono bg-gray-100 text-gray-700 p-1.5 rounded break-all">{element.type}</div>
            </div>
            {element.name && (
              <div>
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Name / Label</div>
                <div className="text-sm text-gray-800 font-medium">{element.name}</div>
              </div>
            )}
            <div>
               <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Documentation & Hints</div>
               <div className="text-sm text-gray-600 leading-relaxed border-l-2 border-blue-200 pl-3 py-1">
                 {getDocsForType(element.type)}
               </div>
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-gray-400 text-sm text-center px-4 italic">
            <Info className="w-8 h-8 text-gray-200 mb-3" />
            Click on any diagram element to view its documentation and hints.
          </div>
        )}
      </div>
    </div>
  );
}

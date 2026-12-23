import React, { useState } from 'react';
import { DollarSign, ChevronUp, ChevronDown, Activity, FileSpreadsheet } from 'lucide-react';

interface Props {
  totalCost: number;
  breakdown: Array<{ name: string; cost: number; source: string }>;
  isLoading: boolean;
}

export default function CostTrackerOverlay({ totalCost, breakdown, isLoading }: Props) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="absolute bottom-6 right-6 z-40">
      <div className="bg-white/95 backdrop-blur-sm border border-gray-200 shadow-lg rounded-xl overflow-hidden transition-all duration-300 w-64">
        
        {/* Header - Always visible */}
        <div 
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-3 bg-gradient-to-r from-emerald-600 to-teal-700 cursor-pointer flex items-center justify-between text-white"
        >
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-white/20 rounded-md">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] font-medium text-emerald-100 uppercase tracking-wider">Est. Process Cost</p>
              {isLoading ? (
                <div className="h-5 w-16 bg-white/20 animate-pulse rounded mt-0.5"></div>
              ) : (
                <h3 className="text-lg font-bold leading-none">${totalCost.toLocaleString()}</h3>
              )}
            </div>
          </div>
          {isExpanded ? <ChevronUp className="w-4 h-4 text-emerald-200" /> : <ChevronDown className="w-4 h-4 text-emerald-200" />}
        </div>

        {/* Expanded Breakdown */}
        {isExpanded && (
          <div className="p-3 max-h-64 overflow-y-auto bg-gray-50/50">
            {breakdown.length === 0 ? (
              <div className="text-center py-4 text-gray-500 text-xs">
                <Activity className="w-6 h-6 mx-auto mb-2 opacity-20" />
                No cost-incurring tasks detected on canvas.
              </div>
            ) : (
              <div className="space-y-2">
                {breakdown.map((item, idx) => (
                  <div key={idx} className="flex items-start justify-between text-xs bg-white p-2 rounded border border-gray-100 shadow-sm">
                    <div className="pr-2">
                      <p className="font-semibold text-gray-700 line-clamp-1" title={item.name}>{item.name}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <FileSpreadsheet className={`w-3 h-3 ${item.source === 'DMN Linked' ? 'text-indigo-500' : 'text-gray-400'}`} />
                        <p className="text-[9px] text-gray-500">{item.source}</p>
                      </div>
                    </div>
                    <span className="font-bold text-gray-900">${item.cost.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        
      </div>
    </div>
  );
}

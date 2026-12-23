import React, { useEffect, useRef } from 'react';
import { AlignLeft, CheckCircle2, AlertTriangle, AlertCircle, HelpCircle, Clock } from 'lucide-react';

export interface SimulationLog {
  message: string;
  time: number;
  type?: 'info' | 'warning' | 'error' | 'decision' | 'success';
}

interface SimulationLogsPanelProps {
  logs: SimulationLog[];
  isSimulating: boolean;
}

export function SimulationLogsPanel({ logs, isSimulating }: SimulationLogsPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new logs are added
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const getLogIcon = (type?: string) => {
    switch (type) {
      case 'warning': return <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />;
      case 'error': return <AlertCircle className="w-3.5 h-3.5 text-red-500" />;
      case 'decision': return <HelpCircle className="w-3.5 h-3.5 text-purple-500" />;
      case 'success': return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />;
      default: return <Clock className="w-3.5 h-3.5 text-blue-400" />;
    }
  };

  const getLogStyle = (type?: string) => {
    switch (type) {
      case 'warning': return 'bg-amber-50/50 border-amber-100 text-amber-900';
      case 'error': return 'bg-red-50/50 border-red-100 text-red-900';
      case 'decision': return 'bg-purple-50/50 border-purple-100 text-purple-900';
      case 'success': return 'bg-emerald-50/50 border-emerald-100 text-emerald-900';
      default: return 'bg-slate-50/50 border-slate-100 text-slate-700';
    }
  };

  if (logs.length === 0 && !isSimulating) {
    return null; // Only show when logs exist or simulation is running
  }

  return (
    <div className="absolute left-6 bottom-32 w-80 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-lg flex flex-col z-30 animate-fade-in max-h-72">
      <div className="flex items-center gap-2 p-2.5 border-b border-slate-100 bg-slate-50 rounded-t-lg">
        <AlignLeft className="w-4 h-4 text-slate-500" />
        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Simulation Event Log</span>
        {isSimulating && (
          <span className="ml-auto flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
        )}
      </div>
      
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-2 space-y-1.5 min-h-[100px] scroll-smooth"
      >
        {logs.length === 0 ? (
          <div className="text-xs text-slate-400 text-center py-4 italic">Waiting for simulation events...</div>
        ) : (
          logs.map((log, index) => (
            <div 
              key={index} 
              className={`flex gap-2.5 p-2 rounded text-[11px] border leading-relaxed animate-fade-in transition-colors ${getLogStyle(log.type)}`}
            >
              <div className="mt-0.5 shrink-0">
                {getLogIcon(log.type)}
              </div>
              <div className="flex-1">
                <span className="font-semibold opacity-70 mr-2">T+{log.time.toFixed(1)}d</span>
                <span>{log.message}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

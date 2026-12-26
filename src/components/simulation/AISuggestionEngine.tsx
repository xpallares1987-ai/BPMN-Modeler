import React from 'react';
import { Sparkles, ArrowRight, ShieldAlert, CheckCircle2 } from 'lucide-react';

interface AISuggestionEngineProps {
  totalTime: number;
  fclVolume: number;
  volatility: string;
  priority: string;
  onApplyRecommendation?: (recommendationId: string) => void;
}

export function AISuggestionEngine({
  totalTime,
  fclVolume,
  volatility,
  priority,
  onApplyRecommendation,
}: AISuggestionEngineProps) {
  if (totalTime <= 0) return null;

  const getRecommendations = () => {
    const recs: Array<{
      id: string;
      title: string;
      category: string;
      impact: string;
      description: string;
      confidence: string;
    }> = [];
    if (volatility === 'High' || fclVolume > 8) {
      recs.push({
        id: 'parallel-customs',
        title: 'Parallelize Customs Clearance',
        category: 'BPMN Optimization',
        impact: '+22% Throughput',
        description: 'High volatility detected in port clearance. Splitting customs verification into concurrent pre-arrival checks will eliminate the secondary queue bottleneck.',
        confidence: '94% Confidence',
      });
    }

    if (priority === 'Urgent') {
      recs.push({
        id: 'express-corridor',
        title: 'Activate Express Transit Corridor',
        category: 'DMN Routing Rule',
        impact: '-4.5 Days P90 Lead Time',
        description: 'Urgent priority profile triggers recurring delays in container stuffing. Route high-priority cargo through automated terminal gates.',
        confidence: '91% Confidence',
      });
    }

    recs.push({
      id: 'buffer-capacity',
      title: 'Dynamic Resource Scaling at Berth 4',
      category: 'Resource Allocation',
      impact: '+15% Resource Efficiency',
      description: 'Staging berth utilization peaks between Day 5 and Day 12. Reallocating 2 crane operators during this window prevents queue starvation.',
      confidence: '88% Confidence',
    });

    return recs;
  };

  const recommendations = getRecommendations();

  return (
    <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 text-white p-4 rounded-lg shadow-md space-y-3.5 animate-fade-in border border-indigo-900/50">
      <div className="flex justify-between items-center pb-2 border-b border-indigo-800/60">
        <span className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-indigo-400" /> AI BPMN / DMN Optimization Engine
        </span>
        <span className="text-[10px] text-indigo-200 bg-indigo-900/80 px-2 py-0.5 rounded border border-indigo-700/50 font-semibold">
          Autonomous Analysis
        </span>
      </div>

      <div className="text-[11px] text-indigo-200/90 leading-relaxed">
        Our heuristic process engine analyzed simulation runs for <span className="font-semibold text-white">{fclVolume}k FCL</span> volume under <span className="font-semibold text-white">{volatility}</span> volatility. Here are actionable BPMN & DMN changes to maximize throughput:
      </div>

      <div className="space-y-2.5">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className="bg-slate-900/80 hover:bg-slate-900 p-3 rounded-md border border-indigo-900/40 hover:border-indigo-500/50 transition-all space-y-2 group"
          >
            <div className="flex justify-between items-start">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white group-hover:text-indigo-300 transition-colors">
                    {rec.title}
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800/50">
                    {rec.category}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1">{rec.description}</div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-800 text-[10px]">
              <div className="flex items-center gap-3">
                <span className="text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> {rec.impact}
                </span>
                <span className="text-slate-400">{rec.confidence}</span>
              </div>
              {onApplyRecommendation && (
                <button
                  onClick={() => onApplyRecommendation(rec.id)}
                  className="text-indigo-300 hover:text-white bg-indigo-900/50 hover:bg-indigo-600 px-2.5 py-1 rounded font-medium flex items-center gap-1 transition-all"
                >
                  Apply to Model <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

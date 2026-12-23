import React from 'react';
import { Play, SkipBack, SkipForward } from 'lucide-react';

interface SimulationPlaybackControlProps {
  totalTime: number;
  playbackDay: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onDayChange: (day: number) => void;
}

export function SimulationPlaybackControl({
  totalTime,
  playbackDay,
  isPlaying,
  onTogglePlay,
  onDayChange,
}: SimulationPlaybackControlProps) {
  if (totalTime <= 0) return null;

  const maxDays = Math.ceil(totalTime);

  const handleStepBack = () => {
    onDayChange(Math.max(0, playbackDay - 1));
  };

  const handleStepForward = () => {
    onDayChange(Math.min(maxDays, playbackDay + 1));
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 to-blue-950 text-white p-4 rounded-lg shadow-md space-y-3 animate-fade-in">
      <div className="flex justify-between items-center">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
          <Play className="w-3.5 h-3.5 text-blue-400 fill-blue-400" /> VCR Timeline Playback
        </span>
        <span className="text-xs font-mono font-bold bg-blue-900/80 text-blue-200 px-2 py-0.5 rounded border border-blue-700/50">
          Day {playbackDay} of {maxDays}
        </span>
      </div>
      
      <div className="flex items-center gap-2">
        <button
          onClick={handleStepBack}
          className="p-2 bg-slate-800 hover:bg-slate-700 text-white rounded transition-colors shadow-xs"
          title="Step Backward 1 Day"
        >
          <SkipBack className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onTogglePlay}
          className="p-2 bg-blue-600 hover:bg-blue-500 text-white rounded transition-colors shadow-xs"
          title={isPlaying ? 'Pause Playback' : 'Play Simulation Time'}
        >
          {isPlaying ? <span className="w-3.5 h-3.5 block bg-white rounded-xs" /> : <Play className="w-3.5 h-3.5 fill-white" />}
        </button>

        <button
          onClick={handleStepForward}
          className="p-2 bg-slate-800 hover:bg-slate-700 text-white rounded transition-colors shadow-xs"
          title="Step Forward 1 Day"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>

        <input 
          type="range"
          min="0"
          max={maxDays}
          value={playbackDay}
          onChange={e => onDayChange(parseInt(e.target.value))}
          className="w-full accent-blue-500 cursor-pointer ml-1"
        />
      </div>

      <div className="text-[11px] text-slate-300 bg-slate-800/80 p-2.5 rounded border border-slate-700/50 space-y-1 transition-all duration-300">
        <div className="flex justify-between font-semibold text-slate-200">
          <span>Active State at Day {playbackDay}:</span>
          <span className={playbackDay > (totalTime * 0.7) ? 'text-amber-400' : 'text-emerald-400'}>
            {playbackDay === 0 ? 'Not Started' : playbackDay >= totalTime ? 'Process Completed' : 'Bottleneck Shift Active'}
          </span>
        </div>
        <div className="text-slate-400">
          {playbackDay < 5 ? 'Cargo ingestion & initial container stuffing in progress.' : playbackDay < 15 ? 'Vessel transit and port congestion bottleneck evaluation.' : 'Customs clearance, final delivery, and throughput reconciliation.'}
        </div>
      </div>
    </div>
  );
}

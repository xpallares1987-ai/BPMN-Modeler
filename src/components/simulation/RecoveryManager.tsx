import React, { useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw, AlertTriangle, X } from 'lucide-react';
import { recoveryDb, RecoverySnapshot } from '../../db/recoveryDb';

interface SimulationStateSnapshot {
  fclVolume: number;
  priority: string;
  volatility: string;
  playbackSpeed: number;
  playbackDay: number;
  timestamp: string;
}

interface RecoveryManagerProps {
  fclVolume: number;
  priority: string;
  volatility: string;
  playbackSpeed: number;
  playbackDay: number;
  onRestore: (snapshot: SimulationStateSnapshot) => void;
}

export function RecoveryManager({
  fclVolume,
  priority,
  volatility,
  playbackSpeed,
  playbackDay,
  onRestore,
}: RecoveryManagerProps) {
  const [savedSnapshot, setSavedSnapshot] = useState<SimulationStateSnapshot | null>(null);
  const [showBanner, setShowBanner] = useState(false);

  // Periodically save state to IndexedDB to simulate crash recovery cache
  useEffect(() => {
    const saveState = async () => {
      const snapshot: RecoverySnapshot = {
        id: 'latest',
        fclVolume,
        priority,
        volatility,
        playbackSpeed,
        playbackDay,
        timestamp: new Date().toISOString(),
      };
      try {
        await recoveryDb.snapshots.put(snapshot);
      } catch (e) {
        console.error('Failed to save to IndexedDB recovery cache', e);
      }
    };
    saveState();
  }, [fclVolume, priority, volatility, playbackSpeed, playbackDay]);

  // On mount, check if there's a cached state that differs or indicates unexpected termination
  useEffect(() => {
    const loadState = async () => {
      try {
        const parsed = await recoveryDb.snapshots.get('latest');
        if (parsed) {
          // If snapshot has active progress, offer recovery
          if (parsed.playbackDay > 0 || parsed.fclVolume !== 5) {
            setSavedSnapshot(parsed);
            setShowBanner(true);
          }
        }
      } catch (e) {
        console.error('Failed to load from IndexedDB recovery cache', e);
      }
    };
    loadState();
  }, []);

  const handleRestore = () => {
    if (savedSnapshot) {
      onRestore(savedSnapshot);
      setShowBanner(false);
    }
  };

  const handleDismiss = async () => {
    setShowBanner(false);
    try {
      await recoveryDb.snapshots.delete('latest');
    } catch (e) {
      console.error('Failed to clear IndexedDB recovery cache', e);
    }
  };

  if (!showBanner || !savedSnapshot) return null;

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 shadow-sm flex items-start gap-3 animate-fade-in text-xs text-amber-900">
      <div className="p-2 bg-amber-100 rounded-md text-amber-700 mt-0.5">
        <AlertTriangle className="w-4 h-4" />
      </div>
      <div className="flex-1 space-y-1">
        <div className="font-bold flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 text-amber-600 animate-spin" /> Previous Simulation State Detected
          </span>
          <button
            onClick={handleDismiss}
            className="text-amber-500 hover:text-amber-800 p-0.5"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-amber-800">
          Our recovery manager detected an active session from <span className="font-semibold">{new Date(savedSnapshot.timestamp).toLocaleTimeString()}</span> ({savedSnapshot.fclVolume}k FCL, Day {savedSnapshot.playbackDay}). Would you like to restore your last valid cache?
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={handleRestore}
            className="bg-amber-600 hover:bg-amber-700 text-white font-medium px-3 py-1 rounded shadow-xs transition-colors flex items-center gap-1"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Restore State
          </button>
          <button
            onClick={handleDismiss}
            className="bg-white hover:bg-amber-100 text-amber-800 border border-amber-300 font-medium px-2.5 py-1 rounded transition-colors"
          >
            Start Fresh
          </button>
        </div>
      </div>
    </div>
  );
}

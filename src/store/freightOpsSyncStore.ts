import { create } from 'zustand';
import type { SqliteEquipmentType } from '../lib/sqlitePersistence';

export interface SyncedLoadPlan {
  equipmentType: SqliteEquipmentType;
  containerCount: number;
  totalWeightKg: number;
  totalVolumeCbm: number;
  utilizationPct: number;
  unitPresetName: string;
  unitQuantity: number;
  syncedAt: number;
}

export interface SyncedRoutePlan {
  polCode: string;
  podCode: string;
  tradeLane: string;
  corridorName: string;
  transitDays: number;
  delayBufferDays: number;
  disruptionSurchargeUsd: number;
  chokepoints: string[];
  rerouteMode: string;
  co2TonnesPerFeu?: number;
  syncedAt: number;
}

export interface SyncedRunnerSnapshot {
  carrier: string;
  tradeLane: string;
  equipmentType: SqliteEquipmentType;
  priority: string;
  incoterm: string;
  cargoValueUsd: number;
  hsCode: string;
  containerCount: number;
  syncedAt: number;
}

interface FreightOpsSyncState {
  loadPlan: SyncedLoadPlan | null;
  routePlan: SyncedRoutePlan | null;
  runnerSnapshot: SyncedRunnerSnapshot | null;
  lastSyncMessage: string | null;
  syncLoadPlan: (plan: Omit<SyncedLoadPlan, 'syncedAt'>) => void;
  syncRoutePlan: (plan: Omit<SyncedRoutePlan, 'syncedAt'>) => void;
  syncRunnerSnapshot: (snap: Omit<SyncedRunnerSnapshot, 'syncedAt'>) => void;
  clearOpsSync: () => void;
}

const STORAGE_KEY = 'seaflow-freight-ops-sync-v1';

function readPersistedState(): Pick<FreightOpsSyncState, 'loadPlan' | 'routePlan' | 'runnerSnapshot'> {
  if (typeof window === 'undefined') {
    return { loadPlan: null, routePlan: null, runnerSnapshot: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { loadPlan: null, routePlan: null, runnerSnapshot: null };
    const parsed = JSON.parse(raw);
    return {
      loadPlan: parsed?.loadPlan ?? null,
      routePlan: parsed?.routePlan ?? null,
      runnerSnapshot: parsed?.runnerSnapshot ?? null,
    };
  } catch {
    return { loadPlan: null, routePlan: null, runnerSnapshot: null };
  }
}

function writePersistedState(
  state: Pick<FreightOpsSyncState, 'loadPlan' | 'routePlan' | 'runnerSnapshot'>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('[freightOpsSyncStore] Failed to persist freight ops sync state:', err);
  }
}

const initial = readPersistedState();

export const useFreightOpsSyncStore = create<FreightOpsSyncState>((set, get) => ({
  loadPlan: initial.loadPlan,
  routePlan: initial.routePlan,
  runnerSnapshot: initial.runnerSnapshot,
  lastSyncMessage: null,

  syncLoadPlan: (plan) => {
    const loadPlan: SyncedLoadPlan = { ...plan, syncedAt: Date.now() };
    const next = {
      loadPlan,
      routePlan: get().routePlan,
      runnerSnapshot: get().runnerSnapshot,
    };
    writePersistedState(next);
    set({
      loadPlan,
      lastSyncMessage: `Synced ${plan.containerCount}× ${plan.equipmentType} (${plan.utilizationPct.toFixed(0)}% util, ${plan.totalVolumeCbm.toFixed(1)} CBM) to Quote Builder & Runner.`,
    });
  },

  syncRoutePlan: (plan) => {
    const routePlan: SyncedRoutePlan = { ...plan, syncedAt: Date.now() };
    const next = {
      loadPlan: get().loadPlan,
      routePlan,
      runnerSnapshot: get().runnerSnapshot,
    };
    writePersistedState(next);
    set({
      routePlan,
      lastSyncMessage: `Synced ${plan.tradeLane} (${plan.transitDays}d transit, +$${plan.disruptionSurchargeUsd} disruption surcharge) to Quote Builder & Runner.`,
    });
  },

  syncRunnerSnapshot: (snap) => {
    const runnerSnapshot: SyncedRunnerSnapshot = { ...snap, syncedAt: Date.now() };
    const next = {
      loadPlan: get().loadPlan,
      routePlan: get().routePlan,
      runnerSnapshot,
    };
    writePersistedState(next);
    set({
      runnerSnapshot,
      lastSyncMessage: `Synced ${snap.carrier} · ${snap.tradeLane} · ${snap.equipmentType} from Simulation Runner.`,
    });
  },

  clearOpsSync: () => {
    writePersistedState({ loadPlan: null, routePlan: null, runnerSnapshot: null });
    set({
      loadPlan: null,
      routePlan: null,
      runnerSnapshot: null,
      lastSyncMessage: null,
    });
  },
}));

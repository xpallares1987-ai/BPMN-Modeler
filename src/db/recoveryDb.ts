import Dexie, { Table } from 'dexie';

export interface RecoverySnapshot {
  id: string; // Only keeping one active snapshot, so id will be "latest"
  fclVolume: number;
  priority: string;
  volatility: string;
  playbackSpeed: number;
  playbackDay: number;
  timestamp: string;
}

export class RecoveryDB extends Dexie {
  snapshots!: Table<RecoverySnapshot>;

  constructor() {
    super('SupplyChainSimulationDB');
    this.version(1).stores({
      snapshots: 'id, timestamp'
    });
  }
}

export const recoveryDb = new RecoveryDB();

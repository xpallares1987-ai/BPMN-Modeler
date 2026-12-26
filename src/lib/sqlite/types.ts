/**
 * @fileoverview Shared TypeScript interfaces and row types for SQLite WASM persistence.
 * Re-exported from `src/lib/sqlitePersistence.ts` for backwards compatibility.
 */

import type { LogisticsResource, ModelType, Template, VersionSnapshot } from '../storage';
import type { FclMonteCarloConfig, FclMonteCarloResult } from '../fclMonteCarloConfig';

export interface PersistedSqliteBlob {
  bytes: Uint8Array;
  updatedAt: number;
  schemaVersion: number;
}

export interface SqliteTableCounts {
  model_versions: number;
  templates: number;
  simulation_runs: number;
  fcl_quotes: number;
  freight_quotes: number;
  active_shipments: number;
  customers: number;
  logistics_resources: number;
  audit_events: number;
}

export type SqliteEquipmentType = '20DC' | '40DC' | '40HC' | 'LCL';

export interface SqliteSimulationRunRow {
  id: string;
  run_type: string;
  created_at: number;
  priority: string;
  destination: string;
  fcl_volume: number;
  samples_count: number;
  distribution_model: string;
  sla_target_days: number;
  mean_days: number;
  p50_days: number;
  p90_days: number;
  p99_days: number;
  risk_percentage: number;
  on_time_percentage: number;
  top_bottleneck: string;
  carrier: string;
  trade_lane: string;
  equipment_type: SqliteEquipmentType;
}

export interface SqliteSimulationRunDetail extends SqliteSimulationRunRow {
  bins: Array<{ range: string; count: number; exceedsSla?: boolean }>;
  bottleneckBreakdown: Array<{ name: string; avgContributionDays: number; triggerRatePct?: number }>;
}

export interface SqliteBackupStats {
  initialized: boolean;
  schemaVersion: number;
  sizeBytes: number;
  lastSyncedAt: number | null;
  integrityOk: boolean;
  tables: SqliteTableCounts;
  recentSimulations: SqliteSimulationRunRow[];
}

export interface SqliteSyncSummary {
  sizeBytes: number;
  syncedAt: number;
  tables: SqliteTableCounts;
}

export interface SqliteImportSummary {
  fileName: string;
  sizeBytes: number;
  restoredVersions: number;
  restoredTemplates: number;
  restoredResources: number;
  restoredQuotes: number;
  simulationRunsAvailable: number;
  warnings: string[];
}

export interface SqliteQueryResult {
  columns: string[];
  rows: Array<Array<string | number | null>>;
  rowCount: number;
  truncated: boolean;
  durationMs: number;
}

export interface RecordSimulationRunInput {
  runType: 'monte_carlo_fcl' | 'discrete_supply_chain' | 'sensitivity' | 'form_dmn_bpmn_runner';
  priority: string;
  destination: string;
  fclVolume: number;
  result: FclMonteCarloResult;
  config?: FclMonteCarloConfig;
  carrier?: string;
  tradeLane?: string;
  equipmentType?: SqliteEquipmentType;
}

export interface WorkspaceStoreSnapshotInput {
  bpmnVersions?: VersionSnapshot[];
  dmnVersions?: VersionSnapshot[];
  formVersions?: VersionSnapshot[];
  templates?: Template[];
  logisticsResources?: LogisticsResource[];
  modelMetadata?: Record<string, any>;
  diagramTags?: Record<string, string[]>;
  lastModified?: Record<string, string>;
}

export interface WorkspaceStoreHydrationBridge {
  getState: () => WorkspaceStoreSnapshotInput & {
    queueTemplateLoad?: (tab: ModelType, data: string, name?: string) => void;
  };
  setState: (patch: Record<string, any>) => void;
}

export interface SqliteFreightQuoteRow {
  id: string;
  quote_ref: string;
  customer_name: string;
  trade_lane: string;
  incoterm: string;
  equipment_type: SqliteEquipmentType;
  unit_count: number;
  selected_carrier: string;
  service_loop: string;
  buy_total_usd: number;
  sell_total_usd: number;
  margin_usd: number;
  margin_pct: number;
  transit_days: number;
  validity_date: string;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Booked';
  created_at: number;
}

export interface SaveFreightQuoteInput {
  id?: string;
  quoteRef: string;
  customerName: string;
  tradeLane: string;
  incoterm: string;
  equipmentType: SqliteEquipmentType;
  unitCount: number;
  selectedCarrier: string;
  serviceLoop?: string;
  buyTotalUsd: number;
  sellTotalUsd: number;
  marginUsd: number;
  marginPct: number;
  transitDays: number;
  validityDate: string;
  status?: 'Draft' | 'Sent' | 'Accepted' | 'Booked';
  quotePayload?: Record<string, unknown>;
}

export type ShipmentStage =
  | 'Booked'
  | 'Gate-In & VGM'
  | 'Export Customs'
  | 'On Water'
  | 'Port Arrival'
  | 'Import Customs'
  | 'Delivered';

export type ShipmentStatus = 'On Track' | 'At Risk' | 'Action Required' | 'Delivered';

export interface SqliteShipmentRow {
  id: string;
  booking_ref: string;
  customer_name: string;
  carrier: string;
  trade_lane: string;
  equipment_type: SqliteEquipmentType;
  container_count: number;
  incoterm: string;
  current_stage: ShipmentStage;
  etd: string;
  eta: string;
  vgm_cutoff: string;
  si_cutoff: string;
  free_time_days: number;
  days_at_port: number;
  demurrage_risk_usd: number;
  status: ShipmentStatus;
  quote_ref: string;
  notes: string;
  updated_at: number;
}

export interface UpsertShipmentInput {
  id?: string;
  bookingRef: string;
  customerName: string;
  carrier: string;
  tradeLane: string;
  equipmentType: SqliteEquipmentType;
  containerCount: number;
  incoterm: string;
  currentStage: ShipmentStage;
  etd: string;
  eta: string;
  vgmCutoff?: string;
  siCutoff?: string;
  freeTimeDays: number;
  daysAtPort: number;
  demurrageRiskUsd: number;
  status: ShipmentStatus;
  quoteRef?: string;
  notes?: string;
}

export type CustomerContractTier = 'Spot' | 'Preferred' | 'Enterprise';

export interface SqliteCustomerRow {
  id: string;
  customer_code: string;
  company_name: string;
  contract_tier: CustomerContractTier;
  discount_pct: number;
  default_incoterm: string;
  preferred_currency: string;
  payment_terms: string;
  contact_email: string;
  trade_lane_focus: string;
  notes: string;
  updated_at: number;
}

export interface UpsertCustomerInput {
  id?: string;
  customerCode: string;
  companyName: string;
  contractTier: CustomerContractTier;
  discountPct: number;
  defaultIncoterm: string;
  preferredCurrency: string;
  paymentTerms: string;
  contactEmail?: string;
  tradeLaneFocus?: string;
  notes?: string;
}

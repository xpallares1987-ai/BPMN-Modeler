/**
 * @fileoverview SQLite WASM relational schema DDL and idempotent migration helpers.
 */

import type { Database } from 'sql.js';

export const SQLITE_RELATIONAL_SCHEMA_SQL = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS workspace_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS model_versions (
    id TEXT PRIMARY KEY,
    model_type TEXT NOT NULL,
    version_label TEXT,
    author TEXT,
    description TEXT,
    tag TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    timestamp INTEGER NOT NULL,
    payload_text TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_model_versions_type_time
    ON model_versions (model_type, timestamp DESC);

  CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    model_type TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    author TEXT,
    version TEXT,
    is_published INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    payload_text TEXT NOT NULL,
    svg_preview TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_templates_type
    ON templates (model_type, created_at DESC);

  CREATE TABLE IF NOT EXISTS simulation_runs (
    id TEXT PRIMARY KEY,
    run_type TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    priority TEXT,
    destination TEXT,
    fcl_volume INTEGER,
    samples_count INTEGER,
    distribution_model TEXT,
    sla_target_days REAL,
    mean_days REAL,
    p50_days REAL,
    p90_days REAL,
    p99_days REAL,
    risk_percentage REAL,
    on_time_percentage REAL,
    top_bottleneck TEXT,
    carrier TEXT,
    trade_lane TEXT,
    equipment_type TEXT,
    config_json TEXT,
    result_json TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_simulation_runs_created
    ON simulation_runs (created_at DESC);

  CREATE TABLE IF NOT EXISTS fcl_quotes (
    id TEXT PRIMARY KEY,
    label TEXT,
    carrier_name TEXT,
    origin_port TEXT,
    destination_port TEXT,
    container_size TEXT,
    container_count INTEGER,
    transit_days INTEGER,
    incoterm TEXT,
    total_landed_usd REAL,
    cost_per_teu_usd REAL,
    cii_rating TEXT,
    created_at INTEGER NOT NULL,
    quote_json TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_fcl_quotes_cost
    ON fcl_quotes (cost_per_teu_usd ASC);

  CREATE TABLE IF NOT EXISTS logistics_resources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT,
    cost_per_hour REAL,
    capacity INTEGER,
    availability TEXT,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS freight_quotes (
    id TEXT PRIMARY KEY,
    quote_ref TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    trade_lane TEXT NOT NULL,
    incoterm TEXT NOT NULL,
    equipment_type TEXT NOT NULL,
    unit_count INTEGER NOT NULL DEFAULT 1,
    selected_carrier TEXT NOT NULL,
    service_loop TEXT,
    buy_total_usd REAL NOT NULL,
    sell_total_usd REAL NOT NULL,
    margin_usd REAL NOT NULL,
    margin_pct REAL NOT NULL,
    transit_days INTEGER NOT NULL,
    validity_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Draft',
    quote_json TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_freight_quotes_created
    ON freight_quotes (created_at DESC);

  CREATE TABLE IF NOT EXISTS active_shipments (
    id TEXT PRIMARY KEY,
    booking_ref TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    carrier TEXT NOT NULL,
    trade_lane TEXT NOT NULL,
    equipment_type TEXT NOT NULL,
    container_count INTEGER NOT NULL DEFAULT 1,
    incoterm TEXT NOT NULL,
    current_stage TEXT NOT NULL,
    etd TEXT NOT NULL,
    eta TEXT NOT NULL,
    vgm_cutoff TEXT,
    si_cutoff TEXT,
    free_time_days INTEGER NOT NULL DEFAULT 5,
    days_at_port INTEGER NOT NULL DEFAULT 0,
    demurrage_risk_usd REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'On Track',
    quote_ref TEXT,
    notes TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_active_shipments_updated
    ON active_shipments (updated_at DESC);

  CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    details_json TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_events_created
    ON audit_events (created_at DESC);

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    customer_code TEXT NOT NULL,
    company_name TEXT NOT NULL,
    contract_tier TEXT NOT NULL DEFAULT 'Spot',
    discount_pct REAL NOT NULL DEFAULT 0,
    default_incoterm TEXT NOT NULL DEFAULT 'CIF',
    preferred_currency TEXT NOT NULL DEFAULT 'USD',
    payment_terms TEXT NOT NULL DEFAULT 'Net 30',
    contact_email TEXT,
    trade_lane_focus TEXT,
    notes TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_customers_updated
    ON customers (updated_at DESC);
`;

const SIMULATION_RUN_MIGRATIONS = [
  'ALTER TABLE simulation_runs ADD COLUMN carrier TEXT;',
  'ALTER TABLE simulation_runs ADD COLUMN trade_lane TEXT;',
  'ALTER TABLE simulation_runs ADD COLUMN equipment_type TEXT;',
] as const;

export function applyRelationalSchema(database: Database): void {
  database.run(SQLITE_RELATIONAL_SCHEMA_SQL);

  // Safe idempotent schema migrations for previously persisted SQLite .db files
  for (const ddl of SIMULATION_RUN_MIGRATIONS) {
    try {
      database.run(ddl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/duplicate column name/i.test(msg)) {
        console.warn('[sqliteSchema] Migration statement skipped with unexpected error:', ddl, msg);
      }
    }
  }
}

/**
 * @fileoverview In-Browser SQLite 3 WASM Relational Persistence Adapter (sql.js).
 *
 * Runs 100% locally in the browser with zero external servers, zero database fees,
 * and full offline support. Stores a real relational SQLite `.db` binary inside
 * IndexedDB (`db.keyval`) and supports one-click portable `.db` file export,
 * integrity-verified `.db` restore, automatic Monte Carlo simulation run logging,
 * and safe read-only SQL inspection.
 */

import type { Database, SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { saveAs } from 'file-saver';
import { db as dexieDb } from './db';
import type { LogisticsResource, ModelType, Template, VersionSnapshot } from './storage';
import {
  loadSavedFreightQuotes,
  persistSavedFreightQuotes,
  type SavedFreightQuote,
} from './fclFreightAnalytics';
import type { FclMonteCarloConfig, FclMonteCarloResult } from './fclMonteCarloConfig';
import {
  isSafeRasterDataUrl,
  sanitizeSvgMarkup,
  sanitizeUploadedFormJson,
  sanitizeUploadedXml,
} from './uploadSanitizer';
import { createSecureId } from './idUtils';
import { applyRelationalSchema } from './sqlite/schema';
import type {
  CustomerContractTier,
  PersistedSqliteBlob,
  RecordSimulationRunInput,
  SaveFreightQuoteInput,
  ShipmentStage,
  ShipmentStatus,
  SqliteBackupStats,
  SqliteCustomerRow,
  SqliteEquipmentType,
  SqliteFreightQuoteRow,
  SqliteImportSummary,
  SqliteQueryResult,
  SqliteShipmentRow,
  SqliteSimulationRunDetail,
  SqliteSimulationRunRow,
  SqliteSyncSummary,
  SqliteTableCounts,
  UpsertCustomerInput,
  UpsertShipmentInput,
  WorkspaceStoreHydrationBridge,
  WorkspaceStoreSnapshotInput,
} from './sqlite/types';

export type {
  CustomerContractTier,
  RecordSimulationRunInput,
  SaveFreightQuoteInput,
  ShipmentStage,
  ShipmentStatus,
  SqliteBackupStats,
  SqliteCustomerRow,
  SqliteEquipmentType,
  SqliteFreightQuoteRow,
  SqliteImportSummary,
  SqliteQueryResult,
  SqliteShipmentRow,
  SqliteSimulationRunDetail,
  SqliteSimulationRunRow,
  SqliteSyncSummary,
  SqliteTableCounts,
  UpsertCustomerInput,
  UpsertShipmentInput,
  WorkspaceStoreHydrationBridge,
  WorkspaceStoreSnapshotInput,
};

const ACTIVE_FCL_SNAPSHOT_KEY = 'seaflow-fcl-active-executive-snapshot-v1';

function readStoredActiveFclSnapshot(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_FCL_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredActiveFclSnapshot(snapshot: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_FCL_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('[sqlitePersistence] Failed to persist active FCL snapshot to localStorage:', err);
  }
}

export const SQLITE_IDB_KEY = 'seaflow-sqlite-wasm-db-v1';
export const SQLITE_SCHEMA_VERSION = 1;
export const MAX_SQLITE_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const MAX_SQL_QUERY_ROWS = 100;

// Standard 16-byte SQLite 3 file header: "SQLite format 3\0"
const SQLITE_HEADER_MAGIC = [
  0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
  0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
];

let registeredStoreBridge: WorkspaceStoreHydrationBridge | null = null;

/**
 * Registers the Zustand workspace store bridge so the SQLite adapter can read/hydrate
 * store state with zero circular module imports.
 */
export function registerWorkspaceStoreBridge(bridge: WorkspaceStoreHydrationBridge): void {
  registeredStoreBridge = bridge;
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null;
let dbInstance: Database | null = null;
let lastPersistedAt: number | null = null;
let lastByteSize = 0;
let operationQueue: Promise<unknown> = Promise.resolve();

function withSqliteLock<T>(task: () => Promise<T>): Promise<T> {
  const next = operationQueue.then(task, task);
  operationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function loadSqlJsEngine(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = import('sql.js').then((mod) => {
      const initSqlJs = mod.default ?? (mod as unknown as typeof mod.default);
      return initSqlJs({
        locateFile: () => sqlWasmUrl,
      });
    });
  }
  return sqlJsPromise;
}

// Schema DDL & idempotent migrations extracted to ./sqlite/schema.ts

function normalizeEquipmentType(raw: string | null | undefined, fclVolume: number, priority: string): SqliteEquipmentType {
  const upper = `${raw || ''} ${priority || ''}`.toUpperCase();
  if (upper.includes('LCL')) return 'LCL';
  if (upper.includes('20DC') || upper.includes("20'DC") || upper.includes('20FT')) return '20DC';
  if (upper.includes('40DC') || upper.includes("40'DC")) return '40DC';
  if (upper.includes('40HC') || upper.includes("40'HC") || upper.includes('45HC')) return '40HC';
  if (fclVolume <= 1) return 'LCL';
  if (fclVolume <= 6) return '20DC';
  return '40HC';
}

function inferCarrierName(rawCarrier: string | null | undefined, destination: string, topBottleneck: string): string {
  const explicit = (rawCarrier || '').trim();
  if (explicit) return explicit.replace(/\s*\(Fallback\)\s*/i, '').trim();

  const corpus = `${destination || ''} ${topBottleneck || ''}`;
  const knownCarriers = ['Maersk', 'MSC', 'CMA CGM', 'Hapag-Lloyd', 'COSCO', 'ONE', 'Evergreen'];
  for (const c of knownCarriers) {
    if (corpus.toLowerCase().includes(c.toLowerCase())) return c;
  }

  const parenMatch = destination.match(/\(([^)]+)\)\s*$/);
  if (parenMatch && !/^[A-Z]{5}$/.test(parenMatch[1].trim())) {
    return parenMatch[1].replace(/\s*\(Fallback\)\s*/i, '').trim();
  }
  return 'Maersk';
}

function inferTradeLane(rawLane: string | null | undefined, destination: string): string {
  const explicit = (rawLane || '').trim();
  if (explicit) return explicit;

  const arrowMatch = destination.match(/([A-Z]{5})\s*(?:→|->)\s*([A-Z]{5})/);
  if (arrowMatch) return `${arrowMatch[1]} → ${arrowMatch[2]}`;

  const d = (destination || '').toUpperCase();
  if (d.includes('NLRTM') || d.includes('ROTTERDAM')) return 'CNSHA → NLRTM';
  if (d.includes('ESBCN') || d.includes('BARCELONA')) return 'CNSHA → ESBCN';
  if (d.includes('DEHAM') || d.includes('HAMBURG')) return 'SGSIN → DEHAM';
  if (d.includes('USLAX') || d.includes('LOS ANGELES')) return 'CNSHA → USLAX';
  if (d.includes('USNYC') || d.includes('NEW YORK')) return 'CNSZX → USNYC';
  return 'CNSHA → NLRTM';
}

function hasValidSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.length < SQLITE_HEADER_MAGIC.length) return false;
  for (let i = 0; i < SQLITE_HEADER_MAGIC.length; i++) {
    if (bytes[i] !== SQLITE_HEADER_MAGIC[i]) return false;
  }
  return true;
}

function checkIntegrity(database: Database): boolean {
  try {
    const res = database.exec('PRAGMA integrity_check;');
    const val = res?.[0]?.values?.[0]?.[0];
    return typeof val === 'string' && val.toLowerCase() === 'ok';
  } catch {
    return false;
  }
}

async function ensureDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  const SQL = await loadSqlJsEngine();

  let restoredBytes: Uint8Array | null = null;
  try {
    const stored = await dexieDb.keyval.get(SQLITE_IDB_KEY);
    const val = stored?.value as PersistedSqliteBlob | undefined;
    if (val?.bytes) {
      const candidate = val.bytes instanceof Uint8Array ? val.bytes : new Uint8Array(val.bytes);
      if (hasValidSqliteHeader(candidate)) {
        restoredBytes = candidate;
        lastPersistedAt = typeof val.updatedAt === 'number' ? val.updatedAt : null;
        lastByteSize = candidate.byteLength;
      }
    }
  } catch (err) {
    console.warn('Could not load persisted SQLite WASM buffer from IndexedDB; initializing fresh DB:', err);
  }

  const database = restoredBytes ? new SQL.Database(restoredBytes) : new SQL.Database();
  applyRelationalSchema(database);
  dbInstance = database;

  if (!restoredBytes) {
    await persistDatabaseToIdb(database);
  }

  return database;
}

async function persistDatabaseToIdb(database: Database): Promise<number> {
  const bytes = database.export();
  const now = Date.now();
  await dexieDb.keyval.put({
    key: SQLITE_IDB_KEY,
    value: {
      bytes,
      updatedAt: now,
      schemaVersion: SQLITE_SCHEMA_VERSION,
    } satisfies PersistedSqliteBlob,
  });
  lastPersistedAt = now;
  lastByteSize = bytes.byteLength;
  return bytes.byteLength;
}

function queryScalarInt(database: Database, sql: string): number {
  try {
    const res = database.exec(sql);
    const raw = res?.[0]?.values?.[0]?.[0];
    return typeof raw === 'number' ? raw : Number(raw || 0);
  } catch {
    return 0;
  }
}

function collectTableCounts(database: Database): SqliteTableCounts {
  return {
    model_versions: queryScalarInt(database, 'SELECT COUNT(*) FROM model_versions;'),
    templates: queryScalarInt(database, 'SELECT COUNT(*) FROM templates;'),
    simulation_runs: queryScalarInt(database, 'SELECT COUNT(*) FROM simulation_runs;'),
    fcl_quotes: queryScalarInt(database, 'SELECT COUNT(*) FROM fcl_quotes;'),
    freight_quotes: queryScalarInt(database, 'SELECT COUNT(*) FROM freight_quotes;'),
    active_shipments: queryScalarInt(database, 'SELECT COUNT(*) FROM active_shipments;'),
    customers: queryScalarInt(database, 'SELECT COUNT(*) FROM customers;'),
    logistics_resources: queryScalarInt(database, 'SELECT COUNT(*) FROM logistics_resources;'),
    audit_events: queryScalarInt(database, 'SELECT COUNT(*) FROM audit_events;'),
  };
}

function fetchRecentSimulationRows(database: Database, limit = 12): SqliteSimulationRunRow[] {
  const rows: SqliteSimulationRunRow[] = [];
  const stmt = database.prepare(`
    SELECT
      id, run_type, created_at, priority, destination, fcl_volume,
      samples_count, distribution_model, sla_target_days, mean_days,
      p50_days, p90_days, p99_days, risk_percentage, on_time_percentage,
      top_bottleneck, carrier, trade_lane, equipment_type
    FROM simulation_runs
    ORDER BY created_at DESC
    LIMIT ?;
  `);
  try {
    stmt.bind([limit]);
    while (stmt.step()) {
      const r = stmt.getAsObject();
      const destination = String(r.destination ?? '');
      const priority = String(r.priority ?? '');
      const fclVolume = Number(r.fcl_volume ?? 0);
      const topBottleneck = String(r.top_bottleneck ?? '');
      rows.push({
        id: String(r.id ?? ''),
        run_type: String(r.run_type ?? 'monte_carlo_fcl'),
        created_at: Number(r.created_at ?? 0),
        priority,
        destination,
        fcl_volume: fclVolume,
        samples_count: Number(r.samples_count ?? 0),
        distribution_model: String(r.distribution_model ?? ''),
        sla_target_days: Number(r.sla_target_days ?? 0),
        mean_days: Number(r.mean_days ?? 0),
        p50_days: Number(r.p50_days ?? 0),
        p90_days: Number(r.p90_days ?? 0),
        p99_days: Number(r.p99_days ?? 0),
        risk_percentage: Number(r.risk_percentage ?? 0),
        on_time_percentage: Number(r.on_time_percentage ?? 0),
        top_bottleneck: topBottleneck,
        carrier: inferCarrierName(typeof r.carrier === 'string' ? r.carrier : null, destination, topBottleneck),
        trade_lane: inferTradeLane(typeof r.trade_lane === 'string' ? r.trade_lane : null, destination),
        equipment_type: normalizeEquipmentType(
          typeof r.equipment_type === 'string' ? r.equipment_type : null,
          fclVolume,
          `${priority} ${topBottleneck}`
        ),
      });
    }
  } finally {
    stmt.free();
  }
  return rows;
}

function logAuditEvent(
  database: Database,
  eventType: string,
  summary: string,
  details?: Record<string, unknown>
): void {
  database.run(
    `INSERT INTO audit_events (event_type, summary, details_json, created_at) VALUES (?, ?, ?, ?);`,
    [eventType, summary, details ? JSON.stringify(details) : null, Date.now()]
  );
  // Keep audit log bounded to the latest 250 events to prevent unbounded .db growth
  database.run(`
    DELETE FROM audit_events
    WHERE id NOT IN (SELECT id FROM audit_events ORDER BY created_at DESC LIMIT 250);
  `);
}

/**
 * Mirrors all current workspace models (BPMN, DMN, Form versions + Dexie payloads),
 * custom templates, logistics resources, saved FCL carrier quotes, and active FCL
 * executive snapshot into the in-browser SQLite 3 WASM database.
 */
export async function syncWorkspaceToSqlite(
  reason = 'manual_sync',
  stateOverride?: WorkspaceStoreSnapshotInput,
  serializedStoreJson?: string
): Promise<SqliteSyncSummary> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const state: WorkspaceStoreSnapshotInput =
      stateOverride ?? registeredStoreBridge?.getState() ?? {};
    const allPayloads = await dexieDb.payloads.toArray();
    const payloadMap = new Map(allPayloads.map((p) => [p.id, p]));
    const now = Date.now();

    const versionGroups: Array<{ modelType: ModelType; versions: VersionSnapshot[] }> = [
      { modelType: 'bpmn', versions: state.bpmnVersions || [] },
      { modelType: 'dmn', versions: state.dmnVersions || [] },
      { modelType: 'form', versions: state.formVersions || [] },
    ];

    const savedQuotes = loadSavedFreightQuotes();
    const activeFclSnapshot = readStoredActiveFclSnapshot();

    database.run('BEGIN TRANSACTION;');
    try {
      // 1. Workspace metadata
      const upsertMeta = database.prepare(`
        INSERT INTO workspace_meta (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
      `);
      try {
        upsertMeta.run(['schema_version', String(SQLITE_SCHEMA_VERSION), now]);
        upsertMeta.run(['model_metadata', JSON.stringify(state.modelMetadata || {}), now]);
        upsertMeta.run(['diagram_tags', JSON.stringify(state.diagramTags || {}), now]);
        upsertMeta.run(['last_modified', JSON.stringify(state.lastModified || {}), now]);
        if (activeFclSnapshot) {
          upsertMeta.run(['active_fcl_snapshot', JSON.stringify(activeFclSnapshot), now]);
        }
        if (typeof serializedStoreJson === 'string' && serializedStoreJson.length > 0) {
          upsertMeta.run(['zustand_workspace_snapshot', serializedStoreJson, now]);
        }
        upsertMeta.run(['last_sync_at', String(now), now]);
      } finally {
        upsertMeta.free();
      }

      // 2. Model versions (BPMN, DMN, Form)
      database.run('DELETE FROM model_versions;');
      const insertVersion = database.prepare(`
        INSERT OR REPLACE INTO model_versions (
          id, model_type, version_label, author, description, tag,
          is_pinned, timestamp, payload_text, payload_bytes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      try {
        for (const group of versionGroups) {
          for (const v of group.versions) {
            const payloadText = v.data || payloadMap.get(v.id)?.data || '';
            const payloadBytes = new TextEncoder().encode(payloadText).byteLength;
            insertVersion.run([
              v.id,
              group.modelType,
              v.version || null,
              v.author || 'Local User',
              v.description || null,
              v.tag || null,
              v.isPinned ? 1 : 0,
              typeof v.timestamp === 'number' ? v.timestamp : now,
              payloadText,
              payloadBytes,
            ]);
          }
        }
      } finally {
        insertVersion.free();
      }

      // 3. Custom Templates
      database.run('DELETE FROM templates;');
      const insertTemplate = database.prepare(`
        INSERT OR REPLACE INTO templates (
          id, model_type, name, description, author, version,
          is_published, created_at, payload_text, svg_preview
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      try {
        for (const tpl of state.templates || []) {
          const payload = payloadMap.get(tpl.id);
          const payloadText = tpl.data || payload?.data || '';
          const svgPreview = tpl.svg || payload?.svg || null;
          insertTemplate.run([
            tpl.id,
            tpl.type,
            tpl.name,
            tpl.description || null,
            tpl.author || 'Local User',
            tpl.version || '1.0.0',
            tpl.isPublished ? 1 : 0,
            typeof tpl.timestamp === 'number' ? tpl.timestamp : now,
            payloadText,
            svgPreview,
          ]);
        }
      } finally {
        insertTemplate.free();
      }

      // 4. Logistics Resources
      database.run('DELETE FROM logistics_resources;');
      const insertResource = database.prepare(`
        INSERT OR REPLACE INTO logistics_resources (
          id, name, role, cost_per_hour, capacity, availability, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?);
      `);
      try {
        for (const res of state.logisticsResources || []) {
          insertResource.run([
            res.id,
            res.name,
            res.department || res.category || null,
            typeof res.maxPayloadKg === 'number' ? res.maxPayloadKg : null,
            typeof res.capacityTeu === 'number' ? res.capacityTeu : null,
            res.status || 'active',
            JSON.stringify(res),
          ]);
        }
      } finally {
        insertResource.free();
      }

      // 5. FCL Carrier Comparison Quotes
      database.run('DELETE FROM fcl_quotes;');
      const insertQuote = database.prepare(`
        INSERT OR REPLACE INTO fcl_quotes (
          id, label, carrier_name, origin_port, destination_port,
          container_size, container_count, transit_days, incoterm,
          total_landed_usd, cost_per_teu_usd, cii_rating, created_at, quote_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
      `);
      try {
        for (const q of savedQuotes) {
          insertQuote.run([
            q.id,
            q.label || `${q.carrierName} ${q.polCode} -> ${q.podCode}`,
            q.carrierName || null,
            q.polCode || null,
            q.podCode || null,
            q.containerSize || null,
            typeof q.containerCount === 'number' ? q.containerCount : 1,
            typeof q.transitDays === 'number' ? q.transitDays : null,
            q.incoterm || 'CIF',
            typeof q.totalLandedUsd === 'number' ? q.totalLandedUsd : null,
            typeof q.costPerTeuUsd === 'number' ? q.costPerTeuUsd : null,
            (q as any).ciiRating || null,
            typeof q.savedAt === 'number' ? q.savedAt : now,
            JSON.stringify(q),
          ]);
        }
      } finally {
        insertQuote.free();
      }

      const tables = collectTableCounts(database);
      logAuditEvent(database, 'workspace_sync', `Synchronized workspace to SQLite WASM (${reason})`, {
        model_versions: tables.model_versions,
        templates: tables.templates,
        fcl_quotes: tables.fcl_quotes,
        simulation_runs: tables.simulation_runs,
      });

      database.run('COMMIT;');
      const sizeBytes = await persistDatabaseToIdb(database);
      return { sizeBytes, syncedAt: now, tables };
    } catch (err) {
      try {
        database.run('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  });
}

/**
 * Records a completed Monte Carlo or supply chain simulation run directly
 * into the relational `simulation_runs` SQLite table and persists `.db` bytes.
 */
export async function recordSimulationRunToSqlite(
  input: RecordSimulationRunInput
): Promise<{ id: string; sizeBytes: number }> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const id = createSecureId('sim', 8);
    const now = Date.now();
    const topDriver = input.result.bottleneckBreakdown?.[0];
    const topBottleneck =
      topDriver && topDriver.avgContributionDays > 0
        ? `${topDriver.name} (+${topDriver.avgContributionDays.toFixed(1)}d)`
        : 'None';

    const resolvedCarrier = inferCarrierName(input.carrier, input.destination || '', topBottleneck);
    const resolvedTradeLane = inferTradeLane(input.tradeLane, input.destination || '');
    const resolvedEquipment = normalizeEquipmentType(
      input.equipmentType,
      Number.isFinite(input.fclVolume) ? input.fclVolume : 1,
      `${input.priority || ''} ${topBottleneck}`
    );

    // Store compact summary JSON (omit huge raw sample arrays to keep .db lean)
    const compactResult = {
      mean: input.result.mean,
      p50: input.result.p50,
      p90: input.result.p90,
      p99: input.result.p99,
      min: input.result.min,
      max: input.result.max,
      slaTargetDays: input.result.slaTargetDays,
      riskPercentage: input.result.riskPercentage,
      onTimePercentage: input.result.onTimePercentage,
      samplesCount: input.result.samplesCount,
      distributionModel: input.result.distributionModel,
      carrier: resolvedCarrier,
      tradeLane: resolvedTradeLane,
      equipmentType: resolvedEquipment,
      bins: (input.result.bins || []).slice(0, 24).map((b) => ({
        range: b.range,
        count: b.count,
        exceedsSla: b.exceedsSla,
      })),
      bottleneckBreakdown: input.result.bottleneckBreakdown?.slice(0, 6) || [],
    };

    database.run('BEGIN TRANSACTION;');
    try {
      database.run(
        `
        INSERT INTO simulation_runs (
          id, run_type, created_at, priority, destination, fcl_volume,
          samples_count, distribution_model, sla_target_days, mean_days,
          p50_days, p90_days, p99_days, risk_percentage, on_time_percentage,
          top_bottleneck, carrier, trade_lane, equipment_type, config_json, result_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        [
          id,
          input.runType,
          now,
          input.priority || 'Standard',
          input.destination || 'EU',
          Number.isFinite(input.fclVolume) ? input.fclVolume : 1,
          input.result.samplesCount || 0,
          input.result.distributionModel || 'triangular',
          input.result.slaTargetDays || 45,
          Number(input.result.mean.toFixed(2)),
          Number(input.result.p50.toFixed(2)),
          Number(input.result.p90.toFixed(2)),
          Number(input.result.p99.toFixed(2)),
          Number(input.result.riskPercentage.toFixed(2)),
          Number(input.result.onTimePercentage.toFixed(2)),
          topBottleneck,
          resolvedCarrier,
          resolvedTradeLane,
          resolvedEquipment,
          input.config ? JSON.stringify(input.config) : null,
          JSON.stringify(compactResult),
        ]
      );

      // Retain latest 200 simulation runs in local SQLite
      database.run(`
        DELETE FROM simulation_runs
        WHERE id NOT IN (SELECT id FROM simulation_runs ORDER BY created_at DESC LIMIT 200);
      `);

      logAuditEvent(
        database,
        'simulation_run',
        `Logged ${input.runType} (${input.result.samplesCount} runs · P90 ${input.result.p90.toFixed(1)}d · SLA risk ${input.result.riskPercentage.toFixed(1)}%)`,
        { id, destination: input.destination, priority: input.priority }
      );

      database.run('COMMIT;');
      const sizeBytes = await persistDatabaseToIdb(database);
      return { id, sizeBytes };
    } catch (err) {
      try {
        database.run('ROLLBACK;');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  });
}

/**
 * Returns live diagnostics, integrity status, table counts, and recent
 * simulation runs stored inside the in-browser SQLite WASM database.
 */
export async function getSqliteBackupStats(): Promise<SqliteBackupStats> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const tables = collectTableCounts(database);
    const integrityOk = checkIntegrity(database);
    const recentSimulations = fetchRecentSimulationRows(database, 12);

    let lastSyncFromMeta: number | null = lastPersistedAt;
    try {
      const res = database.exec(`SELECT value FROM workspace_meta WHERE key = 'last_sync_at' LIMIT 1;`);
      const v = res?.[0]?.values?.[0]?.[0];
      if (v) {
        const parsed = Number(v);
        if (Number.isFinite(parsed) && parsed > 0) lastSyncFromMeta = parsed;
      }
    } catch (err) {
      console.warn('[sqlitePersistence] Failed to read lastSyncedAt metadata:', err);
    }

    if (lastByteSize === 0) {
      lastByteSize = database.export().byteLength;
    }

    return {
      initialized: true,
      schemaVersion: SQLITE_SCHEMA_VERSION,
      sizeBytes: lastByteSize,
      lastSyncedAt: lastSyncFromMeta,
      integrityOk,
      tables,
      recentSimulations,
    };
  });
}

/**
 * Queries full historical simulation runs (including compact histogram bins and bottleneck
 * attribution stored in `result_json`) directly from the local SQLite WASM database.
 */
export async function listSimulationRunsFromSqlite(limit = 40): Promise<SqliteSimulationRunDetail[]> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const rows: SqliteSimulationRunDetail[] = [];
    const stmt = database.prepare(`
      SELECT
        id, run_type, created_at, priority, destination, fcl_volume,
        samples_count, distribution_model, sla_target_days, mean_days,
        p50_days, p90_days, p99_days, risk_percentage, on_time_percentage,
        top_bottleneck, carrier, trade_lane, equipment_type, result_json
      FROM simulation_runs
      ORDER BY created_at DESC
      LIMIT ?;
    `);
    try {
      stmt.bind([Math.max(1, Math.min(200, limit))]);
      while (stmt.step()) {
        const r = stmt.getAsObject();
        let parsedBins: Array<{ range: string; count: number; exceedsSla?: boolean }> = [];
        let parsedBottlenecks: Array<{ name: string; avgContributionDays: number; triggerRatePct?: number }> = [];
        let jsonCarrier: string | undefined;
        let jsonTradeLane: string | undefined;
        let jsonEquipment: string | undefined;
        if (typeof r.result_json === 'string' && r.result_json.trim()) {
          try {
            const parsed = JSON.parse(r.result_json);
            if (Array.isArray(parsed?.bins)) {
              parsedBins = parsed.bins;
            }
            if (Array.isArray(parsed?.bottleneckBreakdown)) {
              parsedBottlenecks = parsed.bottleneckBreakdown;
            }
            if (typeof parsed?.carrier === 'string') jsonCarrier = parsed.carrier;
            if (typeof parsed?.tradeLane === 'string') jsonTradeLane = parsed.tradeLane;
            if (typeof parsed?.equipmentType === 'string') jsonEquipment = parsed.equipmentType;
          } catch (err) {
            console.warn('[sqlitePersistence] Malformed simulation config JSON skipped:', err);
          }
        }
        const destination = String(r.destination ?? 'EU');
        const priority = String(r.priority ?? 'Standard');
        const fclVolume = Number(r.fcl_volume ?? 0);
        const topBottleneck = String(r.top_bottleneck ?? 'None');

        rows.push({
          id: String(r.id ?? ''),
          run_type: String(r.run_type ?? 'monte_carlo_fcl'),
          created_at: Number(r.created_at ?? 0),
          priority,
          destination,
          fcl_volume: fclVolume,
          samples_count: Number(r.samples_count ?? 0),
          distribution_model: String(r.distribution_model ?? 'triangular'),
          sla_target_days: Number(r.sla_target_days ?? 45),
          mean_days: Number(r.mean_days ?? 0),
          p50_days: Number(r.p50_days ?? 0),
          p90_days: Number(r.p90_days ?? 0),
          p99_days: Number(r.p99_days ?? 0),
          risk_percentage: Number(r.risk_percentage ?? 0),
          on_time_percentage: Number(r.on_time_percentage ?? 0),
          top_bottleneck: topBottleneck,
          carrier: inferCarrierName(
            typeof r.carrier === 'string' && r.carrier ? r.carrier : jsonCarrier,
            destination,
            topBottleneck
          ),
          trade_lane: inferTradeLane(
            typeof r.trade_lane === 'string' && r.trade_lane ? r.trade_lane : jsonTradeLane,
            destination
          ),
          equipment_type: normalizeEquipmentType(
            typeof r.equipment_type === 'string' && r.equipment_type ? r.equipment_type : jsonEquipment,
            fclVolume,
            `${priority} ${topBottleneck}`
          ),
          bins: parsedBins,
          bottleneckBreakdown: parsedBottlenecks,
        });
      }
    } finally {
      stmt.free();
    }
    return rows;
  });
}

/**
 * Syncs latest workspace state into SQLite and downloads a portable `.db` file
 * that can be backed up locally or inspected in DB Browser for SQLite / DBeaver / sqlite3.
 */
export async function exportSqliteDatabaseFile(
  options: { syncBeforeExport?: boolean; projectSlug?: string } = {}
): Promise<{ fileName: string; sizeBytes: number; tables: SqliteTableCounts }> {
  if (options.syncBeforeExport !== false) {
    await syncWorkspaceToSqlite('pre_export');
  }

  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const bytes = database.export();
    const tables = collectTableCounts(database);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const slug = (options.projectSlug || 'freight-forwarder-workspace')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'freight-forwarder-workspace';
    const fileName = `${slug}-${dateStamp}.db`;

    const binaryCopy = new Uint8Array(bytes.byteLength);
    binaryCopy.set(bytes);
    const blob = new Blob([binaryCopy.buffer], { type: 'application/x-sqlite3' });
    saveAs(blob, fileName);

    return { fileName, sizeBytes: bytes.byteLength, tables };
  });
}

/**
 * Validates and restores a portable `.db` SQLite backup file into both the
 * in-browser SQLite WASM store and the active Zustand/Dexie workspace.
 */
export async function importSqliteDatabaseFile(file: File): Promise<SqliteImportSummary> {
  if (!file) {
    throw new Error('No database file selected.');
  }
  if (file.size === 0) {
    throw new Error(`File "${file.name}" is empty.`);
  }
  if (file.size > MAX_SQLITE_IMPORT_BYTES) {
    throw new Error(`Database file exceeds the 25 MB safety limit.`);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!hasValidSqliteHeader(bytes)) {
    throw new Error('Invalid file format: expected a valid SQLite 3 (.db / .sqlite) database.');
  }

  return withSqliteLock(async () => {
    const SQL = await loadSqlJsEngine();
    const candidateDb = new SQL.Database(bytes);
    const warnings: string[] = [];

    try {
      if (!checkIntegrity(candidateDb)) {
        throw new Error('SQLite integrity check failed: the database file appears corrupted.');
      }

      // Ensure schema exists even if importing an older backup
      applyRelationalSchema(candidateDb);

      // 1. Read and sanitize model versions
      const restoredByTab: Record<ModelType, VersionSnapshot[]> = {
        bpmn: [],
        dmn: [],
        form: [],
      };
      const payloadsToPersist: Array<{ id: string; data: string; svg?: string }> = [];

      const versionStmt = candidateDb.prepare(`
        SELECT id, model_type, version_label, author, description, tag, is_pinned, timestamp, payload_text
        FROM model_versions
        ORDER BY timestamp DESC;
      `);
      try {
        while (versionStmt.step()) {
          const row = versionStmt.getAsObject();
          const modelType = String(row.model_type || '') as ModelType;
          if (modelType !== 'bpmn' && modelType !== 'dmn' && modelType !== 'form') {
            continue;
          }
          const rawPayload = String(row.payload_text || '');
          let safePayload = rawPayload;

          if (rawPayload.trim()) {
            if (modelType === 'form') {
              const res = sanitizeUploadedFormJson(rawPayload);
              if (!res.ok || !res.sanitizedJson) {
                warnings.push(`Skipped invalid Form snapshot "${String(row.id)}": ${res.error || 'malformed JSON'}`);
                continue;
              }
              safePayload = res.sanitizedJson;
            } else {
              const res = sanitizeUploadedXml(rawPayload, modelType);
              if (!res.ok || !res.sanitized) {
                warnings.push(`Skipped invalid ${modelType.toUpperCase()} snapshot "${String(row.id)}": ${res.error || 'malformed XML'}`);
                continue;
              }
              safePayload = res.sanitized;
            }
          }

          const id = String(row.id || createSecureId('restored', 6));
          payloadsToPersist.push({ id, data: safePayload });
          restoredByTab[modelType].push({
            id,
            type: modelType,
            version: row.version_label ? String(row.version_label) : undefined,
            author: String(row.author || 'Restored Backup'),
            description: row.description ? String(row.description) : undefined,
            tag: row.tag ? String(row.tag) : undefined,
            isPinned: Boolean(Number(row.is_pinned || 0)),
            timestamp: Number(row.timestamp || Date.now()),
          });
        }
      } finally {
        versionStmt.free();
      }

      // 2. Read and sanitize templates
      const restoredTemplates: Template[] = [];
      const tplStmt = candidateDb.prepare(`
        SELECT id, model_type, name, description, author, version, is_published, created_at, payload_text, svg_preview
        FROM templates
        ORDER BY created_at DESC;
      `);
      try {
        while (tplStmt.step()) {
          const row = tplStmt.getAsObject();
          const modelType = String(row.model_type || '') as ModelType;
          if (modelType !== 'bpmn' && modelType !== 'dmn' && modelType !== 'form') continue;

          const rawPayload = String(row.payload_text || '');
          let safePayload = rawPayload;
          if (rawPayload.trim()) {
            if (modelType === 'form') {
              const res = sanitizeUploadedFormJson(rawPayload);
              if (!res.ok || !res.sanitizedJson) continue;
              safePayload = res.sanitizedJson;
            } else {
              const res = sanitizeUploadedXml(rawPayload, modelType);
              if (!res.ok || !res.sanitized) continue;
              safePayload = res.sanitized;
            }
          }

          const rawSvg = row.svg_preview ? String(row.svg_preview) : undefined;
          const safeSvg = rawSvg
            ? isSafeRasterDataUrl(rawSvg)
              ? rawSvg
              : sanitizeSvgMarkup(rawSvg) || undefined
            : undefined;

          const id = String(row.id || createSecureId('tpl', 6));
          payloadsToPersist.push({ id, data: safePayload, svg: safeSvg });
          restoredTemplates.push({
            id,
            type: modelType,
            name: String(row.name || 'Restored Template'),
            description: String(row.description || ''),
            author: String(row.author || 'Restored Backup'),
            version: String(row.version || '1.0.0'),
            isPublished: Boolean(Number(row.is_published || 0)),
            timestamp: Number(row.created_at || Date.now()),
          });
        }
      } finally {
        tplStmt.free();
      }

      // 3. Read logistics resources
      const restoredResources: LogisticsResource[] = [];
      const resStmt = candidateDb.prepare('SELECT payload_json FROM logistics_resources;');
      try {
        while (resStmt.step()) {
          const row = resStmt.getAsObject();
          try {
            const parsed = JSON.parse(String(row.payload_json || '{}'));
            if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
              restoredResources.push(parsed as LogisticsResource);
            }
          } catch (err) {
            console.warn('[sqlitePersistence] Skipped malformed logistics_resources row:', err);
          }
        }
      } finally {
        resStmt.free();
      }

      // 4. Read saved FCL quotes
      const restoredQuotes: SavedFreightQuote[] = [];
      const quoteStmt = candidateDb.prepare('SELECT quote_json FROM fcl_quotes ORDER BY created_at DESC LIMIT 6;');
      try {
        while (quoteStmt.step()) {
          const row = quoteStmt.getAsObject();
          try {
            const parsed = JSON.parse(String(row.quote_json || '{}'));
            if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
              restoredQuotes.push(parsed as SavedFreightQuote);
            }
          } catch (err) {
            console.warn('[sqlitePersistence] Skipped malformed fcl_quotes row:', err);
          }
        }
      } finally {
        quoteStmt.free();
      }

      // 5. Read active FCL snapshot + workspace metadata
      let restoredMeta: Record<string, any> | null = null;
      let restoredActiveFcl: Record<string, unknown> | null = null;
      const metaStmt = candidateDb.prepare('SELECT key, value FROM workspace_meta;');
      try {
        while (metaStmt.step()) {
          const row = metaStmt.getAsObject();
          const key = String(row.key || '');
          const val = String(row.value || '');
          if (key === 'model_metadata') {
            try {
              const parsed = JSON.parse(val);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                restoredMeta = parsed;
              }
            } catch (err) {
              console.warn('[sqlitePersistence] Failed to parse restored workspace metadata:', err);
            }
          } else if (key === 'active_fcl_snapshot') {
            try {
              const parsed = JSON.parse(val);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'inputs' in parsed) {
                restoredActiveFcl = parsed as Record<string, unknown>;
              }
            } catch (err) {
              console.warn('[sqlitePersistence] Failed to parse restored active FCL snapshot:', err);
            }
          }
        }
      } finally {
        metaStmt.free();
      }

      // Hydrate Dexie payloads & Zustand store
      if (payloadsToPersist.length > 0) {
        await dexieDb.payloads.bulkPut(payloadsToPersist);
      }

      const totalRestoredVersions =
        restoredByTab.bpmn.length + restoredByTab.dmn.length + restoredByTab.form.length;

      const storePatch: Record<string, any> = {};
      if (totalRestoredVersions > 0) {
        storePatch.bpmnVersions = restoredByTab.bpmn;
        storePatch.dmnVersions = restoredByTab.dmn;
        storePatch.formVersions = restoredByTab.form;
      }
      if (restoredTemplates.length > 0) {
        storePatch.templates = restoredTemplates;
      }
      if (restoredResources.length > 0) {
        storePatch.logisticsResources = restoredResources;
      }
      if (restoredMeta) {
        storePatch.modelMetadata = restoredMeta;
      }
      if (Object.keys(storePatch).length > 0 && registeredStoreBridge) {
        registeredStoreBridge.setState(storePatch);
      }

      // Queue the newest restored version of each tab so active editors load it seamlessly
      for (const tab of ['bpmn', 'dmn', 'form'] as ModelType[]) {
        const newest = restoredByTab[tab][0];
        if (newest) {
          const payload = payloadsToPersist.find((p) => p.id === newest.id);
          if (payload?.data) {
            registeredStoreBridge
              ?.getState()
              ?.queueTemplateLoad?.(tab, payload.data, newest.description || `Restored ${tab.toUpperCase()}`);
          }
        }
      }

      if (restoredQuotes.length > 0) {
        persistSavedFreightQuotes(restoredQuotes);
      }
      if (restoredActiveFcl) {
        writeStoredActiveFclSnapshot(restoredActiveFcl);
      }

      const simulationRunsAvailable = queryScalarInt(candidateDb, 'SELECT COUNT(*) FROM simulation_runs;');
      logAuditEvent(candidateDb, 'database_restore', `Restored SQLite backup "${file.name}"`, {
        restoredVersions: totalRestoredVersions,
        restoredTemplates: restoredTemplates.length,
        restoredQuotes: restoredQuotes.length,
        simulationRunsAvailable,
      });

      // Swap live DB instance and persist to IndexedDB
      if (dbInstance && dbInstance !== candidateDb) {
        try {
          dbInstance.close();
        } catch {
          // ignore
        }
      }
      dbInstance = candidateDb;
      const persistedSize = await persistDatabaseToIdb(candidateDb);

      return {
        fileName: file.name,
        sizeBytes: persistedSize,
        restoredVersions: totalRestoredVersions,
        restoredTemplates: restoredTemplates.length,
        restoredResources: restoredResources.length,
        restoredQuotes: restoredQuotes.length,
        simulationRunsAvailable,
        warnings,
      };
    } catch (err) {
      try {
        candidateDb.close();
      } catch {
        // ignore
      }
      throw err;
    }
  });
}

/**
 * Executes a strict read-only SQL query (`SELECT`, `WITH`, `PRAGMA`, `EXPLAIN`)
 * against the in-browser SQLite WASM database for relational inspection.
 */
export async function runReadOnlySqlQuery(rawSql: string): Promise<SqliteQueryResult> {
  const cleaned = rawSql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();

  if (!cleaned) {
    throw new Error('Enter a SQL SELECT query to inspect your local database.');
  }

  // Strip a single optional trailing semicolon and reject chained multi-statements
  const withoutTrailingSemi = cleaned.replace(/;\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    throw new Error('Only single read-only SQL statements are allowed in the inspector.');
  }

  const upper = withoutTrailingSemi.toUpperCase();
  const isAllowedStart =
    upper.startsWith('SELECT ') ||
    upper.startsWith('WITH ') ||
    upper.startsWith('PRAGMA ') ||
    upper.startsWith('EXPLAIN ');

  if (!isAllowedStart) {
    throw new Error('Inspector is read-only: only SELECT, WITH, PRAGMA, and EXPLAIN queries are permitted.');
  }

  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX)\b/i.test(withoutTrailingSemi)) {
    throw new Error('Write or schema-modifying SQL keywords are blocked in the read-only inspector.');
  }

  if (upper.startsWith('PRAGMA ') && withoutTrailingSemi.includes('=')) {
    throw new Error('Mutating PRAGMA assignments are not permitted in the read-only inspector.');
  }

  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const start = performance.now();
    const results = database.exec(withoutTrailingSemi);
    const durationMs = Math.max(0.1, Number((performance.now() - start).toFixed(1)));

    if (!results || results.length === 0) {
      return {
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs,
      };
    }

    const first = results[0];
    const truncated = first.values.length > MAX_SQL_QUERY_ROWS;
    const slicedRows = first.values.slice(0, MAX_SQL_QUERY_ROWS).map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return null;
        if (cell instanceof Uint8Array) return `<BLOB ${cell.byteLength} B>`;
        return cell;
      })
    );

    return {
      columns: first.columns,
      rows: slicedRows,
      rowCount: first.values.length,
      truncated,
      durationMs,
    };
  });
}

/**
 * Reads the persisted serialized Zustand workspace snapshot from SQLite `workspace_meta`
 * if available (used as a zero-dependency recovery fallback when IndexedDB keyval is empty).
 */
export async function readWorkspaceSnapshotJsonFromSqlite(): Promise<string | null> {
  return withSqliteLock(async () => {
    try {
      const stored = await dexieDb.keyval.get(SQLITE_IDB_KEY);
      if (!stored?.value) return null;
      const database = await ensureDatabase();
      const res = database.exec(
        `SELECT value FROM workspace_meta WHERE key = 'zustand_workspace_snapshot' LIMIT 1;`
      );
      const val = res?.[0]?.values?.[0]?.[0];
      return typeof val === 'string' && val.trim().length > 0 ? val : null;
    } catch {
      return null;
    }
  });
}

/**
 * Resets the local SQLite WASM mirror to a fresh empty schema without altering active canvas work.
 */
export async function resetSqliteMirror(): Promise<SqliteBackupStats> {
  return withSqliteLock(async () => {
    const SQL = await loadSqlJsEngine();
    if (dbInstance) {
      try {
        dbInstance.close();
      } catch {
        // ignore
      }
    }
    const fresh = new SQL.Database();
    applyRelationalSchema(fresh);
    logAuditEvent(fresh, 'database_reset', 'Reset local SQLite WASM relational mirror');
    dbInstance = fresh;
    await persistDatabaseToIdb(fresh);

    return {
      initialized: true,
      schemaVersion: SQLITE_SCHEMA_VERSION,
      sizeBytes: lastByteSize,
      lastSyncedAt: lastPersistedAt,
      integrityOk: true,
      tables: collectTableCounts(fresh),
      recentSimulations: [],
    };
  });
}

// ---------------------------------------------------------------------------
// Freight Quotes & Active Shipments Relational Tables (SQLite WASM)
// ---------------------------------------------------------------------------

// Freight quote & shipment types extracted to ./sqlite/types.ts

function notifySqliteChange(entity: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sqlite-data-updated', { detail: { entity } }));
  }
}

export async function saveFreightQuoteToSqlite(
  input: SaveFreightQuoteInput
): Promise<{ id: string; sizeBytes: number }> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const id = input.id || createSecureId('fq', 6);
    const now = Date.now();
    database.run('BEGIN TRANSACTION;');
    try {
      database.run(
        `
        INSERT OR REPLACE INTO freight_quotes (
          id, quote_ref, customer_name, trade_lane, incoterm, equipment_type,
          unit_count, selected_carrier, service_loop, buy_total_usd, sell_total_usd,
          margin_usd, margin_pct, transit_days, validity_date, status, quote_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        [
          id,
          input.quoteRef,
          input.customerName || 'Valued Shipper',
          input.tradeLane,
          input.incoterm,
          input.equipmentType,
          Math.max(1, Math.round(input.unitCount)),
          input.selectedCarrier,
          input.serviceLoop || '',
          Number(input.buyTotalUsd.toFixed(2)),
          Number(input.sellTotalUsd.toFixed(2)),
          Number(input.marginUsd.toFixed(2)),
          Number(input.marginPct.toFixed(1)),
          Math.max(1, Math.round(input.transitDays)),
          input.validityDate,
          input.status || 'Draft',
          input.quotePayload ? JSON.stringify(input.quotePayload) : null,
          now,
        ]
      );
      logAuditEvent(
        database,
        'freight_quote_saved',
        `Saved quote ${input.quoteRef} (${input.selectedCarrier} · ${input.tradeLane} · $${Math.round(input.sellTotalUsd).toLocaleString()})`,
        { id, quoteRef: input.quoteRef }
      );
      database.run('COMMIT;');
      const sizeBytes = await persistDatabaseToIdb(database);
      notifySqliteChange('freight_quotes');
      return { id, sizeBytes };
    } catch (err) {
      try {
        database.run('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  });
}

export async function listFreightQuotesFromSqlite(limit = 50): Promise<SqliteFreightQuoteRow[]> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const rows: SqliteFreightQuoteRow[] = [];
    const stmt = database.prepare(`
      SELECT
        id, quote_ref, customer_name, trade_lane, incoterm, equipment_type,
        unit_count, selected_carrier, service_loop, buy_total_usd, sell_total_usd,
        margin_usd, margin_pct, transit_days, validity_date, status, created_at
      FROM freight_quotes
      ORDER BY created_at DESC
      LIMIT ?;
    `);
    try {
      stmt.bind([Math.max(1, Math.min(200, limit))]);
      while (stmt.step()) {
        const r = stmt.getAsObject();
        rows.push({
          id: String(r.id ?? ''),
          quote_ref: String(r.quote_ref ?? ''),
          customer_name: String(r.customer_name ?? ''),
          trade_lane: String(r.trade_lane ?? ''),
          incoterm: String(r.incoterm ?? 'CIF'),
          equipment_type: normalizeEquipmentType(String(r.equipment_type ?? '40HC'), 1, ''),
          unit_count: Number(r.unit_count ?? 1),
          selected_carrier: String(r.selected_carrier ?? 'Maersk'),
          service_loop: String(r.service_loop ?? ''),
          buy_total_usd: Number(r.buy_total_usd ?? 0),
          sell_total_usd: Number(r.sell_total_usd ?? 0),
          margin_usd: Number(r.margin_usd ?? 0),
          margin_pct: Number(r.margin_pct ?? 0),
          transit_days: Number(r.transit_days ?? 30),
          validity_date: String(r.validity_date ?? ''),
          status: (String(r.status ?? 'Draft') as SqliteFreightQuoteRow['status']),
          created_at: Number(r.created_at ?? 0),
        });
      }
    } finally {
      stmt.free();
    }
    return rows;
  });
}

export async function deleteFreightQuoteFromSqlite(id: string): Promise<void> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    database.run('DELETE FROM freight_quotes WHERE id = ?;', [id]);
    await persistDatabaseToIdb(database);
    notifySqliteChange('freight_quotes');
  });
}

export async function upsertShipmentToSqlite(
  input: UpsertShipmentInput
): Promise<{ id: string; sizeBytes: number }> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const id = input.id || createSecureId('shp', 6);
    const now = Date.now();
    database.run('BEGIN TRANSACTION;');
    try {
      database.run(
        `
        INSERT OR REPLACE INTO active_shipments (
          id, booking_ref, customer_name, carrier, trade_lane, equipment_type,
          container_count, incoterm, current_stage, etd, eta, vgm_cutoff, si_cutoff,
          free_time_days, days_at_port, demurrage_risk_usd, status, quote_ref, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        [
          id,
          input.bookingRef,
          input.customerName || 'Valued Shipper',
          input.carrier,
          input.tradeLane,
          input.equipmentType,
          Math.max(1, Math.round(input.containerCount)),
          input.incoterm || 'CIF',
          input.currentStage,
          input.etd,
          input.eta,
          input.vgmCutoff || '',
          input.siCutoff || '',
          Math.max(0, Math.round(input.freeTimeDays)),
          Math.max(0, Math.round(input.daysAtPort)),
          Number(input.demurrageRiskUsd.toFixed(2)),
          input.status,
          input.quoteRef || '',
          input.notes || '',
          now,
        ]
      );
      logAuditEvent(
        database,
        'shipment_upserted',
        `Updated shipment ${input.bookingRef} (${input.carrier} · ${input.currentStage} · ${input.status})`,
        { id, bookingRef: input.bookingRef }
      );
      database.run('COMMIT;');
      const sizeBytes = await persistDatabaseToIdb(database);
      notifySqliteChange('active_shipments');
      return { id, sizeBytes };
    } catch (err) {
      try {
        database.run('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  });
}

export async function listShipmentsFromSqlite(limit = 100): Promise<SqliteShipmentRow[]> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const rows: SqliteShipmentRow[] = [];
    const stmt = database.prepare(`
      SELECT
        id, booking_ref, customer_name, carrier, trade_lane, equipment_type,
        container_count, incoterm, current_stage, etd, eta, vgm_cutoff, si_cutoff,
        free_time_days, days_at_port, demurrage_risk_usd, status, quote_ref, notes, updated_at
      FROM active_shipments
      ORDER BY updated_at DESC
      LIMIT ?;
    `);
    try {
      stmt.bind([Math.max(1, Math.min(200, limit))]);
      while (stmt.step()) {
        const r = stmt.getAsObject();
        rows.push({
          id: String(r.id ?? ''),
          booking_ref: String(r.booking_ref ?? ''),
          customer_name: String(r.customer_name ?? ''),
          carrier: String(r.carrier ?? 'Maersk'),
          trade_lane: String(r.trade_lane ?? 'CNSHA → NLRTM'),
          equipment_type: normalizeEquipmentType(String(r.equipment_type ?? '40HC'), 1, ''),
          container_count: Number(r.container_count ?? 1),
          incoterm: String(r.incoterm ?? 'CIF'),
          current_stage: (String(r.current_stage ?? 'Booked') as ShipmentStage),
          etd: String(r.etd ?? ''),
          eta: String(r.eta ?? ''),
          vgm_cutoff: String(r.vgm_cutoff ?? ''),
          si_cutoff: String(r.si_cutoff ?? ''),
          free_time_days: Number(r.free_time_days ?? 5),
          days_at_port: Number(r.days_at_port ?? 0),
          demurrage_risk_usd: Number(r.demurrage_risk_usd ?? 0),
          status: (String(r.status ?? 'On Track') as ShipmentStatus),
          quote_ref: String(r.quote_ref ?? ''),
          notes: String(r.notes ?? ''),
          updated_at: Number(r.updated_at ?? 0),
        });
      }
    } finally {
      stmt.free();
    }
    return rows;
  });
}

export async function deleteShipmentFromSqlite(id: string): Promise<void> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    database.run('DELETE FROM active_shipments WHERE id = ?;', [id]);
    await persistDatabaseToIdb(database);
    notifySqliteChange('active_shipments');
  });
}

export async function seedDemoShipmentsToSqlite(): Promise<number> {
  const isoDay = (offsetDays: number) => {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };

  const samples: UpsertShipmentInput[] = [
    {
      id: 'shp-demo-1',
      bookingRef: 'BKG-MAEU-88412',
      customerName: 'Iberia Solar Systems S.L.',
      carrier: 'Maersk',
      tradeLane: 'CNSHA → ESBCN',
      equipmentType: '40HC',
      containerCount: 4,
      incoterm: 'CIF',
      currentStage: 'Port Arrival',
      etd: isoDay(-29),
      eta: isoDay(-2),
      vgmCutoff: isoDay(-32),
      siCutoff: isoDay(-31),
      freeTimeDays: 5,
      daysAtPort: 6,
      demurrageRiskUsd: 920,
      status: 'Action Required',
      quoteRef: 'QT-2026-104',
      notes: 'Customs inspection hold at Barcelona APM Terminal — 1 day over free time.',
    },
    {
      id: 'shp-demo-2',
      bookingRef: 'BKG-CMDU-51903',
      customerName: 'Nordic Precision Medical AB',
      carrier: 'CMA CGM',
      tradeLane: 'CNSHA → NLRTM',
      equipmentType: '20DC',
      containerCount: 2,
      incoterm: 'DAP',
      currentStage: 'Gate-In & VGM',
      etd: isoDay(3),
      eta: isoDay(37),
      vgmCutoff: isoDay(1),
      siCutoff: isoDay(2),
      freeTimeDays: 5,
      daysAtPort: 0,
      demurrageRiskUsd: 0,
      status: 'At Risk',
      quoteRef: 'QT-2026-112',
      notes: 'VGM cutoff due within 24 hours; shipper scale ticket pending upload.',
    },
    {
      id: 'shp-demo-3',
      bookingRef: 'BKG-HLXU-30741',
      customerName: 'Atlantic Retail Group LLC',
      carrier: 'Hapag-Lloyd',
      tradeLane: 'CNSZX → USNYC',
      equipmentType: '40HC',
      containerCount: 3,
      incoterm: 'FOB',
      currentStage: 'On Water',
      etd: isoDay(-14),
      eta: isoDay(18),
      vgmCutoff: isoDay(-17),
      siCutoff: isoDay(-16),
      freeTimeDays: 4,
      daysAtPort: 0,
      demurrageRiskUsd: 0,
      status: 'On Track',
      quoteRef: 'QT-2026-098',
      notes: 'ISF 10+2 filed and accepted; vessel cleared Panama transit slot.',
    },
    {
      id: 'shp-demo-4',
      bookingRef: 'BKG-MSCU-74229',
      customerName: 'Rheinland Auto Parts GmbH',
      carrier: 'MSC',
      tradeLane: 'SGSIN → DEHAM',
      equipmentType: 'LCL',
      containerCount: 1,
      incoterm: 'DDP',
      currentStage: 'Import Customs',
      etd: isoDay(-26),
      eta: isoDay(-1),
      vgmCutoff: isoDay(-29),
      siCutoff: isoDay(-28),
      freeTimeDays: 6,
      daysAtPort: 4,
      demurrageRiskUsd: 0,
      status: 'On Track',
      quoteRef: 'QT-2026-091',
      notes: 'CFS deconsolidation complete; EUR.1 certificate validated with Hamburg customs.',
    },
  ];

  for (const s of samples) {
    await upsertShipmentToSqlite(s);
  }
  return samples.length;
}

// Customer types extracted to ./sqlite/types.ts

export async function upsertCustomerInSqlite(
  input: UpsertCustomerInput
): Promise<{ id: string; sizeBytes: number }> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const id = input.id || createSecureId('cust', 6);
    const now = Date.now();
    database.run('BEGIN TRANSACTION;');
    try {
      database.run(
        `
        INSERT OR REPLACE INTO customers (
          id, customer_code, company_name, contract_tier, discount_pct,
          default_incoterm, preferred_currency, payment_terms, contact_email,
          trade_lane_focus, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        `,
        [
          id,
          input.customerCode.trim() || 'CUST-001',
          input.companyName.trim() || 'Unnamed Customer',
          input.contractTier,
          Math.max(0, Math.min(40, Number(input.discountPct) || 0)),
          input.defaultIncoterm || 'CIF',
          input.preferredCurrency || 'USD',
          input.paymentTerms || 'Net 30',
          input.contactEmail?.trim() || '',
          input.tradeLaneFocus?.trim() || 'CNSHA → NLRTM',
          input.notes?.trim() || '',
          now,
        ]
      );
      logAuditEvent(
        database,
        'customer_upserted',
        `Saved customer ${input.companyName} (${input.contractTier} · ${input.discountPct}% discount)`,
        { id, code: input.customerCode }
      );
      database.run('COMMIT;');
      const sizeBytes = await persistDatabaseToIdb(database);
      notifySqliteChange('customers');
      return { id, sizeBytes };
    } catch (err) {
      try {
        database.run('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  });
}

export async function listCustomersFromSqlite(limit = 100): Promise<SqliteCustomerRow[]> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    const rows: SqliteCustomerRow[] = [];
    const stmt = database.prepare(`
      SELECT
        id, customer_code, company_name, contract_tier, discount_pct,
        default_incoterm, preferred_currency, payment_terms, contact_email,
        trade_lane_focus, notes, updated_at
      FROM customers
      ORDER BY updated_at DESC
      LIMIT ?;
    `);
    try {
      stmt.bind([Math.max(1, Math.min(200, limit))]);
      while (stmt.step()) {
        const r = stmt.getAsObject();
        const rawTier = String(r.contract_tier ?? 'Spot');
        const contract_tier: CustomerContractTier =
          rawTier === 'Enterprise' || rawTier === 'Preferred' ? rawTier : 'Spot';
        rows.push({
          id: String(r.id ?? ''),
          customer_code: String(r.customer_code ?? ''),
          company_name: String(r.company_name ?? ''),
          contract_tier,
          discount_pct: Number(r.discount_pct ?? 0),
          default_incoterm: String(r.default_incoterm ?? 'CIF'),
          preferred_currency: String(r.preferred_currency ?? 'USD'),
          payment_terms: String(r.payment_terms ?? 'Net 30'),
          contact_email: String(r.contact_email ?? ''),
          trade_lane_focus: String(r.trade_lane_focus ?? 'CNSHA → NLRTM'),
          notes: String(r.notes ?? ''),
          updated_at: Number(r.updated_at ?? 0),
        });
      }
    } finally {
      stmt.free();
    }
    return rows;
  });
}

export async function deleteCustomerFromSqlite(id: string): Promise<void> {
  return withSqliteLock(async () => {
    const database = await ensureDatabase();
    database.run('DELETE FROM customers WHERE id = ?;', [id]);
    await persistDatabaseToIdb(database);
    notifySqliteChange('customers');
  });
}

export async function seedDemoCustomersToSqlite(): Promise<number> {
  const existing = await listCustomersFromSqlite(5);
  if (existing.length > 0) return existing.length;

  const samples: UpsertCustomerInput[] = [
    {
      id: 'cust-demo-1',
      customerCode: 'IBE-01',
      companyName: 'Iberia Solar Systems S.L.',
      contractTier: 'Enterprise',
      discountPct: 8,
      defaultIncoterm: 'CIF',
      preferredCurrency: 'EUR',
      paymentTerms: 'Net 45',
      contactEmail: 'logistics@iberiasolar.example',
      tradeLaneFocus: 'CNSHA → ESBCN',
      notes: 'Annual 240 FEU commitment on Asia–Med loops; prefers 10d detention free time.',
    },
    {
      id: 'cust-demo-2',
      customerCode: 'NPM-02',
      companyName: 'Nordic Precision Medical AB',
      contractTier: 'Preferred',
      discountPct: 5,
      defaultIncoterm: 'DAP',
      preferredCurrency: 'EUR',
      paymentTerms: 'Net 30',
      contactEmail: 'supply@nordicprecision.example',
      tradeLaneFocus: 'CNSHA → NLRTM',
      notes: 'High-value clinical devices requiring marine all-risk Clause (A) coverage.',
    },
    {
      id: 'cust-demo-3',
      customerCode: 'ARG-03',
      companyName: 'Atlantic Retail Group LLC',
      contractTier: 'Preferred',
      discountPct: 4,
      defaultIncoterm: 'FOB',
      preferredCurrency: 'USD',
      paymentTerms: 'Net 30',
      contactEmail: 'imports@atlanticretail.example',
      tradeLaneFocus: 'CNSZX → USNYC',
      notes: 'Peak-season Q3/Q4 retail shipper; uses USWC intermodal backup if Panama congested.',
    },
    {
      id: 'cust-demo-4',
      customerCode: 'RAP-04',
      companyName: 'Rheinland Auto Parts GmbH',
      contractTier: 'Spot',
      discountPct: 0,
      defaultIncoterm: 'DDP',
      preferredCurrency: 'EUR',
      paymentTerms: 'Prepaid',
      contactEmail: 'dispatch@rheinlandauto.example',
      tradeLaneFocus: 'SGSIN → DEHAM',
      notes: 'Urgent LCL & spot FCL replenishment with EUR.1 origin documentation.',
    },
  ];

  for (const c of samples) {
    await upsertCustomerInSqlite(c);
  }
  return samples.length;
}



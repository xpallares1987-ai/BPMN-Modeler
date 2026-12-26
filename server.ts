import express from "express";
import rateLimit from "express-rate-limit";
import http from "http";
import path from "path";
import { createServer as createViteServer } from "vite";
import { generateDmnRule } from './server/geminiRuleGenerator';
import { runLogisticsAdvisorChat } from './server/geminiChat';
import { VITE_NO_HMR_CLIENT_SHIM } from './server/viteDevClientShim';
import {
  chatRequestSchema,
  createIpRateLimiter,
  createStrictJsonPayloadLimit,
  dmnRuleRequestSchema,
  validateBodySchema,
} from './server/aiRouteProtection';
import { applySecurityHeaders } from './server/securityHeaders';
import {
  MAX_MEMORY_SYNC_RECORDS,
  SCM_ROUTE_PAYLOAD_MAX_BYTES,
  SYNC_PAYLOAD_MAX_BYTES,
  sanitizeVectorClock,
  scmComplianceAuditSchema,
  syncRequestSchema,
} from './server/syncRouteProtection';
import {
  auditSpanishForwardingRefUniqueness,
  dangerousGoodsZodSchema,
  validateBillOfLadingRelease,
} from './src/lib/validation';

interface VectorClock {
  [clientId: string]: number;
}

interface SyncRecord {
  id: string;
  data: string;
  vectorClock: VectorClock;
  updatedAt: string; // RFC 3339 timestamp
  author: string;
}

const app = express();
const PORT = 3000;

// Trust first proxy hop (Cloud Run / reverse proxy) so per-IP rate limiting sees the real client IP
app.set('trust proxy', 1);

// Apply standard iframe-safe HTTP security headers and disable X-Powered-By
applySecurityHeaders(app);

// Strict rate limiters and tight payload byte limits applied BEFORE the global body parser
// so oversized payloads are rejected immediately with HTTP 413 rather than buffered unnecessarily.
const aiChatRateLimiter = createIpRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  routeLabel: 'SCM Advisor Chat (/api/chat)',
});
const aiChatBodyLimit = createStrictJsonPayloadLimit(160 * 1024, '/api/chat');

const aiRuleRateLimiter = createIpRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 15,
  routeLabel: 'DMN Rule Generator (/api/dmn/generate-rule)',
});
const aiRuleBodyLimit = createStrictJsonPayloadLimit(64 * 1024, '/api/dmn/generate-rule');

const syncRateLimiter = createIpRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  routeLabel: 'Workspace Sync (/api/sync)',
});
const syncBodyLimit = createStrictJsonPayloadLimit(SYNC_PAYLOAD_MAX_BYTES, '/api/sync');

const scmRateLimiter = createIpRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 60,
  routeLabel: 'SCM Compliance API (/api/scm)',
});
const scmBodyLimit = createStrictJsonPayloadLimit(SCM_ROUTE_PAYLOAD_MAX_BYTES, '/api/scm');

app.use('/api/chat', aiChatRateLimiter, aiChatBodyLimit);
app.use('/api/dmn/generate-rule', aiRuleRateLimiter, aiRuleBodyLimit);
app.use('/api/sync', syncRateLimiter, syncBodyLimit);
app.use('/api/scm', scmRateLimiter, scmBodyLimit);

app.use(express.json({ limit: '1mb' }));

// Zero-cost bounded in-memory sync store (persistent relational storage lives in browser SQLite WASM + IndexedDB)
const memoryStore = new Map<string, SyncRecord>();

async function getRecord(id: string): Promise<SyncRecord | undefined> {
  return memoryStore.get(id);
}

async function setRecord(record: SyncRecord): Promise<void> {
  if (!memoryStore.has(record.id) && memoryStore.size >= MAX_MEMORY_SYNC_RECORDS) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey) memoryStore.delete(oldestKey);
  }
  memoryStore.set(record.id, record);
}

async function getRecordsCount(): Promise<number> {
  return memoryStore.size;
}

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString(), persistence: 'memory' });
});

// SCM Domain Rule Audit Endpoint: Forwarding References & Bill of Lading Holds
app.post("/api/scm/audit-compliance", validateBodySchema(scmComplianceAuditSchema), (req, res) => {
  try {
    const { gsid, forwardingReferences, hasUnpaidInvoices, requestedAction } = req.body;
    const auditResults: any[] = [];

    // Audit 1: Spanish Forwarding Reference Uniqueness
    if (gsid && Array.isArray(forwardingReferences)) {
      const refAudit = auditSpanishForwardingRefUniqueness(gsid, forwardingReferences);
      auditResults.push(refAudit);
    }

    // Audit 2: Bill of Lading Financial Embargo / Payment Check
    if (requestedAction) {
      const blAudit = validateBillOfLadingRelease(Boolean(hasUnpaidInvoices), requestedAction);
      auditResults.push(blAudit);
    }

    const hasCriticalError = auditResults.some(r => r.severity === 'CRITICAL_OPERATIONAL_ERROR');

    res.json({
      success: !hasCriticalError,
      timestamp: new Date().toISOString(),
      auditResults
    });
  } catch (err: any) {
    console.error("Error in /api/scm/audit-compliance:", err);
    res.status(500).json({ error: "Failed to audit SCM compliance." });
  }
});

// Dangerous Goods (Hazmat) Validation Endpoint
app.post("/api/scm/hazmat-validate", (req, res) => {
  try {
    const parseResult = dangerousGoodsZodSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        valid: false,
        errors: parseResult.error.issues.map(e => ({ path: e.path.join('.'), message: e.message }))
      });
    }
    res.json({ valid: true, data: parseResult.data });
  } catch (err: any) {
    console.error("Error in /api/scm/hazmat-validate:", err);
    res.status(500).json({ error: "Failed to validate dangerous goods payload." });
  }
});

// AI-Powered DMN Rule Generator Endpoint
app.post("/api/dmn/generate-rule", validateBodySchema(dmnRuleRequestSchema), async (req, res) => {
  try {
    const { policyPrompt, decisionName, hitPolicy, inputs, outputs, existingRules } = req.body;
    const result = await generateDmnRule({
      policyPrompt,
      decisionName,
      hitPolicy,
      inputs,
      outputs,
      existingRules
    });

    res.json(result);
  } catch (err: any) {
    console.error("Error in /api/dmn/generate-rule:", err);
    res.status(500).json({
      error: "Failed to generate DMN rule from freight policy.",
    });
  }
});

// Multi-Turn Gemini Logistics Advisor Chat with optional Google Search Grounding
app.post("/api/chat", validateBodySchema(chatRequestSchema), async (req, res) => {
  try {
    const { messages, mode, useSearchGrounding, workspaceContext, attachedModel } = req.body;
    const result = await runLogisticsAdvisorChat({
      messages,
      mode,
      useSearchGrounding,
      workspaceContext,
      attachedModel,
    });

    res.json(result);
  } catch (err: any) {
    console.error("Error in /api/chat:", err);
    const statusCode =
      typeof err?.statusCode === 'number'
        ? err.statusCode
        : typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
    res.status(statusCode).json({
      error:
        statusCode >= 500
          ? "Failed to generate advisor response."
          : err?.message || "Invalid advisor chat request.",
    });
  }
});

app.get("/api/sync/status", async (_req, res) => {
  const recordsCount = await getRecordsCount();
  res.json({
    serverTime: new Date().toISOString(),
    persistence: 'memory',
    recordsCount,
  });
});

app.post("/api/sync", validateBodySchema(syncRequestSchema), async (req, res) => {
  try {
    const { clientId, items } = req.body;

    const conflicts: any[] = [];
    const syncedItems: any[] = [];
    const serverTime = new Date().toISOString();

    for (const item of items) {
      const { id, data, author = 'Client' } = item;
      const vectorClock = sanitizeVectorClock(item.vectorClock);
      const existing = await getRecord(id);

      if (!existing) {
        // New item on server
        const newRecord: SyncRecord = {
          id,
          data,
          vectorClock: { ...vectorClock, [clientId || 'server']: 1 },
          updatedAt: serverTime,
          author
        };
        await setRecord(newRecord);
        syncedItems.push({ id, status: 'created', record: newRecord });
      } else {
        // Conflict detection using vector clocks and RFC 3339 timestamps
        const existingTime = new Date(existing.updatedAt).getTime();
        const incomingTime = new Date(item.updatedAt || serverTime).getTime();

        let isConcurrent = false;
        const existingVC = sanitizeVectorClock(existing.vectorClock);
        const incomingVC = vectorClock;

        const allClients = new Set([...Object.keys(existingVC), ...Object.keys(incomingVC)]);
        let incomingGreaterThanExisting = false;
        let existingGreaterThanIncoming = false;

        allClients.forEach(client => {
          const eVal = existingVC[client] || 0;
          const iVal = incomingVC[client] || 0;
          if (iVal > eVal) incomingGreaterThanExisting = true;
          if (eVal > iVal) existingGreaterThanIncoming = true;
        });

        if (incomingGreaterThanExisting && existingGreaterThanIncoming) {
          isConcurrent = true;
        }

        if (isConcurrent) {
          conflicts.push({
            id,
            serverRecord: existing,
            clientRecord: item,
            resolutionStrategy: 'latest-timestamp-wins'
          });

          if (incomingTime >= existingTime) {
            const resolvedRecord: SyncRecord = {
              id,
              data,
              vectorClock: { ...incomingVC, [clientId || 'server']: (incomingVC[clientId || 'server'] || 0) + 1 },
              updatedAt: serverTime,
              author
            };
            await setRecord(resolvedRecord);
            syncedItems.push({ id, status: 'resolved-conflict-client-won', record: resolvedRecord });
          } else {
            syncedItems.push({ id, status: 'resolved-conflict-server-won', record: existing });
          }
        } else if (incomingGreaterThanExisting || incomingTime > existingTime) {
          const updatedRecord: SyncRecord = {
            id,
            data,
            vectorClock: { ...incomingVC, [clientId || 'server']: (incomingVC[clientId || 'server'] || 0) + 1 },
            updatedAt: serverTime,
            author
          };
          await setRecord(updatedRecord);
          syncedItems.push({ id, status: 'updated', record: updatedRecord });
        } else {
          syncedItems.push({ id, status: 'skipped-server-newer', record: existing });
        }
      }
    }

    res.json({
      success: true,
      serverTime,
      persistence: 'memory',
      syncedCount: syncedItems.length,
      conflictsCount: conflicts.length,
      conflicts,
      syncedItems
    });
  } catch (err: any) {
    console.error("Sync error:", err);
    res.status(500).json({ error: 'Internal server error during sync.' });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const isHmrDisabled = process.env.DISABLE_HMR === "true";

    if (isHmrDisabled) {
      // Serve a no-WebSocket /@vite/client shim so dev CSS/module helpers still work
      // without attempting failing HMR WebSocket connections.
      app.get("/@vite/client", (_req, res) => {
        res.type("application/javascript; charset=utf-8").send(VITE_NO_HMR_CLIENT_SHIM);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
        ...(isHmrDisabled ? { ws: false as const } : {}),
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const staticRateLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    });
    app.use(staticRateLimiter, express.static(distPath));
    app.get('*all', staticRateLimiter, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Offline-first Sync Server running on http://localhost:${PORT}`);
  });
}

startServer();

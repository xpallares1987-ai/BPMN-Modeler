/**
 * @fileoverview Safe Built-In & Declarative BPMN Linter Engine.
 *
 * Replaces arbitrary JavaScript evaluation (`new Function`) with:
 * 1. Verified native TypeScript implementations for all built-in and registry linter plugins.
 * 2. A strict Zod-validated declarative JSON rule schema for custom user-authored linters.
 */

import { z } from 'zod';
import type { ExtensionPlugin } from '../store/workspaceStore';

export interface LinterReporter {
  warn: (elementId: string, message: string) => void;
  error: (elementId: string, message: string) => void;
}

export interface BpmnElementLike {
  id: string;
  type: string;
  businessObject?: { name?: string };
  incoming?: unknown[];
  outgoing?: unknown[];
}

export interface ElementRegistryLike {
  getAll: () => BpmnElementLike[];
  filter: (predicate: (el: BpmnElementLike) => boolean) => BpmnElementLike[];
}

const declarativeRuleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('require-name'),
    elementTypes: z.array(z.string().min(1).max(60)).min(1).max(20).optional(),
    severity: z.enum(['warn', 'error']).default('error'),
    message: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('forbid-coexistence'),
    groupAKeywords: z.array(z.string().min(1).max(80)).min(1).max(20),
    groupBKeywords: z.array(z.string().min(1).max(80)).min(1).max(20),
    severity: z.enum(['warn', 'error']).default('error'),
    messageA: z.string().min(1).max(300),
    messageB: z.string().min(1).max(300).optional(),
  }),
  z.object({
    kind: z.literal('require-milestone'),
    keywords: z.array(z.string().min(1).max(80)).min(1).max(20),
    minTaskCount: z.number().int().min(0).max(500).default(1),
    severity: z.enum(['warn', 'error']).default('warn'),
    message: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('name-must-also-include'),
    whenIncludes: z.array(z.string().min(1).max(80)).min(1).max(20),
    mustAlsoInclude: z.array(z.string().min(1).max(80)).min(1).max(20),
    severity: z.enum(['warn', 'error']).default('warn'),
    message: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('max-matching-elements'),
    keywords: z.array(z.string().min(1).max(80)).min(1).max(20),
    maxAllowed: z.number().int().min(0).max(500),
    severity: z.enum(['warn', 'error']).default('warn'),
    message: z.string().min(1).max(300),
  }),
  z.object({
    kind: z.literal('gateway-symmetry'),
    severity: z.enum(['warn', 'error']).default('warn'),
    message: z.string().min(1).max(300),
  }),
]);

export const declarativeLinterConfigSchema = z.object({
  engine: z.literal('declarative-bpmn-lint').optional(),
  rules: z.array(declarativeRuleSchema).min(1, 'At least one declarative rule is required.').max(30),
});

export type DeclarativeLinterConfig = z.infer<typeof declarativeLinterConfigSchema>;

const propertiesPluginSchema = z.object({
  customFields: z
    .array(
      z.object({
        key: z.string().min(1).max(80),
        label: z.string().min(1).max(120),
        type: z.enum(['string', 'number', 'boolean', 'select']).optional(),
        placeholder: z.string().max(160).optional(),
        default: z.union([z.string(), z.number(), z.boolean()]).optional(),
      })
    )
    .max(50),
});

const palettePluginSchema = z.object({
  presetTools: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        name: z.string().min(1).max(120),
        type: z.string().min(1).max(80),
        color: z.string().max(32).optional(),
      })
    )
    .max(40),
});

function getTaskElements(registry: ElementRegistryLike): BpmnElementLike[] {
  return registry.filter(
    (e) => e.type === 'bpmn:UserTask' || e.type === 'bpmn:ServiceTask' || e.type === 'bpmn:Task'
  );
}

function getElementName(el: BpmnElementLike): string {
  return (el.businessObject?.name || '').trim();
}

const BUILTIN_LINTER_HANDLERS: Record<
  string,
  (registry: ElementRegistryLike, reporter: LinterReporter) => void
> = {
  'plugin-hazmat-compliance': (registry, reporter) => {
    const tasks = getTaskElements(registry);
    const hazmatTasks: BpmnElementLike[] = [];
    const paxTasks: BpmnElementLike[] = [];

    for (const task of tasks) {
      const name = getElementName(task).toLowerCase();
      if (name.includes('hazmat') || name.includes('imdg') || name.includes('dangerous goods')) {
        hazmatTasks.push(task);
      }
      if (
        name.includes('passenger flight') ||
        name.includes('pax flight') ||
        name.includes('commercial air')
      ) {
        paxTasks.push(task);
      }
    }

    if (hazmatTasks.length > 0 && paxTasks.length > 0) {
      for (const pt of paxTasks) {
        reporter.error(
          pt.id,
          'CRITICAL VIOLATION: Hazardous materials (HAZMAT/IMDG) cannot be routed via passenger flights.'
        );
      }
      for (const ht of hazmatTasks) {
        reporter.error(
          ht.id,
          'CRITICAL VIOLATION: Dangerous goods mapped to incompatible passenger air routing.'
        );
      }
    }
  },

  'plugin-freight-sla': (registry, reporter) => {
    const tasks = registry.filter((e) => e.type === 'bpmn:UserTask' || e.type === 'bpmn:Task');
    for (const task of tasks) {
      const name = getElementName(task);
      if (!name) {
        reporter.error(task.id, 'Task requires a descriptive label for operational auditability.');
      } else if (
        name.toLowerCase().includes('customs') &&
        !name.toLowerCase().includes('declaration')
      ) {
        reporter.warn(
          task.id,
          'Customs task should explicitly designate "Customs Declaration" milestone.'
        );
      }
    }
  },

  'plugin-green-logistics': (registry, reporter) => {
    const airTasks = registry.filter((e) => {
      const name = getElementName(e).toLowerCase();
      return name.includes('air') || name.includes('flight');
    });
    if (airTasks.length > 2) {
      reporter.warn(
        airTasks[0].id,
        'Multiple air freight legs detected. Consider multimodal Ocean/Rail routing to reduce carbon footprint.'
      );
    }
  },

  'plugin-gateway-symmetry': (registry, reporter) => {
    const gateways = registry.filter((e) => e.type.includes('Gateway'));
    for (const gw of gateways) {
      const incoming = gw.incoming || [];
      const outgoing = gw.outgoing || [];
      if (incoming.length > 1 && outgoing.length > 1) {
        reporter.warn(
          gw.id,
          'Gateway acts as both split and join simultaneously. Splitting into separate gateways is recommended.'
        );
      }
    }
  },

  'wco-safe-framework': (registry, reporter) => {
    const tasks = getTaskElements(registry);
    const hasSecurityAudit = tasks.some((t) =>
      getElementName(t).toLowerCase().includes('security')
    );
    if (!hasSecurityAudit && tasks.length > 3) {
      reporter.warn(
        tasks[0].id,
        'WCO SAFE Recommendation: Include an AEO physical supply chain security check.'
      );
    }
  },

  'deadlock-cycle-detector': (registry, reporter) => {
    const gateways = registry.filter((e) => e.type.includes('Gateway'));
    for (const gw of gateways) {
      const incoming = gw.incoming || [];
      const outgoing = gw.outgoing || [];
      if (gw.type === 'bpmn:ParallelGateway' && incoming.length > 1 && outgoing.length === 0) {
        reporter.error(
          gw.id,
          'Parallel join gateway has no outgoing continuation and may stall token synchronization.'
        );
      }
    }
  },
};

function executeDeclarativeConfig(
  config: DeclarativeLinterConfig,
  registry: ElementRegistryLike,
  reporter: LinterReporter
): void {
  const report = (severity: 'warn' | 'error', elementId: string, message: string) => {
    if (severity === 'error') reporter.error(elementId, message);
    else reporter.warn(elementId, message);
  };

  for (const rule of config.rules) {
    if (rule.kind === 'require-name') {
      const allowedTypes = rule.elementTypes ?? ['bpmn:UserTask', 'bpmn:Task', 'bpmn:ServiceTask'];
      const matches = registry.filter((e) => allowedTypes.includes(e.type));
      for (const el of matches) {
        if (!getElementName(el)) {
          report(rule.severity, el.id, rule.message);
        }
      }
    } else if (rule.kind === 'forbid-coexistence') {
      const tasks = getTaskElements(registry);
      const groupA = tasks.filter((t) => {
        const lower = getElementName(t).toLowerCase();
        return rule.groupAKeywords.some((kw) => lower.includes(kw.toLowerCase()));
      });
      const groupB = tasks.filter((t) => {
        const lower = getElementName(t).toLowerCase();
        return rule.groupBKeywords.some((kw) => lower.includes(kw.toLowerCase()));
      });
      if (groupA.length > 0 && groupB.length > 0) {
        for (const el of groupB) {
          report(rule.severity, el.id, rule.messageB || rule.messageA);
        }
        for (const el of groupA) {
          report(rule.severity, el.id, rule.messageA);
        }
      }
    } else if (rule.kind === 'require-milestone') {
      const tasks = getTaskElements(registry);
      if (tasks.length >= rule.minTaskCount) {
        const found = tasks.some((t) => {
          const lower = getElementName(t).toLowerCase();
          return rule.keywords.some((kw) => lower.includes(kw.toLowerCase()));
        });
        if (!found && tasks[0]) {
          report(rule.severity, tasks[0].id, rule.message);
        }
      }
    } else if (rule.kind === 'name-must-also-include') {
      const tasks = getTaskElements(registry);
      for (const task of tasks) {
        const lower = getElementName(task).toLowerCase();
        const matchesTrigger = rule.whenIncludes.some((kw) => lower.includes(kw.toLowerCase()));
        const hasRequired = rule.mustAlsoInclude.some((kw) => lower.includes(kw.toLowerCase()));
        if (matchesTrigger && !hasRequired) {
          report(rule.severity, task.id, rule.message);
        }
      }
    } else if (rule.kind === 'max-matching-elements') {
      const matches = registry.filter((e) => {
        const lower = getElementName(e).toLowerCase();
        return rule.keywords.some((kw) => lower.includes(kw.toLowerCase()));
      });
      if (matches.length > rule.maxAllowed && matches[0]) {
        report(rule.severity, matches[0].id, rule.message);
      }
    } else if (rule.kind === 'gateway-symmetry') {
      const gateways = registry.filter((e) => e.type.includes('Gateway'));
      for (const gw of gateways) {
        if ((gw.incoming || []).length > 1 && (gw.outgoing || []).length > 1) {
          report(rule.severity, gw.id, rule.message);
        }
      }
    }
  }
}

/**
 * Safely executes a BPMN linter plugin without `eval` or `new Function`.
 * Supports declarative JSON rule definitions as well as verified built-in/registry rules.
 */
export function runSafeBpmnLintPlugin(
  plugin: ExtensionPlugin,
  registry: ElementRegistryLike,
  reporter: LinterReporter
): { executed: boolean; reason?: string } {
  const trimmedCode = (plugin.code || '').trim();

  // 1. Prefer safe declarative JSON rules whenever plugin.code is valid JSON
  if (trimmedCode.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmedCode);
      const validated = declarativeLinterConfigSchema.safeParse(parsed);
      if (validated.success) {
        executeDeclarativeConfig(validated.data, registry, reporter);
        return { executed: true };
      }
      return {
        executed: false,
        reason: validated.error.issues[0]?.message || 'Invalid declarative linter rule schema.',
      };
    } catch {
      return { executed: false, reason: 'Malformed JSON in linter rule definition.' };
    }
  }

  // 2. Fall back to verified native built-in / marketplace rule handlers (no arbitrary JS eval)
  if (BUILTIN_LINTER_HANDLERS[plugin.id]) {
    BUILTIN_LINTER_HANDLERS[plugin.id](registry, reporter);
    return { executed: true };
  }

  const lowerName = (plugin.name || '').toLowerCase();
  if (lowerName.includes('wco safe')) {
    BUILTIN_LINTER_HANDLERS['wco-safe-framework'](registry, reporter);
    return { executed: true };
  }
  if (lowerName.includes('deadlock') || lowerName.includes('cycle')) {
    BUILTIN_LINTER_HANDLERS['deadlock-cycle-detector'](registry, reporter);
    return { executed: true };
  }

  return {
    executed: false,
    reason: 'Custom linter plugins must use the safe declarative JSON rule format.',
  };
}

/**
 * Validates plugin configuration JSON without evaluating arbitrary JavaScript.
 */
export function validateSafePluginConfig(
  pluginType: ExtensionPlugin['type'],
  rawCode: string
): { ok: boolean; message: string } {
  const trimmed = (rawCode || '').trim();
  if (!trimmed) {
    return { ok: false, message: 'Plugin definition cannot be empty.' };
  }
  if (trimmed.length > 100_000) {
    return { ok: false, message: 'Plugin definition exceeds the 100 KB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err: any) {
    return {
      ok: false,
      message: `Invalid JSON format: ${err?.message || 'Unable to parse JSON'}. For security, extensions use declarative JSON definitions instead of raw JavaScript.`,
    };
  }

  if (pluginType === 'bpmn-lint') {
    const res = declarativeLinterConfigSchema.safeParse(parsed);
    if (!res.success) {
      const issue = res.error.issues[0];
      return {
        ok: false,
        message: `Linter schema error (${issue?.path?.join('.') || 'rules'}): ${issue?.message || 'Invalid rule definition.'}`,
      };
    }
    return {
      ok: true,
      message: `Declarative linter validated (${res.data.rules.length} safe rule${res.data.rules.length === 1 ? '' : 's'}).`,
    };
  }

  if (pluginType === 'properties-panel') {
    const res = propertiesPluginSchema.safeParse(parsed);
    if (!res.success) {
      return {
        ok: false,
        message: `Properties schema error: ${res.error.issues[0]?.message || 'Expected customFields array.'}`,
      };
    }
    return { ok: true, message: 'Properties JSON configuration is valid and ready for installation.' };
  }

  if (pluginType === 'custom-palette') {
    const res = palettePluginSchema.safeParse(parsed);
    if (!res.success) {
      return {
        ok: false,
        message: `Palette schema error: ${res.error.issues[0]?.message || 'Expected presetTools array.'}`,
      };
    }
    return { ok: true, message: 'Palette JSON configuration is valid and ready for installation.' };
  }

  return { ok: true, message: 'JSON extension configuration validated.' };
}

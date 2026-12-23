import { useState, useEffect, useMemo, useCallback } from 'react';
import { parseDmnDecisionTables, DmnDecisionTableDef } from '../../lib/dmn/dmnEvaluator';
import { 
  analyzeDecisionTable, 
  TableAnalysisResult, 
  RuleIssue, 
  RuleResolutionSuggestion,
  applyResolutionToXml,
  addRuleToDecisionTableXml 
} from '../../lib/dmn/dmnConflictAnalyzer';

interface UseDmnRuleAnalysisProps {
  xml: string;
  activeDecisionId?: string | null;
  onXmlChange?: (newXml: string) => Promise<void> | void;
}

export function useDmnRuleAnalysis({
  xml,
  activeDecisionId,
  onXmlChange
}: UseDmnRuleAnalysisProps) {
  const [tables, setTables] = useState<DmnDecisionTableDef[]>([]);
  const [analysisResults, setAnalysisResults] = useState<TableAnalysisResult[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Parse and analyze on XML change
  useEffect(() => {
    if (!xml || !xml.trim()) {
      setTables([]);
      setAnalysisResults([]);
      return;
    }

    setIsAnalyzing(true);
    try {
      const parsedTables = parseDmnDecisionTables(xml);
      setTables(parsedTables);

      const results = parsedTables.map(t => analyzeDecisionTable(t));
      setAnalysisResults(results);
    } catch (err) {
      console.error('Error analyzing DMN rules:', err);
    } finally {
      setIsAnalyzing(false);
    }
  }, [xml]);

  // Active table result
  const activeTableAnalysis = useMemo(() => {
    if (!analysisResults.length) return null;
    if (activeDecisionId) {
      const found = analysisResults.find(r => r.decisionId === activeDecisionId);
      if (found) return found;
    }
    return analysisResults[0] || null;
  }, [analysisResults, activeDecisionId]);

  // Summary counts across all tables
  const totalConflicts = useMemo(() => 
    analysisResults.reduce((sum, r) => sum + r.conflictsCount, 0),
    [analysisResults]
  );

  const totalOverlaps = useMemo(() => 
    analysisResults.reduce((sum, r) => sum + r.overlapsCount, 0),
    [analysisResults]
  );

  const totalShadows = useMemo(() => 
    analysisResults.reduce((sum, r) => sum + r.shadowsCount, 0),
    [analysisResults]
  );

  const totalGaps = useMemo(() => 
    analysisResults.reduce((sum, r) => sum + r.gapsCount, 0),
    [analysisResults]
  );

  const hasIssues = useMemo(() => 
    analysisResults.some(r => r.issues.length > 0),
    [analysisResults]
  );

  // Apply resolution suggestion to XML
  const applySuggestion = useCallback(async (
    suggestion: RuleResolutionSuggestion,
    targetDecisionId?: string
  ): Promise<{ success: boolean; message: string }> => {
    const decisionId = targetDecisionId || activeTableAnalysis?.decisionId || tables[0]?.decisionId;
    if (!decisionId) {
      return { success: false, message: 'No target decision table found.' };
    }

    const { updatedXml, success, message } = applyResolutionToXml(xml, decisionId, suggestion);
    if (success && onXmlChange) {
      await onXmlChange(updatedXml);
    }

    return { success, message };
  }, [xml, activeTableAnalysis, tables, onXmlChange]);

  // Inject a sample conflicting/overlapping rule for demonstration and testing
  const injectSampleConflict = useCallback(async (): Promise<{ success: boolean; message: string }> => {
    const table = activeTableAnalysis || analysisResults[0];
    if (!table || !onXmlChange) {
      return { success: false, message: 'No active decision table available.' };
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'application/xml');
      const decEl = doc.querySelector(`decision[id="${table.decisionId}"]`) || doc.querySelector('decision');
      if (!decEl) return { success: false, message: 'Decision element not found.' };

      const tableEl = decEl.querySelector('decisionTable');
      if (!tableEl) return { success: false, message: 'Decision table element not found.' };

      const existingRules = Array.from(tableEl.querySelectorAll('rule'));
      if (existingRules.length === 0) {
        return { success: false, message: 'Decision table has no rules to conflict with.' };
      }

      // Clone first rule but give it contradicting outputs and unique ID
      const baseRule = existingRules[0];
      const clonedRule = baseRule.cloneNode(true) as Element;
      const newRuleId = `Rule_Conflict_Test_${Date.now().toString().slice(-4)}`;
      clonedRule.setAttribute('id', newRuleId);

      const descEl = clonedRule.querySelector('description');
      if (descEl) descEl.textContent = 'Conflicting Rule (Sample for Overlap & Contradiction Test)';

      // Contradict output
      const outputEntries = Array.from(clonedRule.querySelectorAll('outputEntry'));
      if (outputEntries.length > 0) {
        let textEl = outputEntries[0].querySelector('text') as Element | null;
        if (!textEl) {
          textEl = doc.createElement('text') as unknown as Element;
          outputEntries[0].appendChild(textEl);
        }
        textEl.textContent = '"CONTRADICTING_SAMPLE_OUTPUT"';
      }

      tableEl.appendChild(clonedRule);

      const serializer = new XMLSerializer();
      const updatedXml = serializer.serializeToString(doc);
      await onXmlChange(updatedXml);

      return { 
        success: true, 
        message: `Sample conflicting rule added to ${table.decisionName}. Visual warning indicator is now active!` 
      };
    } catch (err: any) {
      console.error('Failed to inject sample conflict:', err);
      return { success: false, message: err?.message || 'Failed to inject sample conflict.' };
    }
  }, [xml, activeTableAnalysis, analysisResults, onXmlChange]);

  // Auto-resolve safe issues
  const autoResolveSafeIssues = useCallback(async (): Promise<{ resolvedCount: number; messages: string[] }> => {
    if (!activeTableAnalysis || !onXmlChange) return { resolvedCount: 0, messages: [] };

    let currentXml = xml;
    let count = 0;
    const messages: string[] = [];

    // Prioritize safe duplicate deletions and empty cell wildcard fills
    const safeIssues = activeTableAnalysis.issues.filter(i => 
      i.type === 'empty_cell' || 
      (i.type === 'overlap' && i.title.includes('Duplicate'))
    );

    for (const issue of safeIssues) {
      const topSuggestion = issue.suggestions[0];
      if (topSuggestion) {
        const res = applyResolutionToXml(currentXml, activeTableAnalysis.decisionId, topSuggestion);
        if (res.success) {
          currentXml = res.updatedXml;
          count++;
          messages.push(res.message);
        }
      }
    }

    if (count > 0) {
      await onXmlChange(currentXml);
    }

    return { resolvedCount: count, messages };
  }, [xml, activeTableAnalysis, onXmlChange]);

  // Insert AI-generated rule directly into the active decision table XML
  const insertGeneratedRule = useCallback(async (
    cellsMap: Record<string, string>,
    description?: string,
    targetDecisionId?: string
  ): Promise<{ success: boolean; message: string; newRuleId: string }> => {
    const table = targetDecisionId 
      ? tables.find(t => t.decisionId === targetDecisionId)
      : (activeTableAnalysis ? tables.find(t => t.decisionId === activeTableAnalysis.decisionId) : tables[0]);

    if (!table || !onXmlChange) {
      return { success: false, message: 'No target decision table available.', newRuleId: '' };
    }

    const inputValues = table.inputs.map(inp => cellsMap[inp.id] ?? '-');
    const outputValues = table.outputs.map(out => cellsMap[out.id] ?? '""');

    const res = addRuleToDecisionTableXml(xml, table.decisionId, {
      description,
      inputValues,
      outputValues
    });

    if (res.success && onXmlChange) {
      await onXmlChange(res.updatedXml);
    }

    return res;
  }, [xml, tables, activeTableAnalysis, onXmlChange]);

  return {
    tables,
    analysisResults,
    activeTableAnalysis,
    isAnalyzing,
    totalConflicts,
    totalOverlaps,
    totalShadows,
    totalGaps,
    hasIssues,
    applySuggestion,
    injectSampleConflict,
    autoResolveSafeIssues,
    insertGeneratedRule
  };
}

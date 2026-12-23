/**
 * @fileoverview DMN Decision Table Diff Component - Atlas-Logistics Platform
 * 
 * Provides an enterprise spreadsheet-style diff view between two DMN model versions:
 * - Highlights added rules (rows) in green
 * - Highlights deleted rules (rows) in red
 * - Highlights modified rules and updated input/output values (old -> new) in amber
 * - Side-by-side and unified display modes
 * - Filtering by change type and rule search
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useState, useMemo } from 'react';
import {
  GitCompare,
  Plus,
  Minus,
  Edit2,
  Check,
  Search,
  Filter,
  Columns,
  Split,
  Table,
  Copy,
  AlertTriangle,
  FileText
} from 'lucide-react';
import {
  compareDmnModels,
  DmnModelDiffSummary,
  TableDiffResult,
  RuleDiffResult
} from '../../lib/dmn/dmnTableDiff';

interface Props {
  xmlA: string; // Older version
  xmlB: string; // Newer version
  versionLabelA?: string;
  versionLabelB?: string;
  className?: string;
}

export default function DmnTableDiffView({
  xmlA,
  xmlB,
  versionLabelA = 'Version A (Base)',
  versionLabelB = 'Version B (Current)',
  className = ''
}: Props) {
  const [selectedTableIndex, setSelectedTableIndex] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'unified' | 'split'>('unified');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CHANGED_ONLY' | 'ADDED' | 'DELETED' | 'MODIFIED'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedToast, setCopiedToast] = useState<boolean>(false);
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);

  // Compute DMN Model diff
  const diffSummary: DmnModelDiffSummary = useMemo(() => {
    return compareDmnModels(xmlA, xmlB);
  }, [xmlA, xmlB]);

  const activeTableDiff: TableDiffResult | undefined = diffSummary.tables[selectedTableIndex];

  // Filter rules according to status and search query
  const filteredRules: RuleDiffResult[] = useMemo(() => {
    if (!activeTableDiff) return [];
    return activeTableDiff.ruleDiffs.filter((rule) => {
      // Status filter
      if (statusFilter === 'CHANGED_ONLY' && rule.status === 'UNCHANGED') return false;
      if (statusFilter === 'ADDED' && rule.status !== 'ADDED') return false;
      if (statusFilter === 'DELETED' && rule.status !== 'DELETED') return false;
      if (statusFilter === 'MODIFIED' && rule.status !== 'MODIFIED') return false;

      // Text search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesInput = rule.inputCells.some(
          c => c.valueA.toLowerCase().includes(q) || c.valueB.toLowerCase().includes(q) || c.columnLabel.toLowerCase().includes(q)
        );
        const matchesOutput = rule.outputCells.some(
          c => c.valueA.toLowerCase().includes(q) || c.valueB.toLowerCase().includes(q) || c.columnLabel.toLowerCase().includes(q)
        );
        const matchesDesc = (rule.descriptionA || '').toLowerCase().includes(q) || (rule.descriptionB || '').toLowerCase().includes(q);
        const matchesRuleNum = `rule ${rule.ruleNumberA || rule.ruleNumberB}`.includes(q);
        if (!matchesInput && !matchesOutput && !matchesDesc && !matchesRuleNum) return false;
      }

      return true;
    });
  }, [activeTableDiff, statusFilter, searchQuery]);

  const handleCopySummary = () => {
    if (!activeTableDiff) return;
    const summaryText = `DMN Decision Table Diff: ${activeTableDiff.decisionNameB || activeTableDiff.decisionId}
- Added Rules: +${activeTableDiff.stats.addedCount}
- Deleted Rules: -${activeTableDiff.stats.deletedCount}
- Modified Rules: ~${activeTableDiff.stats.modifiedCount}
- Cell Updates: ${activeTableDiff.stats.cellUpdatesCount}
- Unchanged Rules: ${activeTableDiff.stats.unchangedCount}
- Hit Policy: ${activeTableDiff.hitPolicyA} -> ${activeTableDiff.hitPolicyB}`;

    navigator.clipboard.writeText(summaryText);
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
  };

  if (!activeTableDiff) {
    return (
      <div className="p-8 text-center bg-gray-50 rounded-xl border border-gray-200">
        <FileText className="w-10 h-10 text-gray-400 mx-auto mb-2" />
        <h3 className="text-sm font-semibold text-gray-700">No Decision Tables Found</h3>
        <p className="text-xs text-gray-500 mt-1">
          Could not parse any DMN Decision Tables from the provided XML models.
        </p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-full bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden text-gray-900 ${className}`}>
      {/* Top Header & Table Selector */}
      <div className="p-4 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 shrink-0">
            <GitCompare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-900 truncate">
                {activeTableDiff.decisionNameB || activeTableDiff.decisionId}
              </span>
              {activeTableDiff.isHitPolicyChanged && (
                <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                  Hit Policy: {activeTableDiff.hitPolicyA} → {activeTableDiff.hitPolicyB}
                </span>
              )}
            </div>
            <div className="text-xs text-gray-500 flex items-center gap-2 mt-0.5">
              <span>{versionLabelA} vs. {versionLabelB}</span>
              {diffSummary.tables.length > 1 && (
                <select
                  value={selectedTableIndex}
                  onChange={(e) => setSelectedTableIndex(Number(e.target.value))}
                  className="text-xs font-medium bg-white border border-gray-200 rounded px-2 py-0.5"
                >
                  {diffSummary.tables.map((t, idx) => (
                    <option key={t.decisionId || idx} value={idx}>
                      {t.decisionNameB || t.decisionId}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* View mode toggle and copy */}
        <div className="flex items-center gap-2">
          <div className="flex bg-gray-200 p-0.5 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode('unified')}
              className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                viewMode === 'unified' ? 'bg-white text-gray-900 font-semibold shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Table className="w-3.5 h-3.5" /> Unified Diff
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1.5 ${
                viewMode === 'split' ? 'bg-white text-gray-900 font-semibold shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Split className="w-3.5 h-3.5" /> Split (A | B)
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="px-2.5 py-1 text-xs font-medium bg-white border border-gray-200 hover:bg-gray-50 rounded-lg text-gray-700 flex items-center gap-1.5 transition-colors shadow-2xs"
            title="Copy diff summary to clipboard"
          >
            {copiedToast ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-gray-500" />}
            <span>{copiedToast ? 'Copied' : 'Copy Stats'}</span>
          </button>
        </div>
      </div>

      {/* Diff Statistics KPI Bar */}
      <div className="px-4 py-2.5 bg-white border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-gray-700 mr-1">Rule Changes:</span>
          <span className="px-2 py-0.5 rounded-md font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
            <Plus className="w-3 h-3 text-emerald-600" /> {activeTableDiff.stats.addedCount} Added
          </span>
          <span className="px-2 py-0.5 rounded-md font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
            <Minus className="w-3 h-3 text-rose-600" /> {activeTableDiff.stats.deletedCount} Deleted
          </span>
          <span className="px-2 py-0.5 rounded-md font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
            <Edit2 className="w-3 h-3 text-amber-600" /> {activeTableDiff.stats.modifiedCount} Modified
          </span>
          <span className="px-2 py-0.5 rounded-md font-medium bg-blue-50 text-blue-700 border border-blue-200">
            {activeTableDiff.stats.cellUpdatesCount} Value Updates
          </span>
          <span className="px-2 py-0.5 rounded-md font-medium bg-gray-100 text-gray-600 border border-gray-200">
            {activeTableDiff.stats.unchangedCount} Unchanged
          </span>
        </div>

        {/* Search & Filters */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search values or rules..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-2.5 py-1 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 w-48"
            />
          </div>

          <div className="flex bg-gray-100 p-0.5 rounded-lg text-[11px] font-medium text-gray-600">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-2 py-0.5 rounded ${statusFilter === 'ALL' ? 'bg-white text-gray-900 font-bold shadow-2xs' : 'hover:text-gray-900'}`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('CHANGED_ONLY')}
              className={`px-2 py-0.5 rounded ${statusFilter === 'CHANGED_ONLY' ? 'bg-white text-gray-900 font-bold shadow-2xs' : 'hover:text-gray-900'}`}
            >
              Diffs Only
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ADDED')}
              className={`px-2 py-0.5 rounded ${statusFilter === 'ADDED' ? 'bg-white text-emerald-700 font-bold shadow-2xs' : 'hover:text-emerald-700'}`}
            >
              Added
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('DELETED')}
              className={`px-2 py-0.5 rounded ${statusFilter === 'DELETED' ? 'bg-white text-rose-700 font-bold shadow-2xs' : 'hover:text-rose-700'}`}
            >
              Deleted
            </button>
          </div>
        </div>
      </div>

      {/* Main Table Diff Viewer Area */}
      <div className="flex-1 overflow-auto bg-gray-50/50 p-4">
        {viewMode === 'unified' ? (
          /* UNIFIED DIFF VIEW */
          <div className="bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-100/80 border-b border-gray-200 text-gray-700">
                  <th className="py-2 px-3 w-16 text-center font-bold border-r border-gray-200">Diff</th>
                  <th className="py-2 px-2.5 w-12 text-center font-semibold text-gray-500 border-r border-gray-200">#</th>
                  
                  {/* Inputs Header Group */}
                  {activeTableDiff.inputColumns.map((col, idx) => (
                    <th key={col.id || idx} className="py-2 px-3 border-r border-gray-200 bg-blue-50/50">
                      <div className="flex items-center justify-between gap-1 text-blue-900 font-bold">
                        <span className="truncate">{col.label}</span>
                        {col.status === 'ADDED' && <span className="text-[9px] text-emerald-600 bg-emerald-100 px-1 rounded font-bold">+New</span>}
                        {col.status === 'DELETED' && <span className="text-[9px] text-rose-600 bg-rose-100 px-1 rounded font-bold">-Del</span>}
                      </div>
                      <span className="text-[10px] text-blue-600/80 font-mono font-normal">Input {idx + 1}</span>
                    </th>
                  ))}

                  {/* Outputs Header Group */}
                  {activeTableDiff.outputColumns.map((col, idx) => (
                    <th key={col.id || idx} className="py-2 px-3 border-r border-gray-200 bg-purple-50/50">
                      <div className="flex items-center justify-between gap-1 text-purple-900 font-bold">
                        <span className="truncate">{col.label}</span>
                        {col.status === 'ADDED' && <span className="text-[9px] text-emerald-600 bg-emerald-100 px-1 rounded font-bold">+New</span>}
                        {col.status === 'DELETED' && <span className="text-[9px] text-rose-600 bg-rose-100 px-1 rounded font-bold">-Del</span>}
                      </div>
                      <span className="text-[10px] text-purple-600/80 font-mono font-normal">Output {idx + 1}</span>
                    </th>
                  ))}

                  <th className="py-2 px-3 font-semibold text-gray-600">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredRules.length === 0 ? (
                  <tr>
                    <td colSpan={2 + activeTableDiff.inputColumns.length + activeTableDiff.outputColumns.length + 1} className="py-8 text-center text-gray-500">
                      No rules match the current status and search filters.
                    </td>
                  </tr>
                ) : (
                  filteredRules.map((rule) => {
                    const isAdded = rule.status === 'ADDED';
                    const isDeleted = rule.status === 'DELETED';
                    const isModified = rule.status === 'MODIFIED';

                    const rowBgClass = isAdded
                      ? 'bg-emerald-50/60 hover:bg-emerald-50'
                      : isDeleted
                      ? 'bg-rose-50/60 hover:bg-rose-50 text-gray-500'
                      : isModified
                      ? 'bg-amber-50/30 hover:bg-amber-50/60'
                      : 'hover:bg-gray-50';

                    return (
                      <tr key={rule.diffId} className={`transition-colors ${rowBgClass}`}>
                        {/* Diff Indicator Column */}
                        <td className="py-2.5 px-3 text-center border-r border-gray-200 font-mono font-bold">
                          {isAdded && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <Plus className="w-2.5 h-2.5" /> ADD
                            </span>
                          )}
                          {isDeleted && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                              <Minus className="w-2.5 h-2.5" /> DEL
                            </span>
                          )}
                          {isModified && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <Edit2 className="w-2.5 h-2.5" /> MOD
                            </span>
                          )}
                          {rule.status === 'UNCHANGED' && (
                            <span className="text-gray-400 text-[10px]">UNCH</span>
                          )}
                        </td>

                        {/* Rule Number */}
                        <td className="py-2.5 px-2.5 text-center font-mono text-[11px] text-gray-600 border-r border-gray-200">
                          {rule.ruleNumberB ? `R${rule.ruleNumberB}` : `R${rule.ruleNumberA}`}
                        </td>

                        {/* Input Cells */}
                        {rule.inputCells.map((cell, idx) => (
                          <td key={cell.columnId || idx} className="py-2.5 px-3 border-r border-gray-200">
                            {cell.isChanged ? (
                              isAdded ? (
                                <span className="font-semibold text-emerald-700 bg-emerald-100/70 px-1 py-0.5 rounded font-mono text-[11px]">
                                  {cell.valueB || '-'}
                                </span>
                              ) : isDeleted ? (
                                <span className="line-through text-rose-600 bg-rose-100/70 px-1 py-0.5 rounded font-mono text-[11px]">
                                  {cell.valueA || '-'}
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="line-through text-rose-600 text-[10px] font-mono opacity-80">
                                    {cell.valueA || '-'}
                                  </div>
                                  <div className="font-semibold text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded font-mono text-[11px] inline-block border border-emerald-200">
                                    {cell.valueB || '-'}
                                  </div>
                                </div>
                              )
                            ) : (
                              <span className="font-mono text-gray-800 text-[11px]">
                                {cell.valueB || cell.valueA || '-'}
                              </span>
                            )}
                          </td>
                        ))}

                        {/* Output Cells */}
                        {rule.outputCells.map((cell, idx) => (
                          <td key={cell.columnId || idx} className="py-2.5 px-3 border-r border-gray-200">
                            {cell.isChanged ? (
                              isAdded ? (
                                <span className="font-semibold text-emerald-700 bg-emerald-100/70 px-1 py-0.5 rounded font-mono text-[11px]">
                                  {cell.valueB || '-'}
                                </span>
                              ) : isDeleted ? (
                                <span className="line-through text-rose-600 bg-rose-100/70 px-1 py-0.5 rounded font-mono text-[11px]">
                                  {cell.valueA || '-'}
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="line-through text-rose-600 text-[10px] font-mono opacity-80">
                                    {cell.valueA || '-'}
                                  </div>
                                  <div className="font-semibold text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded font-mono text-[11px] inline-block border border-emerald-200">
                                    {cell.valueB || '-'}
                                  </div>
                                </div>
                              )
                            ) : (
                              <span className="font-mono text-gray-800 text-[11px]">
                                {cell.valueB || cell.valueA || '-'}
                              </span>
                            )}
                          </td>
                        ))}

                        {/* Description */}
                        <td className="py-2.5 px-3 text-gray-600 text-[11px]">
                          {rule.isDescriptionChanged ? (
                            <div>
                              {rule.descriptionA && (
                                <div className="line-through text-rose-600 text-[10px]">
                                  {rule.descriptionA}
                                </div>
                              )}
                              {rule.descriptionB && (
                                <div className="font-medium text-emerald-800">
                                  {rule.descriptionB}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span>{rule.descriptionB || rule.descriptionA || '-'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* SPLIT SIDE-BY-SIDE VIEW (A vs B) */
          <div className="grid grid-cols-2 gap-4">
            {/* Version A Panel */}
            <div className="bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden flex flex-col">
              <div className="p-2.5 bg-red-50/60 border-b border-red-200 flex justify-between items-center text-xs font-bold text-red-950">
                <span>{versionLabelA} (Old Baseline)</span>
                <span className="font-mono text-[11px] text-red-700">{activeTableDiff.stats.totalRulesA} Rules</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-100 text-gray-700 border-b border-gray-200">
                    <tr>
                      <th className="py-2 px-2 text-center w-10">#</th>
                      {activeTableDiff.inputColumns.map((col, i) => (
                        <th key={`split_a_in_${i}`} className="py-2 px-2.5 text-blue-900 bg-blue-50/50">
                          {col.oldLabel || col.label}
                        </th>
                      ))}
                      {activeTableDiff.outputColumns.map((col, j) => (
                        <th key={`split_a_out_${j}`} className="py-2 px-2.5 text-purple-900 bg-purple-50/50">
                          {col.oldLabel || col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 font-mono text-[11px]">
                    {filteredRules.map((rule) => {
                      const isDeleted = rule.status === 'DELETED';
                      const isModified = rule.status === 'MODIFIED';
                      const isAdded = rule.status === 'ADDED';

                      if (isAdded) {
                        return (
                          <tr key={`split_a_${rule.diffId}`} className="bg-gray-100/50 text-gray-400 italic">
                            <td className="py-2 px-2 text-center">-</td>
                            <td colSpan={rule.inputCells.length + rule.outputCells.length} className="py-2 px-3 text-center">
                              (Row did not exist in Version A)
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr
                          key={`split_a_${rule.diffId}`}
                          className={isDeleted ? 'bg-rose-50 text-rose-900' : isModified ? 'bg-amber-50/40' : ''}
                        >
                          <td className="py-2 px-2 text-center font-bold text-gray-500">{rule.ruleNumberA || '-'}</td>
                          {rule.inputCells.map((c, i) => (
                            <td key={`split_a_incell_${i}`} className="py-2 px-2.5">
                              <span className={c.isChanged ? 'text-rose-700 font-bold bg-rose-100 px-1 rounded' : ''}>
                                {c.valueA || '-'}
                              </span>
                            </td>
                          ))}
                          {rule.outputCells.map((c, j) => (
                            <td key={`split_a_outcell_${j}`} className="py-2 px-2.5">
                              <span className={c.isChanged ? 'text-rose-700 font-bold bg-rose-100 px-1 rounded' : ''}>
                                {c.valueA || '-'}
                              </span>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Version B Panel */}
            <div className="bg-white rounded-lg border border-gray-200 shadow-2xs overflow-hidden flex flex-col">
              <div className="p-2.5 bg-emerald-50/60 border-b border-emerald-200 flex justify-between items-center text-xs font-bold text-emerald-950">
                <span>{versionLabelB} (New Revision)</span>
                <span className="font-mono text-[11px] text-emerald-700">{activeTableDiff.stats.totalRulesB} Rules</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-100 text-gray-700 border-b border-gray-200">
                    <tr>
                      <th className="py-2 px-2 text-center w-10">#</th>
                      {activeTableDiff.inputColumns.map((col, i) => (
                        <th key={`split_b_in_${i}`} className="py-2 px-2.5 text-blue-900 bg-blue-50/50">
                          {col.newLabel || col.label}
                        </th>
                      ))}
                      {activeTableDiff.outputColumns.map((col, j) => (
                        <th key={`split_b_out_${j}`} className="py-2 px-2.5 text-purple-900 bg-purple-50/50">
                          {col.newLabel || col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 font-mono text-[11px]">
                    {filteredRules.map((rule) => {
                      const isDeleted = rule.status === 'DELETED';
                      const isModified = rule.status === 'MODIFIED';
                      const isAdded = rule.status === 'ADDED';

                      if (isDeleted) {
                        return (
                          <tr key={`split_b_${rule.diffId}`} className="bg-gray-100/50 text-gray-400 italic">
                            <td className="py-2 px-2 text-center">-</td>
                            <td colSpan={rule.inputCells.length + rule.outputCells.length} className="py-2 px-3 text-center">
                              (Row removed in Version B)
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr
                          key={`split_b_${rule.diffId}`}
                          className={isAdded ? 'bg-emerald-50 text-emerald-900' : isModified ? 'bg-amber-50/40' : ''}
                        >
                          <td className="py-2 px-2 text-center font-bold text-gray-500">{rule.ruleNumberB || '-'}</td>
                          {rule.inputCells.map((c, i) => (
                            <td key={`split_b_incell_${i}`} className="py-2 px-2.5">
                              <span className={c.isChanged ? 'text-emerald-700 font-bold bg-emerald-100 px-1 rounded' : ''}>
                                {c.valueB || '-'}
                              </span>
                            </td>
                          ))}
                          {rule.outputCells.map((c, j) => (
                            <td key={`split_b_outcell_${j}`} className="py-2 px-2.5">
                              <span className={c.isChanged ? 'text-emerald-700 font-bold bg-emerald-100 px-1 rounded' : ''}>
                                {c.valueB || '-'}
                              </span>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Notes */}
      <div className="p-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-emerald-500 inline-block" /> Added Row
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-rose-500 inline-block" /> Deleted Row
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-amber-500 inline-block" /> Modified Rule (Old → New)
          </span>
        </div>
        <span className="font-mono text-[11px] text-gray-600">
          Showing {filteredRules.length} of {activeTableDiff.ruleDiffs.length} rules
        </span>
      </div>
    </div>
  );
}

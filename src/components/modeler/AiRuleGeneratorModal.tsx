import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  X, 
  ArrowRight, 
  CheckCircle2, 
  AlertTriangle, 
  Wand2, 
  RotateCcw, 
  Layers, 
  Cpu, 
  Info,
  Sliders,
  Check,
  Timer
} from 'lucide-react';
import { DmnHitPolicy } from '../../lib/dmn/dmnEvaluator';
import {
  parseRateLimitResponse,
  useRateLimitCountdown,
} from '../../hooks/shared/useRateLimitCountdown';

export interface ColumnDefinition {
  id: string;
  name: string;
  type: 'input' | 'output';
  typeRef?: string;
}

export interface GeneratedRuleResult {
  ruleDescription: string;
  policySummary: string;
  cells: Array<{
    columnId: string;
    columnName: string;
    type: 'input' | 'output';
    feelExpression: string;
  }>;
  cellsMap: Record<string, string>;
  reasoning: string;
  confidence: number;
  source: 'gemini-4-hydrogen' | 'intelligent-heuristic';
  warnings?: string[];
}

interface AiRuleGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  decisionName: string;
  hitPolicy?: string;
  headers: ColumnDefinition[];
  existingRules?: Array<{ id: string; cells: Record<string, string> }>;
  onApplyRule: (ruleCells: Record<string, string>, description: string) => void;
  initialPrompt?: string;
}

const PRESET_PROMPTS = [
  'If origin is Asia and weight > 5000kg then priority is standard',
  'If cargo is hazardous and volume >= 30 CBM then container is 40HC DG Approved and carrier is Hapag-Lloyd',
  'If origin is Europe and destination is Asia and not hazardous then carrier is MSC and route is Europe-Asia via Suez',
  'If volume < 15 CBM and destination is North America, select 20DC with Maersk'
];

export function AiRuleGeneratorModal({
  isOpen,
  onClose,
  decisionName,
  hitPolicy = 'FIRST',
  headers,
  existingRules = [],
  onApplyRule,
  initialPrompt = ''
}: AiRuleGeneratorModalProps) {
  const [prompt, setPrompt] = useState(initialPrompt || PRESET_PROMPTS[0]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedRuleResult | null>(null);
  const [editableCells, setEditableCells] = useState<Record<string, string>>({});
  const [ruleDescription, setRuleDescription] = useState<string>('');
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  const {
    isRateLimited,
    rateLimitMessage,
    formattedCountdown,
    startCountdown,
    clearCountdown,
  } = useRateLimitCountdown();

  // Sync initialPrompt
  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
    }
  }, [initialPrompt]);

  if (!isOpen) return null;

  const inputHeaders = headers.filter(h => h.type === 'input');
  const outputHeaders = headers.filter(h => h.type === 'output');

  const handleGenerate = async (customPrompt?: string) => {
    if (isRateLimited || isGenerating) return;
    const textToSubmit = (customPrompt ?? prompt).trim();
    if (!textToSubmit) {
      setError('Please enter a freight policy description.');
      return;
    }

    setIsGenerating(true);
    setError(null);
    setAppliedSuccess(false);

    try {
      const response = await fetch('/api/dmn/generate-rule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policyPrompt: textToSubmit,
          decisionName,
          hitPolicy,
          inputs: inputHeaders.map(h => ({ id: h.id, name: h.name, typeRef: h.typeRef })),
          outputs: outputHeaders.map(h => ({ id: h.id, name: h.name, typeRef: h.typeRef })),
          existingRules: existingRules.slice(0, 10)
        })
      });

      const responseData = await response.json().catch(() => ({}));
      const rateLimitInfo = parseRateLimitResponse(response, responseData);
      if (rateLimitInfo.isRateLimited) {
        startCountdown(rateLimitInfo.retryAfterSeconds, rateLimitInfo.message);
        return;
      }

      if (!response.ok) {
        throw new Error(responseData.error || responseData.details || `Server returned ${response.status}`);
      }

      clearCountdown();
      const data = responseData as GeneratedRuleResult;
      setResult(data);
      setEditableCells({ ...data.cellsMap });
      setRuleDescription(data.ruleDescription || `Rule: ${textToSubmit.slice(0, 60)}...`);
    } catch (err: any) {
      console.error('Failed to generate rule:', err);
      setError(err?.message || 'Failed to generate rule with AI service.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApply = () => {
    if (!editableCells || Object.keys(editableCells).length === 0) return;
    onApplyRule(editableCells, ruleDescription);
    setAppliedSuccess(true);
    setTimeout(() => {
      onClose();
      setAppliedSuccess(false);
    }, 400);
  };

  const handleCellChange = (colId: string, val: string) => {
    setEditableCells(prev => ({
      ...prev,
      [colId]: val
    }));
  };

  // Pre-flight check: compare editableCells with existingRules for overlaps
  const overlapCheck = (() => {
    if (!result || existingRules.length === 0) return null;
    const conflictingRules: number[] = [];

    existingRules.forEach((exRule, idx) => {
      let allMatch = true;
      for (const h of inputHeaders) {
        const genVal = (editableCells[h.id] || '-').trim();
        const exVal = (exRule.cells[h.id] || '-').trim();
        if (genVal !== '-' && exVal !== '-' && genVal !== exVal) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        conflictingRules.push(idx + 1);
      }
    });

    return conflictingRules.length > 0 ? conflictingRules : null;
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/70 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100">
        
        {/* Modal Header */}
        <div className="p-5 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gradient-to-r from-purple-50/70 via-indigo-50/40 to-white dark:from-purple-950/30 dark:via-indigo-950/20 dark:to-gray-900">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-purple-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-gray-900 dark:text-white">
                  Generate Rule with AI
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                  <Cpu className="w-3 h-3" />
                  Gemini 3.8 Flash
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Target: <span className="font-semibold text-gray-700 dark:text-gray-300">{decisionName}</span> • Hit Policy: <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{hitPolicy}</span>
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Prompt Section */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
              Freight Policy or Business Rule Description
            </label>
            <div className="relative">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleGenerate();
                  }
                }}
                rows={3}
                placeholder="e.g., If origin is Asia and weight > 5000kg then priority is standard..."
                className="w-full px-4 py-3 text-sm bg-gray-50 dark:bg-gray-800/80 border border-gray-300 dark:border-gray-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500 text-gray-900 dark:text-gray-100 placeholder-gray-400 resize-none transition-all shadow-2xs font-sans leading-relaxed"
              />
              <div className="absolute bottom-2.5 right-3 text-[11px] text-gray-400 dark:text-gray-500 flex items-center gap-1.5 pointer-events-none">
                <span className="font-mono bg-white dark:bg-gray-700 px-1 rounded border border-gray-200 dark:border-gray-600 text-[10px]">Ctrl+Enter</span>
                <span>to generate</span>
              </div>
            </div>

            {/* Quick preset chips */}
            <div className="space-y-1.5 pt-1">
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 flex items-center gap-1">
                <Wand2 className="w-3 h-3 text-purple-500" />
                Quick Freight Policy Examples:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROMPTS.map((sample, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setPrompt(sample);
                      handleGenerate(sample);
                    }}
                    className="text-left px-2.5 py-1 rounded-lg text-xs bg-gray-100 dark:bg-gray-800/90 hover:bg-purple-50 dark:hover:bg-purple-950/50 hover:text-purple-700 dark:hover:text-purple-300 hover:border-purple-300 dark:hover:border-purple-700 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 transition-colors"
                  >
                    "{sample}"
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Generate Button */}
          <div className="flex items-center justify-between pt-1">
            <button
              onClick={() => handleGenerate()}
              disabled={isGenerating || isRateLimited || !prompt.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white text-xs font-bold shadow-md shadow-purple-500/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Synthesizing FEEL Decision Logic...</span>
                </>
              ) : isRateLimited ? (
                <>
                  <Timer className="w-4 h-4" />
                  <span className="font-mono tabular-nums">Retry available in {formattedCountdown}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Rule with Gemini</span>
                </>
              )}
            </button>

            {result && (
              <button
                onClick={() => handleGenerate()}
                disabled={isGenerating || isRateLimited}
                className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 disabled:opacity-40 px-3 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Regenerate</span>
              </button>
            )}
          </div>

          {/* Rate-Limit Countdown Banner */}
          {isRateLimited && (
            <div
              role="status"
              aria-live="polite"
              className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-xl text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5"
            >
              <Timer className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">AI Rule Generator Cooldown</span>
                  <span className="font-mono tabular-nums font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-100 text-[11px]">
                    {formattedCountdown} remaining
                  </span>
                </div>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  {rateLimitMessage || 'Too many rule generation requests. Please wait for the cooldown timer to finish.'}
                </p>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Generated Result Preview */}
          {result && (
            <div className="space-y-4 pt-2 animate-in fade-in-50 duration-200">
              
              {/* Summary Card */}
              <div className="p-4 bg-purple-50/50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/50 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                    Formalized Rule Logic
                  </span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 font-semibold">
                    {Math.round(result.confidence * 100)}% Confidence • {result.source === 'gemini-4-hydrogen' ? 'Gemini AI' : 'Freight Logic Engine'}
                  </span>
                </div>
                <div className="font-mono text-xs bg-white dark:bg-gray-900 p-2.5 rounded-lg border border-purple-200/70 dark:border-purple-800/60 text-gray-800 dark:text-gray-200 leading-relaxed overflow-x-auto">
                  {result.policySummary}
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 leading-normal">
                  <span className="font-semibold text-gray-800 dark:text-gray-300">Reasoning: </span>
                  {result.reasoning}
                </p>
              </div>

              {/* Warnings / Advisory Banner */}
              {result.warnings && result.warnings.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl text-amber-800 dark:text-amber-300 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-amber-600" />
                    Domain Mapping Notes:
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Overlap Check with Existing Rules */}
              {overlapCheck && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    <strong>Rule Overlap Notice:</strong> The generated input conditions match or overlap with existing Rule #{overlapCheck.join(', #')}. Under hit policy <code className="font-mono font-bold bg-rose-100 dark:bg-rose-900 px-1 rounded">{hitPolicy}</code>, ensure rule order or conditions are intentional.
                  </span>
                </div>
              )}

              {/* Interactive Decision Table Row Review */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-blue-500" />
                    Review & Tweak Generated Decision Table Cells
                  </span>
                  <span className="text-[11px] text-gray-400">
                    Feel free to edit values before inserting into the table
                  </span>
                </div>

                <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-700">
                          {inputHeaders.map(h => (
                            <th 
                              key={h.id}
                              className="px-3 py-2 bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-r border-gray-200 dark:border-gray-700 font-semibold"
                            >
                              <div className="flex flex-col">
                                <span>{h.name}</span>
                                <span className="text-[10px] font-mono font-normal opacity-70">Input ({h.typeRef || 'string'})</span>
                              </div>
                            </th>
                          ))}
                          {outputHeaders.map(h => (
                            <th 
                              key={h.id}
                              className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-r border-gray-200 dark:border-gray-700 font-semibold"
                            >
                              <div className="flex flex-col">
                                <span>{h.name}</span>
                                <span className="text-[10px] font-mono font-normal opacity-70">Output ({h.typeRef || 'string'})</span>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="bg-white dark:bg-gray-900">
                          {inputHeaders.map(h => (
                            <td key={h.id} className="p-2 border-r border-gray-200 dark:border-gray-700 min-w-[140px]">
                              <input
                                type="text"
                                value={editableCells[h.id] ?? '-'}
                                onChange={(e) => handleCellChange(h.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 font-mono text-xs bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg text-blue-900 dark:text-blue-100 focus:outline-hidden focus:ring-1 focus:ring-blue-500 font-medium"
                              />
                            </td>
                          ))}
                          {outputHeaders.map(h => (
                            <td key={h.id} className="p-2 border-r border-gray-200 dark:border-gray-700 min-w-[140px]">
                              <input
                                type="text"
                                value={editableCells[h.id] ?? '""'}
                                onChange={(e) => handleCellChange(h.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 font-mono text-xs bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-900 dark:text-emerald-100 focus:outline-hidden focus:ring-1 focus:ring-emerald-500 font-medium"
                              />
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Description Input */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Rule Business Description
                </label>
                <input
                  type="text"
                  value={ruleDescription}
                  onChange={(e) => setRuleDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 focus:outline-hidden focus:ring-1 focus:ring-purple-500"
                />
              </div>

            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between">
          <button 
            onClick={onClose} 
            className="px-4 py-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          
          <button
            onClick={handleApply}
            disabled={!result || isGenerating || appliedSuccess}
            className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold rounded-xl shadow-md shadow-emerald-600/20 disabled:opacity-40 transition-all cursor-pointer"
          >
            {appliedSuccess ? (
              <>
                <Check className="w-4 h-4 text-white" />
                <span>Inserted into Decision Table!</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-white" />
                <span>Insert Rule into Decision Table</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}

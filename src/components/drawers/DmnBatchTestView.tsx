import React, { useState, useMemo, useRef } from 'react';
import { 
  Play, 
  Upload, 
  Download, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Sparkles, 
  RotateCcw, 
  Copy, 
  Check, 
  Filter, 
  Search, 
  ExternalLink, 
  ChevronDown, 
  ChevronRight,
  Clock,
  Layers,
  FileSpreadsheet,
  ArrowRight
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { DmnDecisionTableDef } from '../../lib/dmn/dmnEvaluator';
import { 
  BatchScenario, 
  BatchScenarioResult, 
  BatchSummaryReport, 
  mapCsvToBatchScenarios, 
  runBatchTests, 
  generateScenariosFromRules, 
  generateBatchTemplateCsv, 
  exportBatchResultsToCsv 
} from '../../lib/dmn/dmnBatchTester';

interface Props {
  activeTable: DmnDecisionTableDef;
  onLoadScenarioToSingle: (inputs: Record<string, string>) => void;
}

export default function DmnBatchTestView({ activeTable, onLoadScenarioToSingle }: Props) {
  const [scenarios, setScenarios] = useState<BatchScenario[]>([]);
  const [report, setReport] = useState<BatchSummaryReport | null>(null);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PASS' | 'FAIL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedResult, setSelectedResult] = useState<BatchScenarioResult | null>(null);
  const [isPasteOpen, setIsPasteOpen] = useState<boolean>(false);
  const [pastedCsvText, setPastedCsvText] = useState<string>('');
  const [csvFileName, setCsvFileName] = useState<string>('');
  const [csvError, setCsvError] = useState<string | null>(null);
  const [hasExportedCsv, setHasExportedCsv] = useState<boolean>(false);
  const [hasExportedJson, setHasExportedJson] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize with scenarios from rules if scenarios are empty
  const handleLoadScenariosFromRules = () => {
    setIsProcessing(true);
    try {
      const generated = generateScenariosFromRules(activeTable);
      setScenarios(generated);
      setCsvFileName(`Generated from ${activeTable.rules.length} table rules`);
      const rep = runBatchTests(activeTable, generated);
      setReport(rep);
      setSelectedResult(null);
    } finally {
      setIsProcessing(false);
    }
  };

  // Run tests on current scenarios
  const handleRunTests = () => {
    if (scenarios.length === 0) return;
    setIsProcessing(true);
    try {
      const rep = runBatchTests(activeTable, scenarios);
      setReport(rep);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle CSV file upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (text) {
        processCsvString(text, file.name);
      }
    };
    reader.readAsText(file);
  };

  const processCsvString = (text: string, sourceName?: string) => {
    setIsProcessing(true);
    try {
      const { scenarios: parsedScenarios } = mapCsvToBatchScenarios(activeTable, text);
      if (parsedScenarios.length > 0) {
        setScenarios(parsedScenarios);
        if (sourceName) setCsvFileName(sourceName);
        const rep = runBatchTests(activeTable, parsedScenarios);
        setReport(rep);
        setSelectedResult(null);
        setCsvError(null);
      } else {
        setCsvError('Could not parse any test scenarios from the CSV. Ensure headers match the decision table input labels or expressions.');
      }
    } catch (err) {
      console.error('Error processing CSV:', err);
      setCsvError('Failed to parse CSV file: ' + String(err));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyPastedCsv = () => {
    if (!pastedCsvText.trim()) return;
    processCsvString(pastedCsvText, 'Pasted CSV Data');
    setIsPasteOpen(false);
    setPastedCsvText('');
  };

  const handleDownloadTemplate = () => {
    const csv = generateBatchTemplateCsv(activeTable, true);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const cleanName = (activeTable.decisionName || 'decision').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    saveAs(blob, `batch-test-template-${cleanName}.csv`);
  };

  const handleExportCsv = () => {
    if (!report) return;
    const csv = exportBatchResultsToCsv(activeTable, report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const cleanName = (activeTable.decisionName || 'decision').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    saveAs(blob, `batch-results-${cleanName}-${Date.now()}.csv`);
    setHasExportedCsv(true);
    setTimeout(() => setHasExportedCsv(false), 2000);
  };

  const handleExportJson = () => {
    if (!report) return;
    const payload = {
      decisionTable: {
        id: activeTable.id,
        decisionName: activeTable.decisionName,
        hitPolicy: activeTable.hitPolicy
      },
      exportedAt: new Date().toISOString(),
      summary: {
        total: report.total,
        passed: report.passed,
        failed: report.failed,
        violations: report.violations,
        passRate: `${report.passRate}%`,
        executionTimeMs: report.executionTimeMs
      },
      results: report.results.map(r => ({
        rowNumber: r.scenario.rowNumber,
        status: r.status,
        inputs: r.scenario.inputs,
        matchedRuleNumbers: r.matchedRuleNumbers,
        calculatedOutputs: r.calculatedOutputs,
        expectedOutputs: r.scenario.expectedOutputs || null,
        reasons: r.reasons
      }))
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const cleanName = (activeTable.decisionName || 'decision').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    saveAs(blob, `batch-results-${cleanName}-${Date.now()}.json`);
    setHasExportedJson(true);
    setTimeout(() => setHasExportedJson(false), 2000);
  };

  const handleClear = () => {
    setScenarios([]);
    setReport(null);
    setSelectedResult(null);
    setCsvFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Filtered results
  const filteredResults = useMemo(() => {
    if (!report) return [];
    return report.results.filter(res => {
      if (filterStatus === 'PASS' && res.status !== 'PASS') return false;
      if (filterStatus === 'FAIL' && res.status === 'PASS') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesInput = Object.values(res.scenario.inputs).some(v => String(v).toLowerCase().includes(q));
        const matchesOutput = Object.values(res.calculatedOutputs).some(v => String(v).toLowerCase().includes(q));
        const matchesRule = res.matchedRuleNumbers.some(r => `rule ${r}`.includes(q) || String(r).includes(q));
        if (!matchesInput && !matchesOutput && !matchesRule) return false;
      }
      return true;
    });
  }, [report, filterStatus, searchQuery]);

  return (
    <div className="flex flex-col h-full space-y-4">
      {csvError && (
        <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs flex justify-between items-center animate-fade-in">
          <span>{csvError}</span>
          <button onClick={() => setCsvError(null)} className="font-bold ml-2 text-rose-500 hover:text-rose-700">✕</button>
        </div>
      )}

      {/* Upload & Scenario Actions Bar */}
      <div className="bg-gray-50/80 dark:bg-gray-850/80 p-3 rounded-lg border border-gray-200/80 dark:border-gray-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Batch Scenario Source
          </span>

          <div className="flex items-center space-x-1">
            <button
              id="batch-download-template-btn"
              onClick={handleDownloadTemplate}
              className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-semibold flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors"
              title="Download empty CSV template tailored to active table inputs"
            >
              <Download className="w-3 h-3" />
              CSV Template
            </button>
            {scenarios.length > 0 && (
              <button
                id="batch-clear-scenarios-btn"
                onClick={handleClear}
                className="text-[11px] text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors"
                title="Clear loaded scenarios"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Source Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Upload CSV button */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
              id="batch-csv-file-input"
            />
            <label
              htmlFor="batch-csv-file-input"
              className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-md border border-dashed border-blue-300 dark:border-blue-700 bg-blue-50/50 hover:bg-blue-100/60 dark:bg-blue-950/30 dark:hover:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer transition-colors shadow-2xs text-center"
            >
              <Upload className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">Upload CSV File</span>
            </label>
          </div>

          {/* Generate from rules button */}
          <button
            id="batch-generate-from-rules-btn"
            type="button"
            onClick={handleLoadScenariosFromRules}
            disabled={activeTable.rules.length === 0 || isProcessing}
            className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 text-gray-800 dark:text-gray-200 text-xs font-semibold transition-colors shadow-2xs text-center"
            title={`Generate test scenarios from all ${activeTable.rules.length} rules defined in this table`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
            <span className="truncate">Load Rules as Scenarios</span>
          </button>
        </div>

        {/* Quick Paste Toggle */}
        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => setIsPasteOpen(!isPasteOpen)}
            className="text-[11px] text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 flex items-center gap-1 transition-colors"
          >
            <FileText className="w-3 h-3" />
            {isPasteOpen ? 'Hide CSV Text Paste' : 'Or paste CSV data directly...'}
          </button>

          {isPasteOpen && (
            <div className="mt-2 space-y-2">
              <textarea
                value={pastedCsvText}
                onChange={e => setPastedCsvText(e.target.value)}
                placeholder={`Paste comma- or tab-separated data here...\nExample:\n${activeTable.inputs.map(i => i.label).join(',')},Expected Output`}
                className="w-full h-24 p-2 text-xs font-mono bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-md outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleApplyPastedCsv}
                disabled={!pastedCsvText.trim()}
                className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-xs font-semibold shadow-2xs transition-colors"
              >
                Parse &amp; Run Pasted Scenarios
              </button>
            </div>
          )}
        </div>

        {csvFileName && (
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center justify-between pt-1 border-t border-gray-200 dark:border-gray-800">
            <span className="truncate">Loaded: {csvFileName}</span>
            <span className="font-semibold text-gray-600 dark:text-gray-400">
              {scenarios.length} row{scenarios.length === 1 ? '' : 's'}
            </span>
          </div>
        )}
      </div>

      {/* Batch Summary Report Card */}
      {report && (
        <div className="space-y-3">
          {/* Metrics header */}
          <div className="bg-white dark:bg-gray-850 p-3 rounded-lg border border-gray-200/90 dark:border-gray-800 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-700 dark:text-gray-300">
                  Execution Summary
                </span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {report.executionTimeMs}ms
                </span>
              </div>

              <div className="flex items-center space-x-1.5">
                <button
                  id="batch-export-csv-btn"
                  onClick={handleExportCsv}
                  className="px-2 py-1 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 border border-gray-300 dark:border-gray-700 rounded text-[11px] font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1 shadow-2xs transition-colors"
                  title="Export results table to CSV"
                >
                  {hasExportedCsv ? <Check className="w-3 h-3 text-emerald-600" /> : <Download className="w-3 h-3" />}
                  <span>CSV</span>
                </button>
                <button
                  id="batch-export-json-btn"
                  onClick={handleExportJson}
                  className="px-2 py-1 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 border border-gray-300 dark:border-gray-700 rounded text-[11px] font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1 shadow-2xs transition-colors"
                  title="Export full batch audit to JSON"
                >
                  {hasExportedJson ? <Check className="w-3 h-3 text-emerald-600" /> : <Download className="w-3 h-3" />}
                  <span>JSON</span>
                </button>
              </div>
            </div>

            {/* Metrics pills */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="bg-gray-50 dark:bg-gray-800/60 p-2 rounded border border-gray-200/60 dark:border-gray-750">
                <div className="text-[10px] font-semibold uppercase text-gray-500 dark:text-gray-400">Total</div>
                <div className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">{report.total}</div>
              </div>

              <div className="bg-emerald-50/60 dark:bg-emerald-950/30 p-2 rounded border border-emerald-200 dark:border-emerald-800/80">
                <div className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">Passed</div>
                <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{report.passed}</div>
              </div>

              <div className="bg-rose-50/60 dark:bg-rose-950/30 p-2 rounded border border-rose-200 dark:border-rose-800/80">
                <div className="text-[10px] font-semibold uppercase text-rose-700 dark:text-rose-400">Failed</div>
                <div className="text-sm font-bold text-rose-700 dark:text-rose-400 mt-0.5">{report.failed}</div>
              </div>

              <div className="bg-blue-50/60 dark:bg-blue-950/30 p-2 rounded border border-blue-200 dark:border-blue-800/80">
                <div className="text-[10px] font-semibold uppercase text-blue-700 dark:text-blue-400">Pass Rate</div>
                <div className="text-sm font-bold text-blue-700 dark:text-blue-400 mt-0.5">{report.passRate}%</div>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-1">
              <button
                onClick={() => setFilterStatus('ALL')}
                className={`px-2 py-1 rounded text-xs font-semibold transition-colors ${
                  filterStatus === 'ALL'
                    ? 'bg-gray-800 dark:bg-gray-100 text-white dark:text-gray-900'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                All ({report.total})
              </button>
              <button
                onClick={() => setFilterStatus('PASS')}
                className={`px-2 py-1 rounded text-xs font-semibold transition-colors ${
                  filterStatus === 'PASS'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                }`}
              >
                Pass ({report.passed})
              </button>
              <button
                onClick={() => setFilterStatus('FAIL')}
                className={`px-2 py-1 rounded text-xs font-semibold transition-colors ${
                  filterStatus === 'FAIL'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                }`}
              >
                Fail ({report.failed})
              </button>
            </div>

            <div className="relative flex-1 max-w-[140px]">
              <Search className="w-3 h-3 absolute left-2 top-2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="w-full pl-6 pr-2 py-1 text-xs bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Results Summary Table */}
          <div className="border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden bg-white dark:bg-gray-850 shadow-2xs">
            <div className="max-h-[360px] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-gray-100/80 dark:bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-10">
                  <tr>
                    <th className="py-2 px-2.5 w-12 text-center">Row</th>
                    <th className="py-2 px-2.5 w-20 text-center">Status</th>
                    <th className="py-2 px-2.5">Rule</th>
                    <th className="py-2 px-2.5">Inputs</th>
                    <th className="py-2 px-2.5">Calculated Outputs</th>
                    <th className="py-2 px-2 text-center w-16">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-800 font-medium">
                  {filteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-6 text-gray-400 dark:text-gray-500 text-xs">
                        No scenarios match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map(res => {
                      const isSelected = selectedResult?.scenario.id === res.scenario.id;
                      return (
                        <tr
                          key={res.scenario.id}
                          className={`hover:bg-gray-50/80 dark:hover:bg-gray-800/50 cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                          }`}
                          onClick={() => setSelectedResult(isSelected ? null : res)}
                        >
                          <td className="py-2 px-2.5 text-center font-mono text-[11px] text-gray-500 dark:text-gray-400">
                            #{res.scenario.rowNumber}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <span
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                res.status === 'PASS'
                                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                                  : res.status === 'VIOLATION'
                                  ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                                  : 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200'
                              }`}
                            >
                              {res.status === 'PASS' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              {res.status}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 font-mono text-xs text-gray-800 dark:text-gray-200">
                            {res.matchedRuleNumbers.length > 0 ? (
                              <span className="font-semibold text-blue-600 dark:text-blue-400">
                                R#{res.matchedRuleNumbers.join(', ')}
                              </span>
                            ) : (
                              <span className="text-gray-400 dark:text-gray-500 italic">None</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-[11px] text-gray-600 dark:text-gray-300">
                            <div className="truncate max-w-[140px]" title={JSON.stringify(res.scenario.inputs)}>
                              {Object.entries(res.scenario.inputs)
                                .filter(([_, v]) => v !== '')
                                .map(([k, v]) => `${k}:${v}`)
                                .join(', ') || '-'}
                            </div>
                          </td>
                          <td className="py-2 px-2.5 text-[11px] font-mono">
                            <div className="truncate max-w-[150px]" title={JSON.stringify(res.calculatedOutputs)}>
                              {Object.entries(res.calculatedOutputs)
                                .map(([k, v]) => `${k}:${Array.isArray(v) ? v.join(';') : v}`)
                                .join(', ') || '-'}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onLoadScenarioToSingle(res.scenario.inputs);
                              }}
                              className="p-1 hover:bg-gray-200 dark:hover:bg-gray-750 rounded text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 transition-colors"
                              title="Load these inputs into Single Scenario test bench for detailed debugging"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expanded Selected Row Inspection */}
          {selectedResult && (
            <div className="p-3 bg-gray-50/90 dark:bg-gray-850/80 rounded-lg border border-blue-200 dark:border-blue-900/60 space-y-2.5 animate-fadeIn">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5">
                  <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                    Row #{selectedResult.scenario.rowNumber} Inspection
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                      selectedResult.status === 'PASS'
                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {selectedResult.status}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onLoadScenarioToSingle(selectedResult.scenario.inputs)}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                >
                  <span>Open in Single View</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {/* Status Reason */}
              {selectedResult.reasons.length > 0 && (
                <div className="text-[11px] text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 p-2 rounded border border-gray-200 dark:border-gray-700 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-gray-400">Diagnosis:</div>
                  {selectedResult.reasons.map((r, idx) => (
                    <div key={idx} className="leading-snug">{r}</div>
                  ))}
                </div>
              )}

              {/* Output Comparisons */}
              {selectedResult.outputComparisons.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-gray-400">Output Assertions:</div>
                  <div className="space-y-1">
                    {selectedResult.outputComparisons.map(cmp => (
                      <div
                        key={cmp.key}
                        className={`text-xs p-1.5 rounded border flex items-center justify-between font-mono ${
                          cmp.matches
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        <div>
                          <span className="font-semibold">{cmp.key}</span>: expected <code className="font-bold">"{cmp.expected}"</code>
                        </div>
                        <div className="flex items-center gap-1">
                          <span>actual: <code className="font-bold">"{String(cmp.actual)}"</code></span>
                          {cmp.matches ? <Check className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Input Parameters */}
              <div className="text-[11px] bg-white dark:bg-gray-800 p-2 rounded border border-gray-200 dark:border-gray-700">
                <div className="text-[10px] font-bold uppercase text-gray-400 mb-1">Provided Inputs:</div>
                <div className="grid grid-cols-2 gap-1 font-mono">
                  {Object.entries(selectedResult.scenario.inputs).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-gray-500">{k}:</span> <span className="font-semibold">{v || '""'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {!report && scenarios.length === 0 && (
        <div className="text-center py-8 px-4 bg-gray-50 dark:bg-gray-850 rounded-lg border border-dashed border-gray-200 dark:border-gray-800 text-gray-400 dark:text-gray-500 space-y-2">
          <Upload className="w-8 h-8 mx-auto stroke-1 text-blue-500" />
          <div className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            No Test Scenarios Loaded
          </div>
          <p className="text-[11px] max-w-xs mx-auto text-gray-500 dark:text-gray-400">
            Upload a CSV file with test inputs and optional expected outputs, or click "Load Rules as Scenarios" to test all rules immediately.
          </p>
        </div>
      )}
    </div>
  );
}

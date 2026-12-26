import React, { useMemo, useRef, useState } from 'react';
import { Upload, X, FileSpreadsheet, Check, AlertCircle, Download } from 'lucide-react';
import { parseDmnDecisionTables } from '../../lib/dmn/dmnEvaluator';

export interface ParsedRateSheetRow {
  origin: string;
  destination: string;
  container: string;
  priority: string;
  carrier: string;
  transitDays: number;
  baseRateUsd: number;
}

const SAMPLE_RATE_SHEET_CSV = `origin,destination,container,priority,carrier,transitDays,baseRateUsd
CNSHA,NLRTM,40HC,Standard,Maersk,32,3450
CNSHA,NLRTM,40HC,Urgent,Hapag-Lloyd,27,4250
CNSHA,ESBCN,40HC,Standard,MSC,30,3180
CNSZX,USNYC,40HC,Standard,CMA CGM,34,4850
SGSIN,DEHAM,20DC,Standard,ONE,28,2290
CNNGB,USLAX,40HC,Urgent,Evergreen,16,3890`;

function makeSecureRuleSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(4);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Date.now().toString(36);
}

function parseCsvRows(csvText: string): ParsedRateSheetRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (names: string[], fallback: number) => {
    const found = header.findIndex((h) => names.some((n) => h.includes(n)));
    return found >= 0 ? found : fallback;
  };

  const iOrigin = idx(['origin', 'pol'], 0);
  const iDest = idx(['dest', 'pod'], 1);
  const iCont = idx(['container', 'equip', 'size'], 2);
  const iPrio = idx(['priority', 'service'], 3);
  const iCarrier = idx(['carrier', 'line'], 4);
  const iTransit = idx(['transit', 'days', 'eta'], 5);
  const iRate = idx(['rate', 'price', 'usd', 'freight'], 6);

  const parsed: ParsedRateSheetRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 2) continue;
    const transitRaw = Number(cols[iTransit]);
    const rateRaw = Number(String(cols[iRate] || '').replace(/[^0-9.]/g, ''));
    parsed.push({
      origin: cols[iOrigin] || 'CNSHA',
      destination: cols[iDest] || 'NLRTM',
      container: cols[iCont] || '40HC',
      priority: cols[iPrio] || 'Standard',
      carrier: cols[iCarrier] || 'Maersk',
      transitDays: Number.isFinite(transitRaw) && transitRaw > 0 ? Math.round(transitRaw) : 28,
      baseRateUsd: Number.isFinite(rateRaw) && rateRaw > 0 ? Math.round(rateRaw) : 3200,
    });
  }
  return parsed;
}

function quoteFeel(val: string): string {
  return `"${val.replace(/\\/g, '').replace(/"/g, '')}"`;
}

function mapValueForInput(headerText: string, row: ParsedRateSheetRow): string {
  const h = headerText.toLowerCase();
  if (h.includes('origin') || h.includes('pol')) return quoteFeel(row.origin);
  if (h.includes('dest') || h.includes('pod')) return quoteFeel(row.destination);
  if (h.includes('container') || h.includes('equip') || h.includes('size')) return quoteFeel(row.container);
  if (h.includes('priority') || h.includes('urgency') || h.includes('service')) return quoteFeel(row.priority);
  if (h.includes('weight') || h.includes('tonnage')) return '-';
  if (h.includes('hazard') || h.includes('dg')) return '-';
  return '-';
}

function mapValueForOutput(headerText: string, row: ParsedRateSheetRow): string {
  const h = headerText.toLowerCase();
  if (h.includes('carrier') || h.includes('line') || h.includes('provider')) return quoteFeel(row.carrier);
  if (h.includes('transit') || h.includes('day') || h.includes('lead') || h.includes('eta')) return String(row.transitDays);
  if (h.includes('rate') || h.includes('cost') || h.includes('price') || h.includes('usd') || h.includes('freight')) return String(row.baseRateUsd);
  if (h.includes('route') || h.includes('lane')) return quoteFeel(`${row.origin} -> ${row.destination}`);
  return quoteFeel(row.carrier);
}

function importRowsIntoDmnXml(
  xml: string,
  targetTableId: string,
  rows: ParsedRateSheetRow[],
  mode: 'append' | 'replace'
): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Active DMN XML could not be parsed.');
  }

  const allTables = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => (el.localName || el.tagName.split(':').pop()) === 'decisionTable'
  );
  const tableEl =
    allTables.find((t) => {
      const parentId = t.parentElement?.getAttribute('id');
      return t.getAttribute('id') === targetTableId || parentId === targetTableId;
    }) || allTables[0];

  if (!tableEl) {
    throw new Error('No <decisionTable> found in active DMN model.');
  }

  const ns = tableEl.namespaceURI || 'https://www.omg.org/spec/DMN/20191111/MODEL/';
  const prefix = tableEl.prefix || '';
  const tag = (name: string) => (prefix ? `${prefix}:${name}` : name);

  const inputs = Array.from(tableEl.children).filter(
    (el) => (el.localName || el.tagName.split(':').pop()) === 'input'
  );
  const outputs = Array.from(tableEl.children).filter(
    (el) => (el.localName || el.tagName.split(':').pop()) === 'output'
  );

  if (mode === 'replace') {
    const existingRules = Array.from(tableEl.children).filter(
      (el) => (el.localName || el.tagName.split(':').pop()) === 'rule'
    );
    for (const r of existingRules) tableEl.removeChild(r);
  }

  const batchSuffix = makeSecureRuleSuffix();
  rows.forEach((row, idx) => {
    const ruleEl = doc.createElementNS(ns, tag('rule'));
    ruleEl.setAttribute('id', `DecisionRule_csv_${batchSuffix}_${idx + 1}`);

    const descEl = doc.createElementNS(ns, tag('description'));
    descEl.textContent = `Imported CSV tariff: ${row.origin} -> ${row.destination} (${row.carrier}, $${row.baseRateUsd})`;
    ruleEl.appendChild(descEl);

    inputs.forEach((inp, inpIdx) => {
      const inputEntry = doc.createElementNS(ns, tag('inputEntry'));
      inputEntry.setAttribute('id', `UnaryTests_csv_${batchSuffix}_${idx + 1}_${inpIdx}`);
      const exprEl = Array.from(inp.children).find(
        (c) => (c.localName || c.tagName.split(':').pop()) === 'inputExpression'
      );
      const label = `${inp.getAttribute('label') || ''} ${exprEl?.textContent || ''}`;
      const textEl = doc.createElementNS(ns, tag('text'));
      textEl.textContent = mapValueForInput(label, row);
      inputEntry.appendChild(textEl);
      ruleEl.appendChild(inputEntry);
    });

    outputs.forEach((out, outIdx) => {
      const outputEntry = doc.createElementNS(ns, tag('outputEntry'));
      outputEntry.setAttribute('id', `LiteralExpr_csv_${batchSuffix}_${idx + 1}_${outIdx}`);
      const label = `${out.getAttribute('label') || ''} ${out.getAttribute('name') || ''}`;
      const textEl = doc.createElementNS(ns, tag('text'));
      textEl.textContent = mapValueForOutput(label, row);
      outputEntry.appendChild(textEl);
      ruleEl.appendChild(outputEntry);
    });

    tableEl.appendChild(ruleEl);
  });

  const serializer = new XMLSerializer();
  return serializer.serializeToString(doc);
}

interface DmnRateSheetCsvImporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  dmnXml: string;
  onApplyXml: (updatedXml: string, summary: string) => Promise<void> | void;
}

export default function DmnRateSheetCsvImporterModal({
  isOpen,
  onClose,
  dmnXml,
  onApplyXml,
}: DmnRateSheetCsvImporterModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const tables = useMemo(() => parseDmnDecisionTables(dmnXml), [dmnXml]);
  const [selectedTableId, setSelectedTableId] = useState(tables[0]?.id || '');
  const [csvText, setCsvText] = useState(SAMPLE_RATE_SHEET_CSV);
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen && tables.length > 0 && !tables.some((t) => t.id === selectedTableId)) {
      setSelectedTableId(tables[0].id);
    }
  }, [isOpen, tables, selectedTableId]);

  const parsedRows = useMemo(() => parseCsvRows(csvText), [csvText]);

  if (!isOpen) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setError(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_RATE_SHEET_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carrier-rate-sheet-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) {
      setError('No valid CSV rows found. Include a header row and at least one rate row.');
      return;
    }
    setIsApplying(true);
    setError(null);
    try {
      const nextXml = importRowsIntoDmnXml(dmnXml, selectedTableId, parsedRows, mode);
      await onApplyXml(
        nextXml,
        `${mode === 'replace' ? 'Replaced' : 'Appended'} ${parsedRows.length} rate sheet rule(s) in DMN table.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import CSV rows into DMN.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Rate Sheet CSV → DMN Rule Importer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload or paste carrier tariffs to automatically generate DMN decision table rules.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Target Decision Table
              </label>
              <select
                value={selectedTableId}
                onChange={(e) => setSelectedTableId(e.target.value)}
                className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.decisionName} ({t.rules.length} rules)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                Import Mode
              </label>
              <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setMode('append')}
                  className={`flex-1 py-1.5 rounded-md cursor-pointer ${
                    mode === 'append'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Append Rules
                </button>
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className={`flex-1 py-1.5 rounded-md cursor-pointer ${
                    mode === 'replace'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Replace All
                </button>
              </div>
            </div>

            <div className="flex items-end gap-2">
              <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} className="hidden" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Upload CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadSample}
                title="Download sample rate sheet CSV"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* CSV Input */}
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
              CSV Rate Sheet Data ({parsedRows.length} row{parsedRows.length === 1 ? '' : 's'} detected)
            </label>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={5}
              className="w-full text-xs font-mono border border-slate-300 dark:border-slate-700 rounded-lg p-3 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
          </div>

          {/* Preview Table */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Generated DMN Rule Preview
            </div>
            {parsedRows.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-500" />
                Paste or upload valid CSV rows to preview generated rules.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-56">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/40 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Origin</th>
                      <th className="px-3 py-2">Dest</th>
                      <th className="px-3 py-2">Container</th>
                      <th className="px-3 py-2">Priority</th>
                      <th className="px-3 py-2">Carrier</th>
                      <th className="px-3 py-2 text-right">Transit</th>
                      <th className="px-3 py-2 text-right">Base Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {parsedRows.map((r, i) => (
                      <tr key={`${r.origin}-${r.destination}-${i}`} className="text-slate-800 dark:text-slate-200">
                        <td className="px-3 py-2 font-mono">{r.origin}</td>
                        <td className="px-3 py-2 font-mono">{r.destination}</td>
                        <td className="px-3 py-2 font-mono">{r.container}</td>
                        <td className="px-3 py-2">{r.priority}</td>
                        <td className="px-3 py-2 font-semibold">{r.carrier}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.transitDays}d</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">
                          ${r.baseRateUsd.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isApplying || parsedRows.length === 0 || tables.length === 0}
            onClick={() => void handleImport()}
            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {isApplying ? 'Importing...' : `Import ${parsedRows.length} Rule(s) to DMN`}
          </button>
        </div>
      </div>
    </div>
  );
}

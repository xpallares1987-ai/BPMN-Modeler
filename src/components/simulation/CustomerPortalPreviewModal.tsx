import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileCheck2,
  Globe,
  MessageSquare,
  Ship,
  X,
} from 'lucide-react';

interface CustomerPortalPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  quoteRef: string;
  customerName: string;
  tradeLane: string;
  carrier: string;
  equipmentType: string;
  incoterm: string;
  transitDays: number;
  sellTotalFormatted: string;
  validityDays: number;
}

type PortalDecision = 'pending' | 'approved' | 'revision_requested';

const PORTAL_STORAGE_KEY = 'seaflow-portal-approvals-v1';

const MILESTONES = [
  { id: 'booked', label: 'Booking Confirmed', detail: 'Carrier allocation locked', status: 'done', date: 'Dec 18' },
  { id: 'gatein', label: 'Gate-In Origin Terminal', detail: 'Container sealed & weighed', status: 'done', date: 'Dec 21' },
  { id: 'loaded', label: 'Loaded on Vessel', detail: 'On-board B/L issued', status: 'active', date: 'Dec 24' },
  { id: 'transit', label: 'Ocean Transit', detail: 'Live AIS corridor monitoring', status: 'pending', date: 'ETA Jan 19' },
  { id: 'customs', label: 'Import Customs Clearance', detail: 'ENS / entry declaration filed', status: 'pending', date: 'ETA Jan 21' },
  { id: 'delivered', label: 'Final Delivery (POD)', detail: 'Empty return within free time', status: 'pending', date: 'ETA Jan 24' },
];

const DOCUMENTS = [
  { name: 'Commercial Invoice', status: 'Verified' },
  { name: 'Packing List (Gross/Net)', status: 'Verified' },
  { name: 'Ocean Bill of Lading', status: 'Issued' },
  { name: 'Certificate of Origin', status: 'Ready' },
  { name: 'Marine Cargo Insurance', status: 'Pending Sign-Off' },
];

export const CustomerPortalPreviewModal: React.FC<CustomerPortalPreviewModalProps> = ({
  isOpen,
  onClose,
  quoteRef,
  customerName,
  tradeLane,
  carrier,
  equipmentType,
  incoterm,
  transitDays,
  sellTotalFormatted,
  validityDays,
}) => {
  const [activeTab, setActiveTab] = useState<'approval' | 'tracking'>('approval');
  const [decision, setDecision] = useState<PortalDecision>('pending');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
      if (!raw) {
        setDecision('pending');
        setNote('');
        return;
      }
      const map = JSON.parse(raw) as Record<string, { decision: PortalDecision; note: string }>;
      if (map[quoteRef]) {
        setDecision(map[quoteRef].decision);
        setNote(map[quoteRef].note || '');
      } else {
        setDecision('pending');
        setNote('');
      }
    } catch {
      setDecision('pending');
    }
  }, [isOpen, quoteRef]);

  if (!isOpen) return null;

  const persistDecision = (next: PortalDecision) => {
    setDecision(next);
    try {
      const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
      const map = raw ? JSON.parse(raw) : {};
      map[quoteRef] = { decision: next, note, updatedAt: new Date().toISOString() };
      localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(`https://portal.seaflow.local/quotes/${encodeURIComponent(quoteRef)}`).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* White-label Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-900 dark:bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Globe className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Customer Portal Preview · {customerName}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Read-only share view for quote <span className="font-mono font-semibold">{quoteRef}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copied ? <ClipboardCheck className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied' : 'Copy Portal URL'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close customer portal preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-4 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('approval')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'approval'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Quote Approval
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tracking')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'tracking'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Live Shipment Tracking
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'approval' ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Trade Lane</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">{tradeLane}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Carrier / Equip</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">{carrier} · {equipmentType}</div>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">Transit / Term</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">{transitDays}d · {incoterm}</div>
                </div>
                <div className="p-3 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30">
                  <div className="text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">All-In Quote Total</div>
                  <div className="text-lg font-bold font-mono text-sky-700 dark:text-sky-300 mt-0.5 tabular-nums">{sellTotalFormatted}</div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>Customer Decision</span>
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> Valid for {validityDays} days
                  </span>
                </div>

                {decision !== 'pending' && (
                  <div
                    className={`p-3 rounded-lg border text-xs font-semibold ${
                      decision === 'approved'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {decision === 'approved'
                      ? 'Customer approved this quote. Ready to convert to active booking.'
                      : 'Revision requested by customer. Review feedback below.'}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional customer comment or requested sailing window change..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => persistDecision('approved')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => persistDecision('revision_requested')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Request Revision
                  </button>
                  {decision !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => persistDecision('pending')}
                      className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Reset Status
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="md:col-span-2 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Ship className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Door-to-Door Milestone Timeline</span>
                </h3>
                <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
                  {MILESTONES.map((m) => (
                    <div key={m.id} className="relative flex items-start justify-between gap-3">
                      <span
                        className={`absolute -left-6 top-1 w-4 h-4 rounded-full border-2 ${
                          m.status === 'done'
                            ? 'bg-emerald-500 border-emerald-500'
                            : m.status === 'active'
                            ? 'bg-sky-500 border-sky-200 dark:border-sky-800'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{m.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.detail}</div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">{m.date}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Document Checklist</span>
                </h3>
                <div className="space-y-2">
                  {DOCUMENTS.map((doc) => (
                    <div
                      key={doc.name}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">{doc.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                          doc.status === 'Pending Sign-Off'
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        {doc.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

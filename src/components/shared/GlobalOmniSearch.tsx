import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarClock,
  Columns2,
  Compass,
  DollarSign,
  FileCode2,
  FileText,
  FormInput,
  GitBranch,
  Grid,
  Keyboard,
  LayoutDashboard,
  Map,
  Moon,
  PackageCheck,
  Play,
  Scale,
  Search,
  ShieldAlert,
  Ship,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useTheme } from '../../context/ThemeContext';
import {
  listCustomersFromSqlite,
  listFreightQuotesFromSqlite,
  listShipmentsFromSqlite,
  type SqliteCustomerRow,
  type SqliteFreightQuoteRow,
  type SqliteShipmentRow,
} from '../../lib/sqlitePersistence';
import { formatLocalizedCurrency, formatLocalizedDate } from '../../lib/localeFormatter';
import type { FreightExceptionClaim } from '../simulation/FreightExceptionsClaimsPanel';

interface GlobalOmniSearchProps {
  isOpen: boolean;
  onClose: () => void;
  switchTab: (tab: string) => void;
  onOpenSplitPreview?: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  keywords: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export default function GlobalOmniSearch({
  isOpen,
  onClose,
  switchTab,
  onOpenSplitPreview,
}: GlobalOmniSearchProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [quotes, setQuotes] = useState<SqliteFreightQuoteRow[]>([]);
  const [shipments, setShipments] = useState<SqliteShipmentRow[]>([]);
  const [customers, setCustomers] = useState<SqliteCustomerRow[]>([]);
  const [claims, setClaims] = useState<FreightExceptionClaim[]>([]);

  const { theme, toggleTheme } = useTheme();
  const bpmnVersions = useWorkspaceStore((state) => state.bpmnVersions);
  const dmnVersions = useWorkspaceStore((state) => state.dmnVersions);
  const formVersions = useWorkspaceStore((state) => state.formVersions);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }
    let active = true;
    void Promise.all([
      listFreightQuotesFromSqlite(15).catch(() => []),
      listShipmentsFromSqlite(15).catch(() => []),
      listCustomersFromSqlite(15).catch(() => []),
    ]).then(([qRows, sRows, cRows]) => {
      if (!active) return;
      setQuotes(qRows);
      setShipments(sRows);
      setCustomers(cRows);
    });

    try {
      const rawClaims = window.localStorage.getItem('seaflow-exceptions-claims-v1');
      const parsed = rawClaims ? (JSON.parse(rawClaims) as unknown) : [];
      setClaims(Array.isArray(parsed) ? (parsed as FreightExceptionClaim[]).slice(0, 15) : []);
    } catch (err) {
      console.warn('[GlobalOmniSearch] Failed to load claims cache:', err);
      setClaims([]);
    }

    return () => {
      active = false;
    };
  }, [isOpen]);

  const navigateSim = (simView: string, opsSubView?: string) => {
    switchTab('simulation');
    onClose();
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('navigate-simulation-view', {
          detail: { simView, opsSubView },
        })
      );
    }, 60);
  };

  const allItems: PaletteItem[] = useMemo(() => {
    const items: PaletteItem[] = [
      // Primary Workspace Views
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        title: 'Dashboard & Blueprints',
        subtitle: 'Workspace overview, DCSA templates, and quick links',
        keywords: 'home dashboard templates blueprints',
        icon: <LayoutDashboard className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          switchTab('dashboard');
          onClose();
        },
      },
      {
        id: 'nav-bpmn',
        group: 'Navigation',
        title: 'BPMN Process Modeler',
        subtitle: 'Edit ocean export/import workflow diagrams (Alt+1)',
        keywords: 'bpmn workflow process diagram modeler',
        icon: <GitBranch className="w-4 h-4 text-sky-500" />,
        onSelect: () => {
          switchTab('bpmn');
          onClose();
        },
      },
      {
        id: 'nav-dmn',
        group: 'Navigation',
        title: 'DMN Decision Tables',
        subtitle: 'Edit carrier selection and routing FEEL rules (Alt+2)',
        keywords: 'dmn decision table rules feel',
        icon: <FileText className="w-4 h-4 text-emerald-500" />,
        onSelect: () => {
          switchTab('dmn');
          onClose();
        },
      },
      {
        id: 'nav-form',
        group: 'Navigation',
        title: 'Form Builder',
        subtitle: 'Edit booking request and shipment Camunda Forms (Alt+3)',
        keywords: 'form builder json fields ui',
        icon: <FormInput className="w-4 h-4 text-purple-500" />,
        onSelect: () => {
          switchTab('form');
          onClose();
        },
      },
      {
        id: 'nav-insights',
        group: 'Navigation',
        title: 'Insights & Carrier SLA Scorecard',
        subtitle: 'Executive PDF, SQLite analytics, SLA grading, and visual diff',
        keywords: 'insights analytics scorecard sla pdf diff report',
        icon: <Activity className="w-4 h-4 text-indigo-500" />,
        onSelect: () => {
          switchTab('insights');
          onClose();
        },
      },

      // Simulation & Operations Sub-Views
      {
        id: 'sim-runner',
        group: 'Operations & Simulation',
        title: 'Form → DMN → BPMN Simulation Runner',
        subtitle: 'Fill form data, run DMN rules, and step through highlighted BPMN tasks',
        keywords: 'runner simulation step execute form dmn bpmn',
        icon: <Play className="w-4 h-4 text-sky-500" />,
        onSelect: () => navigateSim('runner'),
      },
      {
        id: 'sim-quotes',
        group: 'Operations & Simulation',
        title: 'Freight Quote Builder, FX & Dossier ZIP',
        subtitle: 'Multi-carrier pricing, customers & contract tiers, Incoterms 2020',
        keywords: 'quote builder margin fx currency customer tier incoterm zip pdf',
        icon: <DollarSign className="w-4 h-4 text-indigo-500" />,
        onSelect: () => navigateSim('quotes'),
      },
      {
        id: 'sim-shipments',
        group: 'Operations & Simulation',
        title: 'Active Shipments Pipeline',
        subtitle: 'Track SQLite bookings, VGM/SI cutoffs, and demurrage exposure',
        keywords: 'shipments bookings pipeline tracking demurrage',
        icon: <Ship className="w-4 h-4 text-teal-500" />,
        onSelect: () => navigateSim('ops', 'shipments'),
      },
      {
        id: 'sim-rfq',
        group: 'Operations & Simulation',
        title: 'RFQ & Carrier Tender Bid Matrix',
        subtitle: 'Score multi-lane bids by cost, transit, reliability, and CO₂ with allocation splits',
        keywords: 'rfq tender bid matrix carrier allocation csv lane scoring',
        icon: <Scale className="w-4 h-4 text-indigo-500" />,
        onSelect: () => navigateSim('ops', 'rfq'),
      },
      {
        id: 'sim-schedule',
        group: 'Operations & Simulation',
        title: 'Vessel Schedule & Port Congestion Calendar',
        subtitle: 'Weekly sailing calendar, SI/VGM cutoffs, blank sailings, and berth wait index',
        keywords: 'vessel schedule sailing calendar port congestion berth wait blank',
        icon: <CalendarClock className="w-4 h-4 text-sky-500" />,
        onSelect: () => navigateSim('ops', 'schedule'),
      },
      {
        id: 'sim-cfs',
        group: 'Operations & Simulation',
        title: 'CFS Consolidation & Cutoff Scheduler',
        subtitle: 'Manage LCL container lots, cube/weight limits, and best-fit bay assignment',
        keywords: 'cfs consolidation lcl warehouse cutoff bay scheduler',
        icon: <PackageCheck className="w-4 h-4 text-emerald-500" />,
        onSelect: () => navigateSim('ops', 'cfs'),
      },
      {
        id: 'sim-claims',
        group: 'Operations & Simulation',
        title: 'Exceptions & Cargo Claims Tracker',
        subtitle: 'Manage damage, shortage, customs holds, and carrier recoveries',
        keywords: 'exceptions cargo claims damage delay customs recovery',
        icon: <AlertTriangle className="w-4 h-4 text-rose-500" />,
        onSelect: () => navigateSim('ops', 'claims'),
      },
      {
        id: 'sim-edi-export',
        group: 'Operations & Simulation',
        title: 'EDI & XML Booking Exporter (IFTMBF / IFTMCS)',
        subtitle: 'Generate standards-aligned UN/EDIFACT or XML shipping instructions',
        keywords: 'edi xml edifact iftmbf iftmcs shipping instruction export booking',
        icon: <FileCode2 className="w-4 h-4 text-violet-500" />,
        onSelect: () => {
          navigateSim('ops', 'shipments');
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('open-edi-xml-exporter'));
          }, 120);
        },
      },
      {
        id: 'sim-playbooks',
        group: 'Operations & Simulation',
        title: 'Disruption Playbooks (Suez, Panama, Strikes)',
        subtitle: 'Apply contingency buffers and surcharges directly to active routes',
        keywords: 'disruption playbook suez red sea panama strike blank sailing',
        icon: <ShieldAlert className="w-4 h-4 text-amber-500" />,
        onSelect: () => navigateSim('ops', 'playbooks'),
      },
      {
        id: 'sim-route',
        group: 'Operations & Simulation',
        title: 'Maritime Route Map',
        subtitle: 'Inspect chokepoints, Cape diversions, and lane CO2e intensity',
        keywords: 'route map chokepoint suez panama cape',
        icon: <Compass className="w-4 h-4 text-teal-500" />,
        onSelect: () => navigateSim('ops', 'route'),
      },

      // Quick Actions
      {
        id: 'act-split-preview',
        group: 'Quick Actions',
        title: 'Open Split-Screen Preview (Form ↔ DMN ↔ BPMN)',
        subtitle: 'Inspect cross-layer variable bindings and contract health side-by-side',
        keywords: 'split screen preview link cross layer contract',
        icon: <Columns2 className="w-4 h-4 text-indigo-500" />,
        onSelect: () => {
          onClose();
          onOpenSplitPreview?.();
        },
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        title: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        subtitle: 'Toggle application appearance theme',
        keywords: 'theme dark light mode appearance',
        icon: theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: 'act-tour',
        group: 'Quick Actions',
        title: 'Launch Guided Tour & Sample Scenarios',
        subtitle: 'Walk through the platform or load a realistic freight workspace scenario',
        keywords: 'tour onboarding guide sample scenario demo',
        icon: <Map className="w-4 h-4 text-emerald-500" />,
        onSelect: () => {
          useWorkspaceStore.getState().setHasSeenTour(false);
          onClose();
        },
      },
      {
        id: 'act-snap',
        group: 'Quick Actions',
        title: 'Toggle Snap-to-Grid on BPMN Canvas',
        subtitle: 'Align process elements to 10px grid (Alt+G)',
        keywords: 'snap grid align bpmn',
        icon: <Grid className="w-4 h-4 text-indigo-500" />,
        onSelect: () => {
          useWorkspaceStore.getState().toggleSnapToGrid();
          switchTab('bpmn');
          onClose();
        },
      },
      {
        id: 'act-shortcuts',
        group: 'Quick Actions',
        title: 'Keyboard Shortcuts Reference',
        subtitle: 'View and customize hotkeys (Shift+?)',
        keywords: 'keyboard shortcuts hotkeys help',
        icon: <Keyboard className="w-4 h-4 text-sky-500" />,
        onSelect: () => {
          useWorkspaceStore.getState().setIsShortcutsOpen(true);
          onClose();
        },
      },
    ];

    // Saved SQLite Quotes
    quotes.forEach((q) => {
      items.push({
        id: `quote-${q.id}`,
        group: 'Saved SQLite Quotes',
        title: `${q.quote_ref} — ${q.customer_name}`,
        subtitle: `${q.selected_carrier} · ${q.trade_lane} · ${q.unit_count}× ${q.equipment_type} · ${formatLocalizedCurrency(q.sell_total_usd)}`,
        keywords: `quote ${q.quote_ref} ${q.customer_name} ${q.selected_carrier} ${q.trade_lane}`,
        icon: <DollarSign className="w-4 h-4 text-emerald-500" />,
        onSelect: () => navigateSim('quotes'),
      });
    });

    // Active Shipments
    shipments.forEach((s) => {
      items.push({
        id: `shipment-${s.id}`,
        group: 'Active Shipments',
        title: `${s.booking_ref} — ${s.customer_name}`,
        subtitle: `${s.carrier} · ${s.trade_lane} · ${s.current_stage} · ${s.status}`,
        keywords: `shipment booking ${s.booking_ref} ${s.customer_name} ${s.carrier} ${s.trade_lane}`,
        icon: <Ship className="w-4 h-4 text-teal-500" />,
        onSelect: () => navigateSim('ops', 'shipments'),
      });
    });

    // Customers
    customers.forEach((c) => {
      items.push({
        id: `customer-${c.id}`,
        group: 'Customer Accounts',
        title: `${c.company_name} (${c.customer_code})`,
        subtitle: `${c.contract_tier} tier · ${c.default_incoterm} · ${c.preferred_currency} · ${c.trade_lane_focus || 'Global'}`,
        keywords: `customer account ${c.company_name} ${c.customer_code} ${c.contract_tier} ${c.trade_lane_focus}`,
        icon: <Building2 className="w-4 h-4 text-sky-500" />,
        onSelect: () => navigateSim('quotes'),
      });
    });

    // Exceptions & Cargo Claims
    claims.forEach((clm) => {
      items.push({
        id: `claim-${clm.id}`,
        group: 'Exceptions & Claims',
        title: `${clm.claimRef} — ${clm.category} (${clm.status})`,
        subtitle: `${clm.shipmentRef} · ${clm.carrier} · Claimed ${formatLocalizedCurrency(clm.claimedUsd)}`,
        keywords: `claim exception ${clm.claimRef} ${clm.shipmentRef} ${clm.carrier} ${clm.category} ${clm.status}`,
        icon: <AlertTriangle className="w-4 h-4 text-rose-500" />,
        onSelect: () => navigateSim('ops', 'claims'),
      });
    });

    // Recent Model Snapshots
    [...bpmnVersions.slice(0, 3), ...dmnVersions.slice(0, 2), ...formVersions.slice(0, 2)].forEach(
      (v) => {
        items.push({
          id: `ver-${v.id}`,
          group: 'Recent Model Snapshots',
          title: `${v.type.toUpperCase()}: ${v.description || 'Auto-saved snapshot'}`,
          subtitle: `Saved by ${v.author} on ${formatLocalizedDate(v.timestamp)}`,
          keywords: `snapshot version ${v.type} ${v.description || ''} ${v.author}`,
          icon: <FileText className="w-4 h-4 text-slate-400" />,
          onSelect: () => {
            switchTab(v.type);
            onClose();
          },
        });
      }
    );

    return items;
  }, [bpmnVersions, claims, customers, dmnVersions, formVersions, onClose, onOpenSplitPreview, quotes, shipments, switchTab, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filtered, isOpen, onClose, selectedIndex]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] bg-slate-900/55 dark:bg-black/75 backdrop-blur-xs px-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: -12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: -12 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col"
        >
          <div className="relative flex items-center px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              placeholder="Search quotes, shipments, customers, claims, RFQ, vessels, or models..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-transparent border-none text-sm px-3 text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none"
            />
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close command palette"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-[58vh] overflow-y-auto p-2 space-y-1">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching tools, quotes, or shipments for "{query}".
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group;
                return (
                  <React.Fragment key={item.id}>
                    {showGroupHeader && (
                      <div className="px-2.5 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        {item.group}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.onSelect}
                      className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-slate-900 dark:text-white'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="shrink-0 p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        {item.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>

          <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>↑↓ Navigate · ↵ Select · Esc Close</span>
            <span>
              Shortcut:{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono">
                ⌘/Ctrl + K
              </kbd>
            </span>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

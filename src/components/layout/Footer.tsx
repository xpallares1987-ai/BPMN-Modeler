import React from 'react';
import { useValidation } from '../../context/ValidationContext';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useTranslation } from 'react-i18next';
import { Battery, BatteryCharging, HardDrive, Save, WifiOff, Keyboard, Users } from 'lucide-react';
import { useStorageQuotaMonitor } from '../../hooks/shared/useStorageQuotaMonitor';
import type { CrossTabPresenceState } from '../../hooks/shared/useCrossTabPresence';
import { formatWorkspaceTabLabel } from '../../lib/workspaceCrossTabSync';
import { formatUploadBytes } from '../../lib/uploadSanitizer';

interface FooterProps {
  activeTab?: string;
  crossTabPresence?: CrossTabPresenceState;
}

const DEFAULT_PRESENCE: CrossTabPresenceState = {
  peerCount: 0,
  totalTabs: 1,
  peers: [],
  peerLayerBreakdown: [],
};

export default function Footer({ activeTab = 'dashboard', crossTabPresence = DEFAULT_PRESENCE }: FooterProps) {
  const { validationErrors } = useValidation();
  const lowPowerMode = useWorkspaceStore(state => state.lowPowerMode);
  const setLowPowerMode = useWorkspaceStore(state => state.setLowPowerMode);
  const isAutoSaving = useWorkspaceStore(state => state.isAutoSaving);
  const isOffline = useWorkspaceStore(state => state.isOffline);
  const syncQueue = useWorkspaceStore(state => state.syncQueue);
  const setIsShortcutsOpen = useWorkspaceStore(state => state.setIsShortcutsOpen);
  const openSettingsAt = useWorkspaceStore(state => state.openSettingsAt);
  const quotaMonitor = useStorageQuotaMonitor();
  const { totalTabs, peerCount, peerLayerBreakdown } = crossTabPresence;
  const { t } = useTranslation();

  const currentTabLabel = formatWorkspaceTabLabel(activeTab);
  const presenceSummaryText =
    peerCount > 0
      ? `${totalTabs} browser tabs open • This tab: ${currentTabLabel} • Other tabs: ${peerLayerBreakdown
          .map((item) => (item.count > 1 ? `${item.label} (${item.count})` : item.label))
          .join(', ')}`
      : `1 browser tab open • Active view: ${currentTabLabel}`;

  const hasQuotaReading = quotaMonitor.quotaBytes !== null && quotaMonitor.quotaBytes > 0;
  const isCriticalStorage = hasQuotaReading && quotaMonitor.percentUsed >= 95;
  const isHighStorage = hasQuotaReading && quotaMonitor.isApproachingQuota && !isCriticalStorage;

  const storageButtonTone = isCriticalStorage
    ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
    : isHighStorage
    ? 'bg-orange-500/20 text-orange-400 hover:bg-orange-500/30'
    : 'hover:bg-gray-800 text-gray-400 hover:text-white';

  const storageTooltip =
    hasQuotaReading && quotaMonitor.usageBytes !== null && quotaMonitor.quotaBytes !== null
      ? `Local Storage: ${formatUploadBytes(quotaMonitor.usageBytes)} / ${formatUploadBytes(quotaMonitor.quotaBytes)} (${quotaMonitor.percentUsed}% used) • Click to open Storage & Retention settings`
      : 'Open Storage & Retention settings';

  return (
    <footer className="h-8 bg-gray-900 border-t border-gray-800 flex items-center justify-between px-4 text-[10px] text-gray-400 flex-shrink-0 z-10">
      <div className="flex items-center space-x-4">
        
        <span className="flex items-center">
          {isOffline ? (
            <><WifiOff className="w-3 h-3 text-red-500 mr-1.5" /> <span className="text-red-400">Offline (Queue: {syncQueue})</span></>
          ) : (
            <><span className="w-2 h-2 rounded-full bg-green-500 mr-2"></span> Engine Online</>
          )}
        </span>

        <span>FCL Ocean Transport Module v1.4.2</span>
      </div>
      <div className="flex items-center space-x-3 uppercase tracking-widest">
        {isAutoSaving && (
           <span className="flex items-center text-blue-400 space-x-1 transition-opacity duration-300">
             <Save className={`w-3.5 h-3.5 ${!lowPowerMode ? 'animate-bounce' : ''}`} />
             <span>{t('footer.syncing')}</span>
           </span>
        )}
        <div
          id="footer-cross-tab-presence-indicator"
          className="relative group flex items-center"
          title={presenceSummaryText}
          aria-label={presenceSummaryText}
        >
          <span
            className={`flex items-center space-x-1.5 px-2 py-1 rounded select-none transition-colors cursor-default ${
              peerCount > 0
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Users className={`w-3 h-3 ${peerCount > 0 ? 'text-indigo-400' : 'text-gray-500'}`} />
            <span className="tabular-nums">
              {totalTabs} {totalTabs === 1 ? 'Tab' : 'Tabs'}
            </span>
          </span>

          <div className="absolute bottom-full right-0 mb-2 w-64 bg-gray-900 text-white p-3 rounded-lg shadow-xl border border-gray-700 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 normal-case tracking-normal">
            <div className="flex items-center justify-between border-b border-gray-700 pb-1.5 mb-2">
              <span className="font-bold text-[11px] text-indigo-300">Open Workspace Tabs</span>
              <span className="text-[10px] font-mono text-gray-400">{totalTabs} active</span>
            </div>
            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between text-gray-200">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span>This tab</span>
                </span>
                <span className="font-semibold text-white">{currentTabLabel}</span>
              </div>

              {peerLayerBreakdown.length > 0 ? (
                <div className="pt-1.5 mt-1 border-t border-gray-800 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold">
                    Other Open Tabs
                  </div>
                  {peerLayerBreakdown.map((item) => (
                    <div key={item.tab} className="flex items-center justify-between text-gray-300">
                      <span className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                        {item.count} {item.count === 1 ? 'tab' : 'tabs'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-gray-400 pt-1">
                  No other browser tabs are currently viewing this workspace.
                </p>
              )}
            </div>
          </div>
        </div>
        <span className="text-gray-600">|</span>
        <button
          id="footer-storage-usage-meter"
          type="button"
          onClick={() => openSettingsAt('storage')}
          className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 ${storageButtonTone}`}
          title={storageTooltip}
          aria-label={storageTooltip}
        >
          <HardDrive
            className={`w-3 h-3 ${
              isCriticalStorage
                ? 'text-rose-400'
                : isHighStorage
                ? 'text-orange-400'
                : 'text-emerald-400'
            }`}
          />
          <span className="tabular-nums">
            {hasQuotaReading ? `Storage ${quotaMonitor.percentUsed}%` : 'Storage'}
          </span>
        </button>
        <span className="text-gray-600">|</span>
        <button 
          onClick={() => setLowPowerMode(!lowPowerMode)}
          className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors ${lowPowerMode ? 'bg-amber-500/20 text-amber-500' : 'hover:bg-gray-800 text-gray-400 hover:text-white'}`}
          title="Toggle Low Power Mode (Disables background linting and animations)"
        >
          {lowPowerMode ? <Battery className="w-3.5 h-3.5" /> : <BatteryCharging className="w-3.5 h-3.5" />}
          <span>{lowPowerMode ? t('footer.eco_on') : t('footer.eco_off')}</span>
        </button>
        <span className="text-gray-600">|</span>
        <div className="flex items-center space-x-2 group relative cursor-pointer">
          {validationErrors.length === 0 ? (
            <span className="flex items-center text-green-500">
              <svg className="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
              Valid
            </span>
          ) : (
            <span className="flex items-center text-red-500">
              <svg className="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
              {validationErrors.length} Error{validationErrors.length !== 1 && 's'}
            </span>
          )}
          {validationErrors.length > 0 && (
            <div className="absolute bottom-full right-0 mb-2 w-64 bg-gray-900 text-white p-3 rounded shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 normal-case tracking-normal">
              <h4 className="font-bold text-xs mb-2 border-b border-gray-700 pb-1 text-red-400">Validation Errors:</h4>
              <ul className="list-disc pl-4 text-[11px] space-y-1 text-gray-300">
                {validationErrors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </div>
        <span className="text-gray-600">|</span>
        <button
          onClick={() => setIsShortcutsOpen(true)}
          className="hover:text-white cursor-pointer transition-colors flex items-center gap-1.5 focus:outline-none focus:text-white"
          title="View all Keyboard Shortcuts (Shift+?)"
          aria-label="View all Keyboard Shortcuts"
        >
          <Keyboard className="w-3 h-3 text-blue-400" />
          <span>Hotkeys</span>
          <kbd className="px-1 py-0.5 bg-gray-800 border border-gray-700 rounded text-[9px] font-mono text-gray-300">
            Shift+?
          </kbd>
        </button>
        <span className="text-gray-600">|</span>
        <span className="hover:text-white cursor-pointer transition-colors">BPMN 2.0 Compliant</span>
      </div>
    </footer>
  );
}

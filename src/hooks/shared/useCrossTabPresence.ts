import { useEffect, useMemo, useRef, useState } from 'react';
import {
  broadcastTabPresence,
  formatWorkspaceTabLabel,
  subscribeToTabPresence,
} from '../../lib/workspaceCrossTabSync';
import { useWorkspaceStore } from '../../store/workspaceStore';

export interface CrossTabPeerInfo {
  id: string;
  activeTab: string;
  label: string;
  lastSeen: number;
}

export interface CrossTabLayerPresenceSummary {
  tab: string;
  label: string;
  count: number;
}

export interface CrossTabPresenceState {
  /** Number of OTHER open tabs viewing the same workspace. */
  peerCount: number;
  /** Total open tabs including this tab (minimum 1). */
  totalTabs: number;
  /** Live peer tab list with their currently active view. */
  peers: CrossTabPeerInfo[];
  /** Peer tabs grouped by active layer for concise tooltip display. */
  peerLayerBreakdown: CrossTabLayerPresenceSummary[];
}

interface StoredPeerRecord {
  activeTab: string;
  lastSeen: number;
}

function buildPeerSignature(map: Map<string, StoredPeerRecord>): string {
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, rec]) => `${id}:${rec.activeTab}`)
    .join('|');
}

/**
 * Tracks how many browser tabs currently have this workspace open—and which
 * layer each peer tab is actively viewing—via lightweight BroadcastChannel heartbeats.
 */
export function useCrossTabPresence(activeTab = 'dashboard'): CrossTabPresenceState {
  const lowPowerMode = useWorkspaceStore((state) => state.lowPowerMode);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const peersRef = useRef<Map<string, StoredPeerRecord>>(new Map());
  const lastSignatureRef = useRef<string>('');
  const [peers, setPeers] = useState<CrossTabPeerInfo[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }

    const heartbeatMs = lowPowerMode ? 10_000 : 5_000;
    const staleThresholdMs = lowPowerMode ? 25_000 : 15_000;

    const syncPeersState = () => {
      const nextSig = buildPeerSignature(peersRef.current);
      if (nextSig === lastSignatureRef.current) return;
      lastSignatureRef.current = nextSig;

      const list: CrossTabPeerInfo[] = Array.from(peersRef.current.entries()).map(
        ([id, rec]) => ({
          id,
          activeTab: rec.activeTab,
          label: formatWorkspaceTabLabel(rec.activeTab),
          lastSeen: rec.lastSeen,
        })
      );
      setPeers(list);
    };

    const sweepStalePeers = () => {
      const cutoff = Date.now() - staleThresholdMs;
      let changed = false;
      for (const [id, rec] of peersRef.current.entries()) {
        if (rec.lastSeen < cutoff) {
          peersRef.current.delete(id);
          changed = true;
        }
      }
      if (changed) {
        syncPeersState();
      }
    };

    const unsubscribe = subscribeToTabPresence((message) => {
      if (message.kind === 'presence-bye') {
        if (peersRef.current.delete(message.senderId)) {
          syncPeersState();
        }
        return;
      }

      const prev = peersRef.current.get(message.senderId);
      peersRef.current.set(message.senderId, {
        activeTab: message.activeTab || prev?.activeTab || 'dashboard',
        lastSeen: Date.now(),
      });
      syncPeersState();

      // Reply immediately to newly opened tabs so they discover us and our active layer
      if (message.kind === 'presence-hello') {
        broadcastTabPresence('presence-heartbeat', activeTabRef.current);
      }
    });

    broadcastTabPresence('presence-hello', activeTabRef.current);

    const intervalId = setInterval(() => {
      sweepStalePeers();
      broadcastTabPresence('presence-heartbeat', activeTabRef.current);
    }, heartbeatMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sweepStalePeers();
        broadcastTabPresence('presence-heartbeat', activeTabRef.current);
      }
    };

    const handleUnload = () => {
      broadcastTabPresence('presence-bye', activeTabRef.current);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      broadcastTabPresence('presence-bye', activeTabRef.current);
      unsubscribe();
    };
  }, [lowPowerMode]);

  // Immediately broadcast whenever this tab switches active views so peer tooltips stay live
  useEffect(() => {
    broadcastTabPresence('presence-heartbeat', activeTab);
  }, [activeTab]);

  const peerLayerBreakdown = useMemo<CrossTabLayerPresenceSummary[]>(() => {
    const counts = new Map<string, CrossTabLayerPresenceSummary>();
    for (const peer of peers) {
      const existing = counts.get(peer.activeTab);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(peer.activeTab, {
          tab: peer.activeTab,
          label: peer.label,
          count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [peers]);

  return {
    peerCount: peers.length,
    totalTabs: peers.length + 1,
    peers,
    peerLayerBreakdown,
  };
}

import { useCallback, useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

export function useBpmnOverlays(modelerRef: any, isCommentsOpen: boolean) {
  // Subscribe to comments and task resource assignments to trigger re-renders automatically!
  const allComments = useWorkspaceStore(state => state.comments.bpmn);
  const taskResourceAssignments = useWorkspaceStore(state => state.taskResourceAssignments);
  const logisticsResources = useWorkspaceStore(state => state.logisticsResources);

  const renderOverlays = useCallback(() => {
    if (!modelerRef.current) return;
    try {
      const overlays = modelerRef.current.get('overlays');
      if (!overlays) return;
      
      // Clean up previous badges
      overlays.remove({ type: 'comment-badge' });
      overlays.remove({ type: 'resource-badge' });

      // 1. Comment Badges
      const currentComments = useWorkspaceStore.getState().comments.bpmn || {};
      Object.entries(currentComments).forEach(([elId, comments]) => {
        if (comments && (comments as any).length > 0) {
          try {
            const badge = document.createElement('div');
            badge.className = 'comment-badge animate-in zoom-in spin-in-12 duration-300';
            badge.setAttribute('data-element-id', elId);
            badge.textContent = String((comments as any).length);
            overlays.add(elId, 'comment-badge', {
              position: { bottom: 0, right: 0 },
              html: badge
            });
          } catch (e) {}
        }
      });

      // 2. Resource Allocation Badges (Shipping Assets & Roles with Constraints)
      const currentAssignments = useWorkspaceStore.getState().taskResourceAssignments || {};
      const currentResources = useWorkspaceStore.getState().logisticsResources || [];
      const resourceMap = new Map(currentResources.map(r => [r.id, r]));

      Object.entries(currentAssignments).forEach(([key, assignment]) => {
        if (!key.startsWith('bpmn_') || !assignment.resourceIds || assignment.resourceIds.length === 0) return;
        const taskId = assignment.taskId;
        const assignedRes = assignment.resourceIds.map(id => resourceMap.get(id)).filter(Boolean);
        if (assignedRes.length === 0) return;

        const hasVessel = assignedRes.some(r => r?.assetType === 'vessel');
        const hasContainer = assignedRes.some(r => r?.assetType === 'container');
        const hasHazmat = assignedRes.some(r => r?.hazmatCertified);

        let badgeIcon = '📦';
        let badgeBg = '#10b981'; // emerald
        if (hasVessel) {
          badgeIcon = '🚢';
          badgeBg = '#0284c7'; // ocean blue
        } else if (hasContainer) {
          badgeIcon = '🧊';
          badgeBg = '#0d9488'; // teal
        }

        const primaryName = assignedRes[0]?.name?.split(' - ')[0]?.slice(0, 14) || 'Resource';

        try {
          const pill = document.createElement('div');
          pill.className = 'bpmn-resource-pill animate-in fade-in duration-200';
          pill.setAttribute('data-task-id', taskId);
          pill.title = `Assigned Assets: ${assignedRes.map(r => r?.name || '').join(', ')}`;
          Object.assign(pill.style, {
            background: badgeBg,
            color: 'white',
            fontSize: '10px',
            fontFamily: 'ui-sans-serif, system-ui, sans-serif',
            fontWeight: '600',
            padding: '1.5px 6px',
            borderRadius: '9999px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
            border: '1.5px solid white',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            maxWidth: '140px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            userSelect: 'none',
            transition: 'transform 0.15s ease',
          });

          const iconSpan = document.createElement('span');
          iconSpan.textContent = badgeIcon;
          pill.appendChild(iconSpan);

          const nameSpan = document.createElement('span');
          nameSpan.style.overflow = 'hidden';
          nameSpan.style.textOverflow = 'ellipsis';
          nameSpan.style.whiteSpace = 'nowrap';
          nameSpan.textContent = primaryName;
          pill.appendChild(nameSpan);

          if (assignedRes.length > 1) {
            const countSpan = document.createElement('span');
            countSpan.style.fontSize = '9px';
            countSpan.style.fontWeight = '700';
            countSpan.style.opacity = '0.9';
            countSpan.textContent = `+${assignedRes.length - 1}`;
            pill.appendChild(countSpan);
          }

          if (hasHazmat) {
            const dot = document.createElement('span');
            dot.title = 'Hazmat Certified Asset';
            Object.assign(dot.style, {
              background: '#f59e0b',
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              display: 'inline-block',
              marginLeft: '3px',
            });
            pill.appendChild(dot);
          }

          overlays.add(taskId, 'resource-badge', {
            position: { top: -14, left: 4 },
            html: pill
          });
        } catch (e) {}
      });
    } catch (e) {}
  }, [modelerRef, allComments, taskResourceAssignments, logisticsResources]);

  useEffect(() => {
    renderOverlays();
  }, [renderOverlays]);

  return { renderOverlays };
}

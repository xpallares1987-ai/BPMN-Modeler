import { useEffect } from 'react';
import { TableAnalysisResult, RuleIssue } from '../../lib/dmn/dmnConflictAnalyzer';

interface UseDmnTableVisualWarningsProps {
  containerNode: HTMLElement | null;
  activeView: string;
  tableAnalysis: TableAnalysisResult | null;
  onSelectIssue: (issue: RuleIssue) => void;
}

export function useDmnTableVisualWarnings({
  containerNode,
  activeView,
  tableAnalysis,
  onSelectIssue
}: UseDmnTableVisualWarningsProps) {
  useEffect(() => {
    if (!containerNode || activeView !== 'decisionTable' || !tableAnalysis) {
      // Clean up any injected warning badges
      if (containerNode) {
        containerNode.querySelectorAll('.dmn-rule-warning-indicator').forEach(el => el.remove());
        containerNode.querySelectorAll('.dmn-rule-conflict-row, .dmn-rule-overlap-row, .dmn-rule-shadow-row').forEach(row => {
          row.classList.remove('dmn-rule-conflict-row', 'dmn-rule-overlap-row', 'dmn-rule-shadow-row');
        });
      }
      return;
    }

    const decorateRows = () => {
      const tableContainer = containerNode.querySelector('.dmn-decision-table-container');
      if (!tableContainer) return;

      const rows = Array.from(tableContainer.querySelectorAll('tbody tr'));
      if (!rows.length) return;

      rows.forEach((row, idx) => {
        const ruleNumber = idx + 1; // 1-based
        const status = tableAnalysis.ruleStatusMap[ruleNumber];

        // Clean existing indicator
        const existingBadge = row.querySelector('.dmn-rule-warning-indicator');
        if (existingBadge) existingBadge.remove();

        row.classList.remove('dmn-rule-conflict-row', 'dmn-rule-overlap-row', 'dmn-rule-shadow-row');

        if (!status) return;

        const isConflict = status.severity === 'error' || status.issueTypes.includes('conflict');
        const isShadow = status.issueTypes.includes('shadowed');
        const isOverlap = status.issueTypes.includes('overlap');

        // Apply row class
        if (isConflict) {
          row.classList.add('dmn-rule-conflict-row');
        } else if (isShadow) {
          row.classList.add('dmn-rule-shadow-row');
        } else if (isOverlap) {
          row.classList.add('dmn-rule-overlap-row');
        }

        // Find index cell (.rule-index or first cell)
        const indexCell = row.querySelector('.rule-index') || row.firstElementChild;
        if (!indexCell) return;

        // Ensure relative positioning
        if (window.getComputedStyle(indexCell).position === 'static') {
          (indexCell as HTMLElement).style.position = 'relative';
        }

        // Create interactive warning indicator badge
        const badge = document.createElement('button');
        badge.className = 'dmn-rule-warning-indicator';
        badge.setAttribute('type', 'button');
        badge.setAttribute('title', `${status.issues[0]?.title || 'Rule Warning'} - Click for automated resolution`);
        badge.setAttribute('aria-label', status.issues[0]?.title || 'Rule Warning');

        // Badge styling
        const bgColor = isConflict ? '#e11d48' : isShadow ? '#9333ea' : '#d97706';
        const pulseColor = isConflict ? 'rgba(225, 29, 72, 0.4)' : 'rgba(217, 119, 6, 0.4)';
        
        badge.style.cssText = `
          display: inline-flex;
          align-items: center;
          justify-content: center;
          position: absolute;
          top: 2px;
          right: 2px;
          width: 15px;
          height: 15px;
          border-radius: 50%;
          background: ${bgColor};
          color: #ffffff;
          font-size: 10px;
          font-weight: bold;
          line-height: 1;
          cursor: pointer;
          border: 1.5px solid #ffffff;
          box-shadow: 0 0 0 2px ${pulseColor};
          z-index: 15;
          transition: transform 0.15s ease;
        `;

        badge.innerHTML = '!';

        badge.onmouseenter = () => {
          badge.style.transform = 'scale(1.25)';
        };
        badge.onmouseleave = () => {
          badge.style.transform = 'scale(1)';
        };

        badge.onclick = (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (status.issues.length > 0) {
            onSelectIssue(status.issues[0]);
          }
        };

        indexCell.appendChild(badge);
      });
    };

    // Initial pass and debounced observer
    const timer = setTimeout(decorateRows, 150);

    const observer = new MutationObserver(() => {
      decorateRows();
    });

    observer.observe(containerNode, {
      childList: true,
      subtree: true
    });

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      if (containerNode) {
        containerNode.querySelectorAll('.dmn-rule-warning-indicator').forEach(el => el.remove());
        containerNode.querySelectorAll('.dmn-rule-conflict-row, .dmn-rule-overlap-row, .dmn-rule-shadow-row').forEach(row => {
          row.classList.remove('dmn-rule-conflict-row', 'dmn-rule-overlap-row', 'dmn-rule-shadow-row');
        });
      }
    };
  }, [containerNode, activeView, tableAnalysis, onSelectIssue]);
}

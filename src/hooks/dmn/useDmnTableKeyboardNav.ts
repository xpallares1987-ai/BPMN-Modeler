import { useEffect } from 'react';

export interface UseDmnTableKeyboardNavProps {
  containerNode: HTMLElement | null;
  activeView: string;
  modeler: any;
  canEdit?: boolean;
}

/**
 * Helper to test if cursor is at the very beginning of an editable element
 */
function isCursorAtStart(editable: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return true;
  const range = selection.getRangeAt(0);
  if (!range.collapsed) return false;
  try {
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(editable);
    preCaretRange.setEnd(range.startContainer, range.startOffset);
    return preCaretRange.toString().length === 0;
  } catch (err) {
    return true;
  }
}

/**
 * Helper to test if cursor is at the very end of an editable element
 */
function isCursorAtEnd(editable: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return true;
  const range = selection.getRangeAt(0);
  if (!range.collapsed) return false;
  try {
    const postCaretRange = range.cloneRange();
    postCaretRange.selectNodeContents(editable);
    postCaretRange.setStart(range.endContainer, range.endOffset);
    return postCaretRange.toString().length === 0;
  } catch (err) {
    return true;
  }
}

/**
 * Hook to provide spreadsheet-like keyboard navigation in the active dmn-js Decision Table:
 * - Arrow keys (↑, ↓, ←, →) to move between cells
 * - Enter to enter edit mode (or commit & advance to row below)
 * - Tab to jump to the next column (wraps to next row, adds new rule if at the end)
 * - Shift+Tab to jump to the previous column
 * - Escape to exit text editing and remain in cell navigation mode
 */
export function useDmnTableKeyboardNav({
  containerNode,
  activeView,
  modeler,
  canEdit = true
}: UseDmnTableKeyboardNavProps) {
  useEffect(() => {
    if (!containerNode || activeView !== 'decisionTable') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle keys within the decision table container
      const tableContainer = containerNode.querySelector('.dmn-decision-table-container, .tjs-table');
      if (!tableContainer) return;

      const target = e.target as HTMLElement | null;
      if (!target || !tableContainer.contains(target)) {
        // Also check if activeElement is inside table
        if (!document.activeElement || !tableContainer.contains(document.activeElement)) {
          return;
        }
      }

      // Identify currently focused or selected cell
      const activeEl = (target && tableContainer.contains(target)) ? target : document.activeElement as HTMLElement;
      let currentTd: HTMLTableCellElement | null = activeEl.closest('td.input-cell, td.output-cell');
      
      if (!currentTd) {
        // Check for .dmn-cell-nav-selected or .selected
        currentTd = tableContainer.querySelector('td.dmn-cell-nav-selected, td.selected.input-cell, td.selected.output-cell, td.focussed.input-cell, td.focussed.output-cell');
      }

      if (!currentTd) return;

      const currentTr = currentTd.closest('tr');
      if (!currentTr) return;

      const tbody = tableContainer.querySelector('tbody');
      if (!tbody) return;

      const allRows = Array.from(tbody.querySelectorAll('tr')).filter(tr => 
        tr.querySelectorAll('td.input-cell, td.output-cell').length > 0
      );
      const rowIndex = allRows.indexOf(currentTr);
      if (rowIndex === -1) return;

      const rowCells = Array.from(currentTr.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
      const colIndex = rowCells.indexOf(currentTd);
      if (colIndex === -1) return;

      const currentEditable = currentTd.matches('[contenteditable="true"]')
        ? currentTd
        : currentTd.querySelector<HTMLElement>('[contenteditable="true"]');
      
      const isEditingText = currentEditable && document.activeElement === currentEditable;
      const isNavSelected = currentTd.classList.contains('dmn-cell-nav-selected');

      // Helper to activate target cell
      const activateCell = (
        targetCell: HTMLTableCellElement, 
        mode: 'edit' | 'nav' | 'select-all' = 'edit'
      ) => {
        // Clear previous nav indicators
        tableContainer.querySelectorAll('.dmn-cell-nav-selected').forEach(el => el.classList.remove('dmn-cell-nav-selected'));

        const targetEditable = targetCell.matches('[contenteditable="true"]')
          ? targetCell
          : targetCell.querySelector<HTMLElement>('[contenteditable="true"]');

        const activeViewer = modeler?.getActiveViewer?.();
        const eventBus = activeViewer?.get?.('eventBus', false);
        const cellSelection = activeViewer?.get?.('cellSelection', false);
        const elementId = targetCell.getAttribute('data-element-id');

        if (cellSelection && elementId) {
          try {
            eventBus?.fire('cell.click', { target: targetCell });
          } catch (err) {}
        }

        targetCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });

        if (mode === 'nav') {
          targetCell.classList.add('dmn-cell-nav-selected');
          if (!targetCell.hasAttribute('tabindex')) {
            targetCell.setAttribute('tabindex', '-1');
          }
          targetCell.focus();
        } else if (targetEditable) {
          targetEditable.focus();
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            if (mode === 'select-all') {
              range.selectNodeContents(targetEditable);
            } else {
              range.selectNodeContents(targetEditable);
              range.collapse(false); // place cursor at end
            }
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      };

      // Helper to trigger adding a new rule
      const addNewRuleAndFocus = (targetColIndex = 0) => {
        if (!canEdit) return;
        const activeViewer = modeler?.getActiveViewer?.();
        const editorActions = activeViewer?.get?.('editorActions', false);
        const modeling = activeViewer?.get?.('modeling', false);

        if (editorActions) {
          editorActions.trigger('addRule');
        } else if (modeling) {
          modeling.addRow({ type: 'dmn:DecisionRule' });
        } else {
          const addBtn = tableContainer.querySelector<HTMLButtonElement>('tfoot .add-rule button, .action-icon.add-rule');
          addBtn?.click();
        }

        // Wait for DOM update
        setTimeout(() => {
          const updatedTbody = tableContainer.querySelector('tbody');
          if (!updatedTbody) return;
          const updatedRows = Array.from(updatedTbody.querySelectorAll('tr')).filter(tr => 
            tr.querySelectorAll('td.input-cell, td.output-cell').length > 0
          );
          const newRow = updatedRows[updatedRows.length - 1];
          if (newRow) {
            const newCells = Array.from(newRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            const targetCell = newCells[Math.min(targetColIndex, newCells.length - 1)] || newCells[0];
            if (targetCell) {
              activateCell(targetCell, 'edit');
            }
          }
        }, 120);
      };

      // ==========================================
      // KEYBOARD ACTIONS
      // ==========================================

      // 1. ESCAPE: Exit edit mode back to cell navigation mode
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        activateCell(currentTd, 'nav');
        return;
      }

      // 2. TAB: Next column (wraps to next row, adds rule at end)
      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();

        if (e.shiftKey) {
          // Shift + Tab: Previous column
          if (colIndex > 0) {
            activateCell(rowCells[colIndex - 1], 'select-all');
          } else if (rowIndex > 0) {
            const prevRow = allRows[rowIndex - 1];
            const prevCells = Array.from(prevRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            if (prevCells.length > 0) {
              activateCell(prevCells[prevCells.length - 1], 'select-all');
            }
          }
        } else {
          // Tab: Next column
          if (colIndex < rowCells.length - 1) {
            activateCell(rowCells[colIndex + 1], 'select-all');
          } else if (rowIndex < allRows.length - 1) {
            const nextRow = allRows[rowIndex + 1];
            const nextCells = Array.from(nextRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            if (nextCells.length > 0) {
              activateCell(nextCells[0], 'select-all');
            }
          } else {
            // Very last cell of the table! Automatically add a new rule
            addNewRuleAndFocus(0);
          }
        }
        return;
      }

      // 3. ENTER: Edit cell OR move to next row
      if (e.key === 'Enter') {
        // If holding Alt/Ctrl, allow newline if multiline is desired
        if (e.altKey || e.ctrlKey || e.metaKey) return;

        e.preventDefault();
        e.stopPropagation();

        if (e.shiftKey) {
          // Shift + Enter: Move to cell above
          if (rowIndex > 0) {
            const prevRow = allRows[rowIndex - 1];
            const prevCells = Array.from(prevRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            const targetCell = prevCells[Math.min(colIndex, prevCells.length - 1)];
            if (targetCell) activateCell(targetCell, isEditingText ? 'edit' : 'nav');
          }
        } else {
          // Plain Enter:
          if (isNavSelected) {
            // Enter edit mode on current cell
            activateCell(currentTd, 'edit');
          } else {
            // Move down to next row
            if (rowIndex < allRows.length - 1) {
              const nextRow = allRows[rowIndex + 1];
              const nextCells = Array.from(nextRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
              const targetCell = nextCells[Math.min(colIndex, nextCells.length - 1)];
              if (targetCell) activateCell(targetCell, 'edit');
            } else {
              // At bottom: Add new rule and move down
              addNewRuleAndFocus(colIndex);
            }
          }
        }
        return;
      }

      // 4. ARROW UP: Move to cell above in same column
      if (e.key === 'ArrowUp') {
        // If editing text, only navigate if not multiline or Alt is held
        if (isEditingText && !e.altKey) {
          // Allow default if user is traversing multi-line expression
          const text = currentEditable?.textContent || '';
          if (text.includes('\n')) return;
        }
        e.preventDefault();
        e.stopPropagation();

        if (rowIndex > 0) {
          const prevRow = allRows[rowIndex - 1];
          const prevCells = Array.from(prevRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
          const targetCell = prevCells[Math.min(colIndex, prevCells.length - 1)];
          if (targetCell) activateCell(targetCell, isNavSelected ? 'nav' : 'edit');
        }
        return;
      }

      // 5. ARROW DOWN: Move to cell below in same column
      if (e.key === 'ArrowDown') {
        if (isEditingText && !e.altKey) {
          const text = currentEditable?.textContent || '';
          if (text.includes('\n')) return;
        }
        e.preventDefault();
        e.stopPropagation();

        if (rowIndex < allRows.length - 1) {
          const nextRow = allRows[rowIndex + 1];
          const nextCells = Array.from(nextRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
          const targetCell = nextCells[Math.min(colIndex, nextCells.length - 1)];
          if (targetCell) activateCell(targetCell, isNavSelected ? 'nav' : 'edit');
        }
        return;
      }

      // 6. ARROW LEFT: Move to previous cell
      if (e.key === 'ArrowLeft') {
        const canMoveLeft = isNavSelected || e.altKey || (currentEditable && isCursorAtStart(currentEditable));
        if (canMoveLeft) {
          e.preventDefault();
          e.stopPropagation();
          if (colIndex > 0) {
            activateCell(rowCells[colIndex - 1], isNavSelected ? 'nav' : 'edit');
          } else if (rowIndex > 0) {
            const prevRow = allRows[rowIndex - 1];
            const prevCells = Array.from(prevRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            if (prevCells.length > 0) {
              activateCell(prevCells[prevCells.length - 1], isNavSelected ? 'nav' : 'edit');
            }
          }
        }
        return;
      }

      // 7. ARROW RIGHT: Move to next cell
      if (e.key === 'ArrowRight') {
        const canMoveRight = isNavSelected || e.altKey || (currentEditable && isCursorAtEnd(currentEditable));
        if (canMoveRight) {
          e.preventDefault();
          e.stopPropagation();
          if (colIndex < rowCells.length - 1) {
            activateCell(rowCells[colIndex + 1], isNavSelected ? 'nav' : 'edit');
          } else if (rowIndex < allRows.length - 1) {
            const nextRow = allRows[rowIndex + 1];
            const nextCells = Array.from(nextRow.querySelectorAll<HTMLTableCellElement>('td.input-cell, td.output-cell'));
            if (nextCells.length > 0) {
              activateCell(nextCells[0], isNavSelected ? 'nav' : 'edit');
            }
          }
        }
        return;
      }

      // 8. In Navigation mode, pressing alphanumeric keys or Backspace/Delete begins editing
      if (isNavSelected && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        // Transition directly to edit mode with the typed character
        activateCell(currentTd, 'edit');
      }
    };

    // Listen in capture phase to reliably intercept Tab and Arrow keys before dmn-js or browser defaults
    containerNode.addEventListener('keydown', handleKeyDown, true);

    // Clicking anywhere in the table cancels navigation-only outline
    const handleCellClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.classList.contains('dmn-cell-nav-selected')) {
        containerNode.querySelectorAll('.dmn-cell-nav-selected').forEach(el => el.classList.remove('dmn-cell-nav-selected'));
      }
    };
    containerNode.addEventListener('click', handleCellClick);

    return () => {
      containerNode.removeEventListener('keydown', handleKeyDown, true);
      containerNode.removeEventListener('click', handleCellClick);
    };
  }, [containerNode, activeView, modeler, canEdit]);
}

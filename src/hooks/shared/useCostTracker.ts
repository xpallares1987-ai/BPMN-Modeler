import { useState, useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { db } from '../../lib/db';
import { EXAMPLES } from '../../data/schemas';

export function useCostTracker(modelerRef: any) {
  const [totalCost, setTotalCost] = useState<number>(0);
  const [costBreakdown, setCostBreakdown] = useState<Array<{ name: string; cost: number; source: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  
  const dmnVersions = useWorkspaceStore(state => state.dmnVersions);

  useEffect(() => {
    let costDict = new Map<string, number>();

    const loadDmnCosts = async () => {
      setIsLoading(true);
      try {
        const dict = new Map<string, number>();
        // Process latest version of each unique DMN file conceptually, 
        // but here we just grab the top 5 recent DMNs to build a dictionary.
        const recentDmns = dmnVersions.slice(0, 5);
        
        // Also inject the hardcoded cost dictionary if available
        const fallback = EXAMPLES.dmn.find(t => t.id === 'activity-cost-dictionary');
        if (fallback) {
           recentDmns.push({ id: 'fallback', data: fallback.data } as any);
        }
        
        for (const dmn of recentDmns) {
          const payload = dmn.id === 'fallback' ? dmn : await db.payloads.get(dmn.id);
          if (payload && payload.data) {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(payload.data, 'text/xml');
            
            // Try to find rules mapping string -> number
            const rules = xmlDoc.querySelectorAll('rule');
            rules.forEach(rule => {
              const inputs = rule.querySelectorAll('inputEntry text');
              const outputs = rule.querySelectorAll('outputEntry text');
              
              if (inputs.length > 0 && outputs.length > 0) {
                // Heuristic: check if any output is purely a number
                for (let i = 0; i < outputs.length; i++) {
                  const outText = outputs[i].textContent || '';
                  const numValue = parseFloat(outText);
                  if (!isNaN(numValue) && outText.trim() === numValue.toString()) {
                    // Match found. Now get the input string (remove quotes)
                    const inText = (inputs[0].textContent || '').replace(/"/g, '').trim();
                    if (inText && inText !== '-') {
                      dict.set(inText.toLowerCase(), numValue);
                    }
                  }
                }
              }
            });
          }
        }
        costDict = dict;
      } catch (e) {
        console.error('Failed to parse DMNs for cost data', e);
      } finally {
        setIsLoading(false);
        calculateCost();
      }
    };

    const calculateCost = () => {
      if (!modelerRef.current) return;
      try {
        const registry = modelerRef.current.get('elementRegistry');
        if (!registry) return;
        
        const tasks = registry.filter((e: any) => e.type.includes('Task'));
        let sum = 0;
        const breakdown: Array<{name: string; cost: number; source: string}> = [];
        
        tasks.forEach((t: any) => {
          const name = (t.businessObject.name || '').trim();
          if (name) {
            const lowerName = name.toLowerCase();
            let taskCost = 0;
            let source = 'Default Baseline';
            
            // Check DMN dictionary first
            if (costDict.has(lowerName)) {
              taskCost = costDict.get(lowerName)!;
              source = 'DMN Linked';
            } else {
              // Fallbacks or default estimations based on keyword
              if (lowerName.includes('customs')) taskCost = 150;
              else if (lowerName.includes('loading') || lowerName.includes('unloading')) taskCost = 200;
              else if (lowerName.includes('freight') || lowerName.includes('carriage')) taskCost = 1200;
              else if (lowerName.includes('packaging')) taskCost = 100;
              else if (lowerName.includes('insurance')) taskCost = 450;
              else taskCost = 50; // generic task
            }
            
            sum += taskCost;
            breakdown.push({ name, cost: taskCost, source });
          }
        });
        
        setTotalCost(sum);
        setCostBreakdown(breakdown);
      } catch (e) {
        // Modeler not ready or destroyed
      }
    };

    loadDmnCosts();

    if (modelerRef.current) {
      const eventBus = modelerRef.current.get('eventBus');
      eventBus.on('commandStack.changed', calculateCost);
      eventBus.on('elements.changed', calculateCost);
      
      return () => {
        eventBus.off('commandStack.changed', calculateCost);
        eventBus.off('elements.changed', calculateCost);
      };
    }
  }, [modelerRef, dmnVersions]);

  return { totalCost, costBreakdown, isLoading };
}

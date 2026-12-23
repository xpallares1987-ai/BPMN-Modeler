import { diff } from 'bpmn-js-differ';
import { BpmnModdle } from 'bpmn-moddle';
import { XMLParser } from 'fast-xml-parser';

self.onmessage = async (e) => {
  const { type, payload, id } = e.data;
  
  try {
    if (type === 'SUMMARY') {
      const { currentXml } = payload;
      
      const parser = new XMLParser({ ignoreAttributes: false, preserveOrder: false });
      const jsonObj = parser.parse(currentXml);
      
      let taskCount = 0;
      let subProcessCount = 0;
      let subProcessElementsCount = 0;
      const typeCounts: Record<string, number> = {};
      
      const traverse = (obj: any) => {
        if (!obj || typeof obj !== 'object') return;
        
        for (const key in obj) {
          if (key.startsWith('bpmn:')) {
            const type = key.replace('bpmn:', '');
            
            // It could be an array of elements or a single element
            const elements = Array.isArray(obj[key]) ? obj[key] : [obj[key]];
            
            elements.forEach((el: any) => {
               typeCounts[type] = (typeCounts[type] || 0) + 1;
               if (type.includes('Task')) taskCount++;
               if (type === 'SubProcess') {
                 subProcessCount++;
                 // count elements inside
                 if (el && typeof el === 'object') {
                    for (const subKey in el) {
                       if (subKey.startsWith('bpmn:')) {
                          const subElements = Array.isArray(el[subKey]) ? el[subKey] : [el[subKey]];
                          subProcessElementsCount += subElements.length;
                       }
                    }
                 }
               }
               traverse(el);
            });
          } else {
            traverse(obj[key]);
          }
        }
      };
      
      traverse(jsonObj);
      
      const excludeTypes = ['Definitions', 'Process', 'Collaboration', 'Participant', 'LaneSet', 'Lane'];
      const sortedTypes = Object.entries(typeCounts)
        .filter(([name]) => !excludeTypes.includes(name))
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      const avgComplexity = subProcessCount > 0 ? parseFloat((subProcessElementsCount / subProcessCount).toFixed(1)) : 0;
      
      self.postMessage({
        id,
        result: {
          totalTasks: taskCount,
          subProcessAvgComplexity: avgComplexity,
          elementTypes: sortedTypes
        }
      });
      
    } else if (type === 'COMPARE') {
      const { currentXml, deployedXml } = payload;
      const moddle = new BpmnModdle();
      const { rootElement: defA } = await moddle.fromXML(deployedXml);
      const { rootElement: defB } = await moddle.fromXML(currentXml);
      const changes = diff(defA, defB);
      
      const mapDetails = (obj: any) => Object.values(obj || {}).map((el: any) => ({ 
        id: el?.id || 'unknown', 
        name: el?.name || el?.id || 'Unnamed Element', 
        type: el?.$type?.replace('bpmn:', '') || 'Element' 
      }));

      self.postMessage({
        id,
        result: {
          added: Object.keys(changes._added || {}),
          removed: Object.keys(changes._removed || {}),
          changed: Object.keys(changes._changed || {}),
          layoutChanged: Object.keys(changes._layoutChanged || {}),
          
          addedDetails: mapDetails(changes._added),
          removedDetails: mapDetails(changes._removed),
          changedDetails: mapDetails(changes._changed)
        }
      });
    }
  } catch (err: any) {
    self.postMessage({ id, error: err.message });
  }
};

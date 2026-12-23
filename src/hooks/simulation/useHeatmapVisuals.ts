import { useEffect } from 'react';

export function useHeatmapVisuals(
  viewerRef: React.RefObject<any>,
  showHeatmap: boolean,
  bottleneckEvents: { task: string; severity: string }[],
  isSimulating: boolean,
  currentStep: number
) {
  useEffect(() => {
    if (!viewerRef.current) return;
    try {
      const canvas = viewerRef.current.get('canvas');
      const elementRegistry = viewerRef.current.get('elementRegistry');
      
      if (showHeatmap && elementRegistry && canvas) {
        // Clear previous heatmap markers
        elementRegistry.getAll().forEach((el: any) => {
          canvas.removeMarker(el.id, 'highlight-heatmap-red');
          canvas.removeMarker(el.id, 'highlight-heatmap-yellow');
          canvas.removeMarker(el.id, 'highlight-heatmap-green');
        });

        elementRegistry.getAll().forEach((el: any) => {
          if (el.type === 'bpmn:Task' || el.type === 'bpmn:UserTask' || el.type === 'bpmn:ServiceTask') {
            const taskName = el.businessObject?.name;
            
            let severity = 'low';
            const bottleneck = bottleneckEvents.find(b => b.task === taskName);
            if (bottleneck) {
               severity = bottleneck.severity.toLowerCase();
            }
            
            if (severity === 'critical') {
              canvas.addMarker(el.id, 'highlight-heatmap-red');
            } else if (severity === 'warning' || severity === 'moderate') {
              canvas.addMarker(el.id, 'highlight-heatmap-yellow');
            } else {
              canvas.addMarker(el.id, 'highlight-heatmap-green');
            }
          }
        });
      } else if (!showHeatmap && elementRegistry && canvas) {
        elementRegistry.getAll().forEach((el: any) => {
          canvas.removeMarker(el.id, 'highlight-heatmap-red');
          canvas.removeMarker(el.id, 'highlight-heatmap-yellow');
          canvas.removeMarker(el.id, 'highlight-heatmap-green');
        });
      }
    } catch(e) {}
  }, [showHeatmap, bottleneckEvents, isSimulating, currentStep]);
}

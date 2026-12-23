import React, { useEffect, useRef } from 'react';
import BpmnViewer from 'bpmn-js/lib/NavigatedViewer';
import { safeApplyCanvasViewport } from '../../lib/viewportUtils';

interface Props {
  xml: string;
  mainModeler: any;
  onAccept: () => void;
  onReject: () => void;
}

export default function GhostBpmnViewer({ xml, mainModeler, onAccept, onReject }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  useEffect(() => {
    if (!containerRef.current || !mainModeler) return;

    viewerRef.current = new BpmnViewer({ container: containerRef.current });

    const load = async () => {
      try {
        await viewerRef.current.importXML(xml);
        
        // Sync viewbox
        const syncViewbox = () => {
          try {
            const mainCanvas = mainModeler.get('canvas');
            const ghostCanvas = viewerRef.current.get('canvas');
            safeApplyCanvasViewport(ghostCanvas, { viewbox: mainCanvas.viewbox() });
          } catch(e) {}
        };
        
        syncViewbox();
        mainModeler.on('canvas.viewbox.changed', syncViewbox);
        
        // Cleanup event listener
        return () => {
          mainModeler.off('canvas.viewbox.changed', syncViewbox);
        };
      } catch (e) {
        console.error('Failed to load ghost XML', e);
      }
    };
    
    let cleanupFunc: any;
    load().then(fn => { cleanupFunc = fn; });

    return () => {
      if (cleanupFunc) cleanupFunc();
      if (viewerRef.current) viewerRef.current.destroy();
    };
  }, [xml, mainModeler]);

  return (
    <>
      <div 
        ref={containerRef} 
        className="absolute inset-0 z-10 pointer-events-none opacity-40 bg-white/50 transition-opacity"
        style={{ filter: 'hue-rotate(90deg) drop-shadow(0 0 10px rgba(0,255,0,0.5))' }}
      />
      <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-20 flex items-center gap-3 bg-white px-6 py-3 rounded-full shadow-2xl border border-gray-200 animate-in slide-in-from-top-10">
        <span className="text-sm font-bold text-gray-700">Previewing Auto-Layout</span>
        <div className="w-px h-5 bg-gray-300 mx-1"></div>
        <button 
          onClick={onReject}
          className="px-4 py-1.5 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-full transition-colors"
        >
          Reject
        </button>
        <button 
          onClick={onAccept}
          className="px-4 py-1.5 text-xs font-bold text-white bg-green-500 hover:bg-green-600 shadow hover:shadow-md rounded-full transition-all"
        >
          Apply Layout
        </button>
      </div>
    </>
  );
}

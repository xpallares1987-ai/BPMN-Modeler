import { useEffect } from 'react';
import { useWorkspaceStore } from '../../store/workspaceStore';

export function useDiagramThumbnail(modelerRef: any, type: 'bpmn' | 'dmn' | 'form') {
  const setThumbnailUrl = useWorkspaceStore(state => state.setThumbnailUrl);
  
  useEffect(() => {
    if (!modelerRef.current || type === 'form') return;
    
    // For DMN we might need activeViewer, for BPMN just modelerRef.current
    const getModeler = () => {
      if (type === 'dmn') {
        const viewer = modelerRef.current.getActiveViewer();
        if (viewer && viewer.saveSVG) return viewer;
        return null;
      }
      return modelerRef.current;
    };

    const eventBus = getModeler()?.get('eventBus');
    if (!eventBus) return;
    
    let debounceTimer: any;
    
    const generateThumbnail = async () => {
      try {
        const modeler = getModeler();
        if (!modeler || !modeler.saveSVG) return;
        
        const { svg } = await modeler.saveSVG({ format: true });
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        
        const img = new Image();
        const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        
        img.onload = () => {
          const maxWidth = 300;
          const maxHeight = 200;
          let width = img.width || 800;
          let height = img.height || 600;
          
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = width * ratio;
            height = height * ratio;
          }
          
          // Fallback if width/height is still 0
          if (width === 0 || height === 0) {
            width = 300;
            height = 200;
          }

          canvas.width = width;
          canvas.height = height;
          
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, width, height);
          
          const dataUrl = canvas.toDataURL('image/png', 0.8);
          setThumbnailUrl(dataUrl);
          
          URL.revokeObjectURL(url);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
        };
        img.src = url;
      } catch (e) {
        console.warn('Failed to generate thumbnail', e);
      }
    };
    
    const debouncedGenerate = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(generateThumbnail, 1500);
    };

    eventBus.on('elements.changed', debouncedGenerate);
    eventBus.on('import.done', debouncedGenerate);
    eventBus.on('commandStack.changed', debouncedGenerate);
    
    if (type === 'dmn') {
       modelerRef.current.on('views.changed', debouncedGenerate);
    }

    debouncedGenerate();

    return () => {
      clearTimeout(debounceTimer);
      eventBus.off('elements.changed', debouncedGenerate);
      eventBus.off('import.done', debouncedGenerate);
      eventBus.off('commandStack.changed', debouncedGenerate);
      if (type === 'dmn' && typeof modelerRef.current?.off === 'function') {
         modelerRef.current.off('views.changed', debouncedGenerate);
      }
    };
  }, [modelerRef, type, setThumbnailUrl]);
}

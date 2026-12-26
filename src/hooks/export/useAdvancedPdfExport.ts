import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import * as htmlToImage from 'html-to-image';

export function useAdvancedPdfExport(modelerRef: any, containerNode: HTMLDivElement | null, userName: string) {
  const exportPDF = async (comments: any, validationErrors: any[]) => {
    try {
      if (!containerNode || !modelerRef.current) return;
      
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      pdf.setFontSize(18);
      pdf.setTextColor(40, 40, 40);
      pdf.text('Comprehensive Logistics Report', 14, 15);
      
      pdf.setFontSize(10);
      pdf.setTextColor(100);
      pdf.text(`Generated on ${new Date().toLocaleString()} | Active User: ${userName}`, 14, 22);

      // Hide overlays temporarily for clean diagram export
      const overlays = containerNode.querySelectorAll('.djs-overlay-container');
      overlays.forEach((el: any) => (el.style.display = 'none'));

      const canvasEl = (containerNode.querySelector('.bjs-container') || containerNode.querySelector('.dmn-decision-table-container') || containerNode.querySelector('.dmn-drd-container') || containerNode.querySelector('.fjs-container') || containerNode) as HTMLElement;
      if (canvasEl) {
        const imgData = await htmlToImage.toPng(canvasEl, {
          backgroundColor: '#ffffff',
          pixelRatio: 2
        });
        
        const img = new Image();
        img.src = imgData;
        await new Promise(resolve => img.onload = resolve);
        
        const imgWidth = 269; 
        const imgHeight = (img.height * imgWidth) / img.width; 
        pdf.addImage(imgData, 'PNG', 14, 30, imgWidth, Math.min(imgHeight, 160));
      }
      
      // Restore overlays
      overlays.forEach((el: any) => (el.style.display = ''));

      // Page 2: Compliance Violations
      pdf.addPage();
      pdf.setFontSize(16);
      pdf.setTextColor(40, 40, 40);
      pdf.text('Compliance Violations', 14, 15);

      if (validationErrors.length > 0) {
        const rulesData = validationErrors.map(v => [
          v.elementName || v.elementId,
          v.rule,
          v.message
        ]);
        
        (pdf as any).autoTable({
          startY: 25,
          head: [['Element', 'Rule ID', 'Description']],
          body: rulesData,
          theme: 'striped',
          headStyles: { fillColor: [220, 38, 38] }
        });
      } else {
        pdf.setFontSize(12);
        pdf.text('No compliance violations detected.', 14, 25);
      }

      // Page 3: Sticky Notes / Comments
      pdf.addPage();
      pdf.setFontSize(16);
      pdf.text('Sticky Notes & Process Documentation', 14, 15);
      
      let commentsData: any[] = [];
      Object.entries(comments || {}).forEach(([elId, thread]: [string, any]) => {
        if (thread && thread.length > 0) {
          let name = elId;
          try {
            const registry = modelerRef.current.get('elementRegistry');
            const element = registry.get(elId);
            name = element?.businessObject?.name || elId;
          } catch (e) {}
          thread.forEach((c: any) => {
            commentsData.push([name, c.author, new Date(c.timestamp).toLocaleString(), c.text]);
          });
        }
      });

      if (commentsData.length > 0) {
        (pdf as any).autoTable({
          startY: 25,
          head: [['Element', 'Author', 'Time', 'Note/Comment']],
          body: commentsData,
          theme: 'grid',
          headStyles: { fillColor: [202, 138, 4] }
        });
      } else {
        pdf.setFontSize(12);
        pdf.text('No sticky notes attached to this process.', 14, 25);
      }

      // Page 4: Summary / Timeline
      pdf.addPage();
      pdf.setFontSize(16);
      pdf.text('Process Execution Timeline', 14, 15);
      
      try {
        const registry = modelerRef.current.get('elementRegistry');
        const tasks = registry.filter((e: any) => e.type.includes('Task'));
        const timelineData = tasks.map((t: any, idx: number) => [
          idx + 1,
          t.businessObject.name || 'Unnamed Task',
          t.type.replace('bpmn:', '')
        ]);
        
        (pdf as any).autoTable({
          startY: 25,
          head: [['#', 'Task Name', 'Type']],
          body: timelineData,
          theme: 'plain'
        });
      } catch(e) {
        pdf.text('Unable to extract timeline.', 14, 25);
      }

      pdf.save('Logistics_Process_Report.pdf');
      return { ok: true as const };

    } catch (err) {
      console.error('Failed to generate Advanced PDF', err);
      const message = 'Failed to generate PDF document.';
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('workspace-toast', { detail: { message, type: 'error' } }));
      }
      return { ok: false as const, error: message };
    }
  };

  return { exportPDF };
}

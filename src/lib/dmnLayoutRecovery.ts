/**
 * DMN Diagram Auto-Recovery Utility.
 * Detects DMN 1.1/1.2/1.3 XML files that omit `<dmndi:DMNDI>` visual coordinates
 * and synthesizes a clean, hierarchical DRD layout with `<dmndi:DMNShape>` nodes
 * and `<dmndi:DMNEdge>` requirement connectors so dmn-js renders without errors.
 */

const DMNDI_13_NS = 'https://www.omg.org/spec/DMN/20191111/DMNDI/';
const DC_13_NS = 'http://www.omg.org/spec/DMN/20180521/DC/';
const DI_13_NS = 'http://www.omg.org/spec/DMN/20180521/DI/';

interface ShapeBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DmnLayoutRecoveryResult {
  xml: string;
  recovered: boolean;
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(root.getElementsByTagName('*')).filter(
    (el) => (el.localName || el.tagName.replace(/^.*:/, '')).toLowerCase() === target
  );
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(parent.children).filter(
    (el) => (el.localName || el.tagName.replace(/^.*:/, '')).toLowerCase() === target
  );
}

/**
 * Ensures a DMN XML payload includes `<dmndi:DMNDI>` with `<dmndi:DMNShape>` layout entries.
 * If DI coordinates are missing, synthesizes a tidy layered DRD layout automatically.
 */
export function ensureDmnDiagramLayout(xml: string): DmnLayoutRecoveryResult {
  if (!xml || typeof xml !== 'string') {
    return { xml, recovered: false };
  }

  // Fast path: already contains both DMNDI/DMNDiagram and at least one DMNShape
  if (
    /<\s*(?:[a-zA-Z0-9_-]+:)?DMNDiagram\b/i.test(xml) &&
    /<\s*(?:[a-zA-Z0-9_-]+:)?DMNShape\b/i.test(xml)
  ) {
    return { xml, recovered: false };
  }

  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return { xml, recovered: false };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      return { xml, recovered: false };
    }

    const definitions = doc.documentElement;
    if (!definitions) {
      return { xml, recovered: false };
    }

    const rootLocal = (definitions.localName || definitions.tagName.replace(/^.*:/, '')).toLowerCase();
    if (rootLocal !== 'definitions') {
      return { xml, recovered: false };
    }

    const decisions = getDirectChildrenByLocalName(definitions, 'decision');
    const bkms = getDirectChildrenByLocalName(definitions, 'businessKnowledgeModel');
    const knowledgeSources = getDirectChildrenByLocalName(definitions, 'knowledgeSource');
    const inputData = getDirectChildrenByLocalName(definitions, 'inputData');

    if (
      decisions.length === 0 &&
      bkms.length === 0 &&
      knowledgeSources.length === 0 &&
      inputData.length === 0
    ) {
      return { xml, recovered: false };
    }

    // Ensure DMNDI / DC / DI namespace declarations exist on <definitions>
    const dmndiNs = definitions.getAttribute('xmlns:dmndi') || DMNDI_13_NS;
    const dcNs = definitions.getAttribute('xmlns:dc') || DC_13_NS;
    const diNs = definitions.getAttribute('xmlns:di') || DI_13_NS;

    if (!definitions.getAttribute('xmlns:dmndi')) {
      definitions.setAttribute('xmlns:dmndi', dmndiNs);
    }
    if (!definitions.getAttribute('xmlns:dc')) {
      definitions.setAttribute('xmlns:dc', dcNs);
    }
    if (!definitions.getAttribute('xmlns:di')) {
      definitions.setAttribute('xmlns:di', diNs);
    }

    // Remove any empty or malformed existing DMNDI block before synthesizing a clean one
    getDirectChildrenByLocalName(definitions, 'DMNDI').forEach((existing) => {
      existing.parentNode?.removeChild(existing);
    });

    const dmndiEl = doc.createElementNS(dmndiNs, 'dmndi:DMNDI');
    const diagramEl = doc.createElementNS(dmndiNs, 'dmndi:DMNDiagram');
    diagramEl.setAttribute('id', 'DMNDiagram_AutoRecovered');
    dmndiEl.appendChild(diagramEl);

    const shapeMap = new Map<string, ShapeBox>();

    const placeRow = (
      elements: Element[],
      width: number,
      height: number,
      startY: number,
      gapX: number
    ) => {
      elements.forEach((el, idx) => {
        let id = el.getAttribute('id');
        if (!id) {
          id = `${el.localName || 'Node'}_${idx + 1}`;
          el.setAttribute('id', id);
        }
        const x = 160 + idx * (width + gapX);
        const y = startY;
        shapeMap.set(id, { id, x, y, width, height });

        const shapeEl = doc.createElementNS(dmndiNs, 'dmndi:DMNShape');
        shapeEl.setAttribute('id', `DMNShape_${id}`);
        shapeEl.setAttribute('dmnElementRef', id);

        const boundsEl = doc.createElementNS(dcNs, 'dc:Bounds');
        boundsEl.setAttribute('height', String(height));
        boundsEl.setAttribute('width', String(width));
        boundsEl.setAttribute('x', String(x));
        boundsEl.setAttribute('y', String(y));

        shapeEl.appendChild(boundsEl);
        diagramEl.appendChild(shapeEl);
      });
    };

    // Hierarchical DRD rows: Decisions at top, BKMs & Knowledge Sources in middle, Input Data at bottom
    let currentY = 100;
    if (decisions.length > 0) {
      placeRow(decisions, 180, 80, currentY, 60);
      currentY += 170;
    }
    const middleRow = [...bkms, ...knowledgeSources];
    if (middleRow.length > 0) {
      placeRow(middleRow, 135, 52, currentY, 60);
      currentY += 140;
    }
    if (inputData.length > 0) {
      placeRow(inputData, 125, 45, currentY, 55);
    }

    // Synthesize DMNEdge connectors for information/knowledge/authority requirements
    const requirementTags = [
      'informationRequirement',
      'knowledgeRequirement',
      'authorityRequirement',
    ];
    let edgeIndex = 0;

    for (const parentEl of [...decisions, ...bkms, ...knowledgeSources]) {
      const targetId = parentEl.getAttribute('id');
      if (!targetId) continue;
      const targetBox = shapeMap.get(targetId);
      if (!targetBox) continue;

      for (const reqTag of requirementTags) {
        const reqNodes = getDirectChildrenByLocalName(parentEl, reqTag);
        for (const reqEl of reqNodes) {
          const refChild = Array.from(reqEl.children).find((c) => c.hasAttribute('href'));
          const rawHref = refChild?.getAttribute('href') || '';
          const sourceId = rawHref.replace(/^#/, '').trim();
          const sourceBox = shapeMap.get(sourceId);
          if (!sourceBox) continue;

          let reqId = reqEl.getAttribute('id');
          if (!reqId) {
            reqId = `Requirement_${++edgeIndex}`;
            reqEl.setAttribute('id', reqId);
          }

          const edgeEl = doc.createElementNS(dmndiNs, 'dmndi:DMNEdge');
          edgeEl.setAttribute('id', `DMNEdge_${reqId}`);
          edgeEl.setAttribute('dmnElementRef', reqId);

          const startWp = doc.createElementNS(diNs, 'di:waypoint');
          startWp.setAttribute('x', String(Math.round(sourceBox.x + sourceBox.width / 2)));
          startWp.setAttribute('y', String(Math.round(sourceBox.y)));

          const endWp = doc.createElementNS(diNs, 'di:waypoint');
          endWp.setAttribute('x', String(Math.round(targetBox.x + targetBox.width / 2)));
          endWp.setAttribute('y', String(Math.round(targetBox.y + targetBox.height)));

          edgeEl.appendChild(startWp);
          edgeEl.appendChild(endWp);
          diagramEl.appendChild(edgeEl);
        }
      }
    }

    definitions.appendChild(dmndiEl);

    // Verify we serialized valid DMNDI shapes
    const serialized = new XMLSerializer().serializeToString(doc);
    if (getElementsByLocalName(doc, 'DMNShape').length > 0) {
      return { xml: serialized, recovered: true };
    }
    return { xml, recovered: false };
  } catch (err) {
    console.warn('[dmnLayoutRecovery] Failed to synthesize DMNDI layout:', err);
    return { xml, recovered: false };
  }
}

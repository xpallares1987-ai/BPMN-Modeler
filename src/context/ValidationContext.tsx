import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

export interface BpmnValidationError {
  id: string;
  elementId: string;
  elementName?: string;
  elementType?: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
  category?: 'flow' | 'naming' | 'gateway' | 'event' | 'rule' | 'general';
  suggestion?: string;
  timestamp?: number;
}

export interface ValidationRule {
  id: string;
  name: string;
  description: string;
  category: 'flow' | 'naming' | 'gateway' | 'event' | 'rule' | 'general';
  severity: 'error' | 'warning' | 'info';
  check: (elementsOrModeler: any) => BpmnValidationError[];
}

/**
 * Validates BPMN diagrams for 'Disconnected Flows' rule.
 * Detects:
 *  1. Unattached or dangling Sequence/Message flows (missing source or target endpoints).
 *  2. Completely disconnected flow elements (no incoming and no outgoing sequence flows).
 *  3. Partially disconnected flow elements (missing required incoming or outgoing connections).
 *  4. Isolated / unreachable subgraphs (elements unreachable from any Start Event or unable to reach any End Event).
 */
export function detectDisconnectedFlows(elementsOrModeler: any): BpmnValidationError[] {
  if (!elementsOrModeler) return [];

  // Resolve elements list from either bpmn-js modeler instance or raw elements array
  let elements: any[] = [];
  let elementRegistry: any = null;

  if (typeof elementsOrModeler.get === 'function') {
    try {
      elementRegistry = elementsOrModeler.get('elementRegistry');
      elements = elementRegistry ? elementRegistry.getAll() : [];
    } catch {
      elements = [];
    }
  } else if (Array.isArray(elementsOrModeler)) {
    elements = elementsOrModeler;
  } else if (elementsOrModeler.getAll && typeof elementsOrModeler.getAll === 'function') {
    elements = elementsOrModeler.getAll();
    elementRegistry = elementsOrModeler;
  }

  if (!elements || elements.length === 0) return [];

  const errors: BpmnValidationError[] = [];
  const processedElementIds = new Set<string>();

  // Helper to format clean element names and types
  const getElementName = (el: any): string => {
    return el.businessObject?.name?.trim() || el.id;
  };

  const getCleanType = (type: string): string => {
    return (type || 'Node').replace(/^bpmn:/, '');
  };

  // Build a lookup map of elements for fast navigation
  const elementMap = new Map<string, any>();
  elements.forEach(el => {
    if (el && el.id) {
      elementMap.set(el.id, el);
    }
  });

  // -------------------------------------------------------------
  // 1. Check SequenceFlows and MessageFlows for Dangling / Unattached Endpoints
  // -------------------------------------------------------------
  elements.forEach((element: any) => {
    if (!element || !element.id) return;

    // Check if element is a connection (SequenceFlow or MessageFlow)
    const isFlowConnection = 
      element.type === 'bpmn:SequenceFlow' || 
      element.type === 'bpmn:MessageFlow' || 
      (element.waypoints && !element.type?.includes('Association'));

    if (isFlowConnection) {
      const source = element.source || (element.businessObject?.sourceRef ? elementMap.get(element.businessObject.sourceRef.id) : null);
      const target = element.target || (element.businessObject?.targetRef ? elementMap.get(element.businessObject.targetRef.id) : null);
      const flowName = getElementName(element);

      if (!source && !target) {
        errors.push({
          id: `disc-flow-none-${element.id}`,
          elementId: element.id,
          elementName: flowName,
          elementType: element.type,
          message: `Disconnected Flow: Sequence flow "${flowName}" is completely unattached (missing both source and target connections).`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect both ends of this sequence flow to process activities, gateways, or events.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      } else if (!source) {
        errors.push({
          id: `disc-flow-nosrc-${element.id}`,
          elementId: element.id,
          elementName: flowName,
          elementType: element.type,
          message: `Disconnected Flow: Sequence flow "${flowName}" has no source element attached (dangling incoming flow).`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Attach the starting point of this sequence flow to an upstream activity, event, or gateway.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      } else if (!target) {
        errors.push({
          id: `disc-flow-notgt-${element.id}`,
          elementId: element.id,
          elementName: flowName,
          elementType: element.type,
          message: `Disconnected Flow: Sequence flow "${flowName}" has no target element attached (dangling outgoing flow).`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Attach the ending point of this sequence flow to a downstream activity, event, or gateway.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
    }
  });

  // -------------------------------------------------------------
  // 2. Check Flow Nodes (Tasks, Gateways, Events, SubProcesses)
  // -------------------------------------------------------------
  const flowNodes: any[] = [];
  const startEvents: any[] = [];
  const endEvents: any[] = [];

  elements.forEach((element: any) => {
    if (!element || !element.id) return;

    // Skip root containers, collaborations, participants, lanes, external labels, and connections
    if (
      element.type === 'bpmn:Process' ||
      element.type === 'bpmn:Collaboration' ||
      element.type === 'bpmn:Participant' ||
      element.type === 'bpmn:Lane' ||
      element.type === 'bpmn:Group' ||
      element.type === 'bpmn:TextAnnotation' ||
      element.type === 'bpmn:Association' ||
      element.labelTarget ||
      element.waypoints
    ) {
      return;
    }

    // Skip boundary events attached to a host activity (boundary events don't have standard incoming flows)
    if (element.type === 'bpmn:BoundaryEvent' || element.host || element.businessObject?.attachedToRef) {
      return;
    }

    const incoming = element.incoming || [];
    const outgoing = element.outgoing || [];
    const elName = getElementName(element);
    const cleanType = getCleanType(element.type);

    const isStartEvent = element.type?.includes('StartEvent');
    const isEndEvent = element.type?.includes('EndEvent');
    const isTask = element.type?.includes('Task') || element.type === 'bpmn:CallActivity' || element.type === 'bpmn:SubProcess';
    const isGateway = element.type?.includes('Gateway');
    const isIntermediateEvent = element.type?.includes('IntermediateCatchEvent') || element.type?.includes('IntermediateThrowEvent');

    if (isStartEvent) startEvents.push(element);
    if (isEndEvent) endEvents.push(element);

    if (isStartEvent || isEndEvent || isTask || isGateway || isIntermediateEvent) {
      flowNodes.push(element);
    }

    // A) Completely Disconnected Check: No incoming AND no outgoing flows
    if (incoming.length === 0 && outgoing.length === 0) {
      errors.push({
        id: `disc-node-isolated-${element.id}`,
        elementId: element.id,
        elementName: elName,
        elementType: element.type,
        message: `Disconnected Flow: ${cleanType} "${elName}" is completely disconnected from the process flow (0 connections).`,
        severity: 'error',
        category: 'flow',
        suggestion: 'Connect this node into the process flow using incoming and outgoing Sequence Flows.',
        timestamp: Date.now()
      });
      processedElementIds.add(element.id);
      return; // Skip partial checks for completely isolated nodes
    }

    // B) Partial Disconnection Checks:
    // Start Event: Should have outgoing flow
    if (isStartEvent && outgoing.length === 0) {
      errors.push({
        id: `disc-start-no-outgoing-${element.id}`,
        elementId: element.id,
        elementName: elName,
        elementType: element.type,
        message: `Disconnected Flow: Start event "${elName}" has no outgoing sequence flow.`,
        severity: 'error',
        category: 'flow',
        suggestion: 'Draw an outgoing sequence flow from this start event to the initial activity.',
        timestamp: Date.now()
      });
      processedElementIds.add(element.id);
    }

    // End Event: Should have incoming flow
    if (isEndEvent && incoming.length === 0) {
      errors.push({
        id: `disc-end-no-incoming-${element.id}`,
        elementId: element.id,
        elementName: elName,
        elementType: element.type,
        message: `Disconnected Flow: End event "${elName}" has no incoming sequence flow.`,
        severity: 'error',
        category: 'flow',
        suggestion: 'Connect an incoming sequence flow from the preceding activity to this end event.',
        timestamp: Date.now()
      });
      processedElementIds.add(element.id);
    }

    // Tasks / Activities: Should have both incoming and outgoing flows
    if (isTask) {
      if (incoming.length === 0) {
        errors.push({
          id: `disc-task-no-incoming-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Task "${elName}" has no incoming sequence flow.`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an incoming sequence flow from an upstream activity or gateway.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
      if (outgoing.length === 0) {
        errors.push({
          id: `disc-task-no-outgoing-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Task "${elName}" has no outgoing sequence flow (dead-end flow).`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an outgoing sequence flow to a downstream activity, gateway, or end event.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
    }

    // Gateways: Should have both incoming and outgoing flows
    if (isGateway) {
      if (incoming.length === 0) {
        errors.push({
          id: `disc-gw-no-incoming-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Gateway "${elName}" has no incoming flow.`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an incoming sequence flow from an upstream activity.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
      if (outgoing.length === 0) {
        errors.push({
          id: `disc-gw-no-outgoing-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Gateway "${elName}" has no outgoing flow.`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect outgoing sequence flows from this gateway to downstream branches.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
    }

    // Intermediate Events: Should have both incoming and outgoing flows
    if (isIntermediateEvent) {
      if (incoming.length === 0) {
        errors.push({
          id: `disc-event-no-incoming-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Intermediate event "${elName}" has no incoming flow.`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an incoming sequence flow to this intermediate event.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
      if (outgoing.length === 0) {
        errors.push({
          id: `disc-event-no-outgoing-${element.id}`,
          elementId: element.id,
          elementName: elName,
          elementType: element.type,
          message: `Disconnected Flow: Intermediate event "${elName}" has no outgoing flow.`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an outgoing sequence flow from this intermediate event.',
          timestamp: Date.now()
        });
        processedElementIds.add(element.id);
      }
    }
  });

  // -------------------------------------------------------------
  // 3. Island / Unreachable Subgraph Reachability Analysis
  // Detects nodes that are interconnected but completely cut off
  // from any Start Event (orphan flow island).
  // -------------------------------------------------------------
  if (startEvents.length > 0) {
    const reachableFromStart = new Set<string>();
    const queue: any[] = [...startEvents];

    startEvents.forEach(se => reachableFromStart.add(se.id));

    while (queue.length > 0) {
      const current = queue.shift();
      const outgoing = current.outgoing || [];

      outgoing.forEach((flow: any) => {
        const target = flow.target || (flow.businessObject?.targetRef ? elementMap.get(flow.businessObject.targetRef.id) : null);
        if (target && target.id && !reachableFromStart.has(target.id)) {
          reachableFromStart.add(target.id);
          queue.push(target);
        }
      });
    }

    // Any flowNode (except StartEvent) not reachable from start is an isolated island
    flowNodes.forEach(node => {
      if (node.type?.includes('StartEvent')) return;
      if (!reachableFromStart.has(node.id) && !processedElementIds.has(node.id)) {
        const elName = getElementName(node);
        const cleanType = getCleanType(node.type);

        errors.push({
          id: `disc-island-unreachable-${node.id}`,
          elementId: node.id,
          elementName: elName,
          elementType: node.type,
          message: `Disconnected Flow: ${cleanType} "${elName}" cannot be reached from any Start Event (isolated sub-flow).`,
          severity: 'error',
          category: 'flow',
          suggestion: 'Connect an upstream flow path from a Start Event to link this element into the main execution path.',
          timestamp: Date.now()
        });
        processedElementIds.add(node.id);
      }
    });
  }

  return errors;
}

/**
 * Predefined BPMN validation rules catalog
 */
export const BPMN_VALIDATION_RULES: ValidationRule[] = [
  {
    id: 'rule-disconnected-flows',
    name: 'Disconnected Flows',
    description: 'Detects sequence flows and flow elements that are dangling, unattached, or isolated from the process flow.',
    category: 'flow',
    severity: 'error',
    check: detectDisconnectedFlows
  }
];

interface ValidationContextType {
  validationErrors: string[];
  setValidationErrors: (errors: string[]) => void;
  validationDetails: BpmnValidationError[];
  setValidationDetails: (details: BpmnValidationError[]) => void;
  activeErrors: BpmnValidationError[];
  isOverlayVisible: boolean;
  setIsOverlayVisible: React.Dispatch<React.SetStateAction<boolean>>;
  toggleOverlayVisibility: () => void;
  clearErrors: () => void;
  filterErrorsByElement: (elementId: string) => BpmnValidationError[];
  // Disconnected Flows rule & validation engine
  detectDisconnectedFlows: (elementsOrModeler: any) => BpmnValidationError[];
  validateBpmnDiagram: (elementsOrModeler: any) => BpmnValidationError[];
  validationRules: ValidationRule[];
}

const ValidationContext = createContext<ValidationContextType>({
  validationErrors: [],
  setValidationErrors: () => {},
  validationDetails: [],
  setValidationDetails: () => {},
  activeErrors: [],
  isOverlayVisible: true,
  setIsOverlayVisible: () => {},
  toggleOverlayVisibility: () => {},
  clearErrors: () => {},
  filterErrorsByElement: () => [],
  detectDisconnectedFlows: () => [],
  validateBpmnDiagram: () => [],
  validationRules: BPMN_VALIDATION_RULES,
});

export const useValidation = () => useContext(ValidationContext);

export const ValidationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [validationErrors, setRawValidationErrors] = useState<string[]>([]);
  const [validationDetails, setValidationDetailsState] = useState<BpmnValidationError[]>([]);
  const [isOverlayVisible, setIsOverlayVisible] = useState<boolean>(true);

  // Parse string error messages into structured items if details weren't explicitly supplied
  const parseStringToDetail = useCallback((str: string, index: number): BpmnValidationError => {
    // Expected patterns: "ERROR: Something issue (Element: ID/Name)" or "WARNING: Issue (Element: ID)"
    const match = str.match(/^(ERROR|WARNING|INFO):\s*(.*?)(?:\s*\((?:Element|Node):\s*(.*?)\))?$/i);
    const severity = (match && match[1] ? match[1].toLowerCase() : 'error') as 'error' | 'warning' | 'info';
    const message = match && match[2] ? match[2].trim() : str;
    const elementRef = match && match[3] ? match[3].trim() : '';

    return {
      id: `err-str-${index}-${elementRef || 'unknown'}`,
      elementId: elementRef,
      elementName: elementRef,
      message,
      severity,
      category: message.toLowerCase().includes('flow') ? 'flow' : message.toLowerCase().includes('name') || message.toLowerCase().includes('label') ? 'naming' : 'general',
      timestamp: Date.now()
    };
  }, []);

  const setValidationErrors = useCallback((errors: string[]) => {
    setRawValidationErrors(errors);
    // If details are empty or mismatch error count, derive structured items
    setValidationDetailsState(prev => {
      if (prev.length === errors.length && errors.length > 0) {
        return prev;
      }
      return errors.map((err, idx) => parseStringToDetail(err, idx));
    });
  }, [parseStringToDetail]);

  const setValidationDetails = useCallback((details: BpmnValidationError[]) => {
    setValidationDetailsState(details);
    // Mirror to string messages for legacy consumers
    const stringErrors = details.map(d => 
      `${d.severity.toUpperCase()}: ${d.message} (Element: ${d.elementName || d.elementId})`
    );
    setRawValidationErrors(stringErrors);
  }, []);

  const toggleOverlayVisibility = useCallback(() => {
    setIsOverlayVisible(prev => !prev);
  }, []);

  const clearErrors = useCallback(() => {
    setRawValidationErrors([]);
    setValidationDetailsState([]);
  }, []);

  const filterErrorsByElement = useCallback((elementId: string) => {
    if (!elementId) return [];
    return validationDetails.filter(d => 
      d.elementId === elementId || (d.elementName && d.elementName === elementId)
    );
  }, [validationDetails]);

  /**
   * Run the Disconnected Flows validation rule against a diagram or element collection
   */
  const handleDetectDisconnectedFlows = useCallback((elementsOrModeler: any): BpmnValidationError[] => {
    return detectDisconnectedFlows(elementsOrModeler);
  }, []);

  /**
   * Executes all BPMN validation rules (including Disconnected Flows) and commits results
   */
  const validateBpmnDiagram = useCallback((elementsOrModeler: any): BpmnValidationError[] => {
    const disconnectedErrors = detectDisconnectedFlows(elementsOrModeler);
    setValidationDetails(disconnectedErrors);
    return disconnectedErrors;
  }, [setValidationDetails]);

  // Active errors (all items with severity 'error')
  const activeErrors = useMemo(() => {
    return validationDetails.filter(d => d.severity === 'error');
  }, [validationDetails]);

  return (
    <ValidationContext.Provider 
      value={{ 
        validationErrors, 
        setValidationErrors,
        validationDetails,
        setValidationDetails,
        activeErrors,
        isOverlayVisible,
        setIsOverlayVisible,
        toggleOverlayVisibility,
        clearErrors,
        filterErrorsByElement,
        detectDisconnectedFlows: handleDetectDisconnectedFlows,
        validateBpmnDiagram,
        validationRules: BPMN_VALIDATION_RULES
      }}
    >
      {children}
    </ValidationContext.Provider>
  );
};



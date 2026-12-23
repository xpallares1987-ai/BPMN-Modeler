import React from 'react';
import DmnEvaluatorSidebar from './DmnEvaluatorSidebar';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  dmnXml?: string;
  modeler?: any;
  activeDecisionId?: string;
}

export default function DmnSimulatorDrawer(props: Props) {
  return <DmnEvaluatorSidebar {...props} />;
}

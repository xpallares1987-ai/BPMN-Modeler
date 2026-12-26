/// <reference types="vite/client" />
declare module 'bpmn-js/lib/Modeler';
declare module 'dmn-js/lib/Modeler';
declare module 'dmn-js/lib/NavigatedViewer';
declare module 'bpmn-js-differ';
declare module 'bpmn-moddle';
declare module 'diagram-js-minimap';
declare module 'bpmn-auto-layout' {
  export function layoutProcess(xml: string): Promise<string>;
}
declare module '@bpmn-io/form-js' {
  export class FormEditor {
    constructor(options: Record<string, unknown>);
    importSchema(schema: Record<string, unknown>, data?: Record<string, unknown>): Promise<void>;
    destroy(): void;
  }
}
declare module 'sql.js/dist/sql-wasm.wasm?url' {
  const url: string;
  export default url;
}

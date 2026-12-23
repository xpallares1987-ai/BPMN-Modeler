/// <reference types="vite/client" />
declare module 'bpmn-js/lib/Modeler';
declare module 'dmn-js/lib/Modeler';
declare module 'bpmn-auto-layout' {
  export function layoutProcess(xml: string): Promise<string>;
}
declare module '@bpmn-io/form-js' {
  export class FormEditor {
    constructor(options: any);
    importSchema(schema: any, data?: any): Promise<void>;
    destroy(): void;
  }
}
declare module 'sql.js/dist/sql-wasm.wasm?url' {
  const url: string;
  export default url;
}



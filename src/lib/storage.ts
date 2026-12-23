export type ModelType = 'bpmn' | 'dmn' | 'form';

export type SemanticTag = 'Draft' | 'Draft (Auto)' | 'Release Candidate' | 'Audit Approval' | 'Production' | 'Archived' | string;

export interface TabViewportData {
  zoom: number;
  scroll: { x: number; y: number };
  viewbox?: { x: number; y: number; width: number; height: number; scale?: number };
  updatedAt?: number;
}

export interface CameraBookmark {
  id: string;
  name: string;
  type: ModelType;
  zoom: number;
  scroll: { x: number; y: number };
  viewbox?: { x: number; y: number; width: number; height: number; scale?: number };
  createdAt: number;
}

export interface VersionSnapshot {
  id: string;
  version?: string; // Semantic version identifier, e.g. "v1.0.0", "v1.1.0"
  timestamp: number;
  type: ModelType;
  schemaVersion?: number;
  data?: string;
  author: string;
  description?: string;
  tag?: SemanticTag;
  isPinned?: boolean;
  checksum?: string;
  payloadLength?: number;
  vectorClock?: Record<string, number>;
  viewport?: TabViewportData;
}

export interface Comment {
  id: string;
  author: string;
  text: string;
  timestamp: number;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  type: ModelType;
  data?: string;
  author: string;
  timestamp: number;
  schemaVersion?: number;
  rating?: number;
  downloads?: number;
  version?: string;
  isPublished?: boolean;
  svg?: string;
}

export const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export const downloadDataUrl = (dataUrl: string, filename: string) => {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

export const downloadFile = (data: string, filename: string, type: string) => {
  if (data.startsWith('data:')) {
    downloadDataUrl(data, filename);
    return;
  }
  const blob = new Blob([data], { type });
  downloadBlob(blob, filename);
};

export type ResourceCategory = 'role' | 'asset';
export type ShippingAssetType = 'container' | 'vessel' | 'truck' | 'barge' | 'handling-equipment';

export interface LogisticsResource {
  id: string;
  name: string;
  category: ResourceCategory;
  code?: string;
  department?: string;
  specification?: string;
  contact?: string;
  status?: 'active' | 'in-transit' | 'standby' | 'maintenance';
  // Real-world Freight Logistics & Shipping Asset Constraints
  assetType?: ShippingAssetType;
  capacityTeu?: number;
  maxPayloadKg?: number;
  hazmatCertified?: boolean;
  reeferTempMin?: number;
  reeferTempMax?: number;
  imoClasses?: string[];
  vesselDwt?: number;
  vesselLoa?: number; // Length overall in meters
  currentOccupancyTeu?: number;
  assignedVoyageSid?: string;
}

export interface TaskResourceAssignment {
  taskId: string;
  taskName: string;
  taskType?: string;
  resourceIds: string[];
  assignedAt: number;
}

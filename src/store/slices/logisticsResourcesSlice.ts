import type { LogisticsResource, TaskResourceAssignment } from '../../lib/storage';
import type { LogisticsResourcesSlice, WorkspaceSliceCreator } from './types';
import { createSecureId } from '../../lib/idUtils';

export const defaultLogisticsResources: LogisticsResource[] = [
  // Freight Forwarder Team Roles
  {
    id: 'res-role-cbrk',
    name: 'Customs Brokerage Specialist',
    category: 'role',
    code: 'ROLE-CBRK-01',
    department: 'Customs Clearance',
    specification:
      'Single Administrative Document (DUA), SOIVRE inspection, Green/Orange/Red clearance channels',
    contact: 'customs-desk@atlas-logistics.eu',
    status: 'active',
  },
  {
    id: 'res-role-fwd',
    name: 'Lead Freight Forwarder Agent',
    category: 'role',
    code: 'ROLE-FWD-OPS',
    department: 'Ocean & Air Operations',
    specification: 'MBL/HBL Consolidation, Buyer Consolidation, Pre/Main/On-carriage routing',
    contact: 'fwd-ops@atlas-logistics.eu',
    status: 'active',
  },
  {
    id: 'res-role-imdg',
    name: 'HAZMAT / IMDG Compliance Auditor',
    category: 'role',
    code: 'ROLE-IMDG-AUD',
    department: 'Safety & Regulatory',
    specification: 'IMO Classes 1-9 classification, UN packaging compliance, Seastep compliance checks',
    contact: 'hazmat-audit@atlas-logistics.eu',
    status: 'active',
  },
  {
    id: 'res-role-dry',
    name: 'Port Drayage & Dispatch Controller',
    category: 'role',
    code: 'ROLE-DRY-DISP',
    department: 'Intermodal Haulage',
    specification: 'Pier drayage coordination, EIR gate passes, Port Terminal chassis booking',
    contact: 'drayage-dispatch@atlas-logistics.eu',
    status: 'active',
  },
  {
    id: 'res-role-doc',
    name: 'Bill of Lading Documentation Clerk',
    category: 'role',
    code: 'ROLE-BL-DOC',
    department: 'Documentation & Compliance',
    specification: 'Draft BL issuance, Commercial Invoice validation, Unpaid Invoice document holds',
    contact: 'doc-clerk@atlas-logistics.eu',
    status: 'active',
  },
  {
    id: 'res-role-ref',
    name: 'Reefer Cold-Chain Technician',
    category: 'role',
    code: 'ROLE-REF-TECH',
    department: 'Cold Chain Logistics',
    specification: 'Continuous IoT temperature telemetry (-25°C to +15°C), Genset inspection',
    contact: 'coldchain-tech@atlas-logistics.eu',
    status: 'active',
  },

  // Shipping Assets (Vessels, Containers, Barges, Intermodal Drayage)
  {
    id: 'res-asset-vessel-ultra',
    name: 'Atlas Pacific - Ultra Large Container Vessel (ULCV)',
    category: 'asset',
    assetType: 'vessel',
    code: 'IMO-9811000',
    department: 'Ocean Liner Fleet',
    specification:
      'Capacity: 18,500 TEU | DWT: 198,000 MT | LOA: 399.9m | Draft: 16.0m | Scrubbers fitted',
    capacityTeu: 18500,
    currentOccupancyTeu: 14200,
    vesselDwt: 198000,
    vesselLoa: 399.9,
    hazmatCertified: true,
    imoClasses: ['1', '2', '3', '4', '5', '6', '8', '9'],
    assignedVoyageSid: 'SID-ESBCN-2026-081',
    status: 'active',
  },
  {
    id: 'res-asset-feeder',
    name: 'Iberia Feeder - European Short-Sea Feeder Vessel',
    category: 'asset',
    assetType: 'vessel',
    code: 'IMO-9432811',
    department: 'Short-Sea European Fleet',
    specification:
      'Capacity: 1,450 TEU | DWT: 18,200 MT | LOA: 168.0m | Algeciras-Valencia-Rotterdam Corridor',
    capacityTeu: 1450,
    currentOccupancyTeu: 980,
    vesselDwt: 18200,
    vesselLoa: 168.0,
    hazmatCertified: true,
    imoClasses: ['3', '6', '8', '9'],
    assignedVoyageSid: 'SID-ESVLC-2026-014',
    status: 'active',
  },
  {
    id: 'res-asset-reefer40',
    name: '40ft High-Cube Smart Reefer Container',
    category: 'asset',
    assetType: 'container',
    code: 'MSKU-98214-HC',
    department: 'Container Fleet',
    specification:
      'Payload: 29,580 kg | Telemetry: -30°C to +30°C | Dual Daikin Cooling Genset | Controlled Atmosphere',
    capacityTeu: 2,
    maxPayloadKg: 29580,
    reeferTempMin: -30,
    reeferTempMax: 30,
    hazmatCertified: false,
    status: 'active',
  },
  {
    id: 'res-asset-isotank',
    name: '20ft Heavy Duty ISO Tank Container',
    category: 'asset',
    assetType: 'container',
    code: 'BBRU-44102-TK',
    department: 'Specialized Fleet',
    specification:
      'Capacity: 26,000 Liters | Max Gross: 36,000 kg | T11 UN Portable Tank | Steam heating coils',
    capacityTeu: 1,
    maxPayloadKg: 32000,
    hazmatCertified: true,
    imoClasses: ['3', '8'],
    status: 'active',
  },
  {
    id: 'res-asset-dry40',
    name: '40ft Standard Dry Van Container',
    category: 'asset',
    assetType: 'container',
    code: 'TGHU-77402-DV',
    department: 'Container Fleet',
    specification:
      'Payload: 26,730 kg | Tare: 3,750 kg | Internal Volume: 67.7 m³ | Heavy duty CSC certified',
    capacityTeu: 2,
    maxPayloadKg: 26730,
    hazmatCertified: true,
    imoClasses: ['4', '9'],
    status: 'active',
  },
  {
    id: 'res-asset-prime',
    name: 'Port Drayage Heavy Prime Mover & Chassis',
    category: 'asset',
    assetType: 'truck',
    code: 'TRUCK-ESP-889',
    department: 'Road Haulage',
    specification:
      'Euro 6 Eco-Fleet | Max Gross: 44,000 kg | GPS Real-time Telematics | ADR Hazmat equipped',
    capacityTeu: 2,
    maxPayloadKg: 31000,
    hazmatCertified: true,
    imoClasses: ['3', '4', '8'],
    status: 'active',
  },
  {
    id: 'res-asset-agv',
    name: 'Automated Guided Forklift (AGV-Warehouse)',
    category: 'asset',
    assetType: 'handling-equipment',
    code: 'AGV-WMS-04',
    department: 'WMS Terminal Operations',
    specification:
      'Payload: 3,500 kg | LiDAR guidance | Automated RFID Pallet barcode scanning',
    capacityTeu: 0.5,
    maxPayloadKg: 3500,
    hazmatCertified: false,
    status: 'active',
  },
];

export const createLogisticsResourcesSlice: WorkspaceSliceCreator<LogisticsResourcesSlice> = (set) => ({
  logisticsResources: defaultLogisticsResources,
  addLogisticsResource: (resource) => {
    const newResource: LogisticsResource = {
      ...resource,
      id: createSecureId('res', 6),
    };
    set((state) => ({
      logisticsResources: [newResource, ...state.logisticsResources],
    }));
    return newResource;
  },
  updateLogisticsResource: (id, updates) =>
    set((state) => ({
      logisticsResources: state.logisticsResources.map((r) =>
        r.id === id ? { ...r, ...updates } : r
      ),
    })),
  deleteLogisticsResource: (id) =>
    set((state) => {
      const updatedAssignments: Record<string, TaskResourceAssignment> = {};
      Object.entries(state.taskResourceAssignments).forEach(([key, val]) => {
        updatedAssignments[key] = {
          ...val,
          resourceIds: val.resourceIds.filter((rId) => rId !== id),
        };
      });
      return {
        logisticsResources: state.logisticsResources.filter((r) => r.id !== id),
        taskResourceAssignments: updatedAssignments,
      };
    }),
  taskResourceAssignments: {},
  assignResourceToTask: (tab, taskId, taskName, resourceId, taskType) =>
    set((state) => {
      const key = `${tab}_${taskId}`;
      const existing = state.taskResourceAssignments[key] || {
        taskId,
        taskName: taskName || taskId,
        taskType: taskType || 'Task',
        resourceIds: [],
        assignedAt: Date.now(),
      };
      if (!existing.resourceIds.includes(resourceId)) {
        const updated: TaskResourceAssignment = {
          ...existing,
          taskName: taskName || existing.taskName,
          taskType: taskType || existing.taskType,
          resourceIds: [...existing.resourceIds, resourceId],
          assignedAt: Date.now(),
        };
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('resource-assigned', {
              detail: { tab, taskId, taskName, resourceId },
            })
          );
        }
        return {
          taskResourceAssignments: {
            ...state.taskResourceAssignments,
            [key]: updated,
          },
        };
      }
      return state;
    }),
  unassignResourceFromTask: (tab, taskId, resourceId) =>
    set((state) => {
      const key = `${tab}_${taskId}`;
      const existing = state.taskResourceAssignments[key];
      if (!existing) return state;
      const updatedIds = existing.resourceIds.filter((id) => id !== resourceId);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('resource-unassigned', {
            detail: { tab, taskId, resourceId },
          })
        );
      }
      return {
        taskResourceAssignments: {
          ...state.taskResourceAssignments,
          [key]: {
            ...existing,
            resourceIds: updatedIds,
          },
        },
      };
    }),
  clearTaskAssignments: (tab, taskId) =>
    set((state) => {
      const key = `${tab}_${taskId}`;
      const copy = { ...state.taskResourceAssignments };
      delete copy[key];
      return { taskResourceAssignments: copy };
    }),
  restoreWorkspaceResources: (resources, assignments) =>
    set({
      logisticsResources: resources,
      taskResourceAssignments: assignments,
    }),
});

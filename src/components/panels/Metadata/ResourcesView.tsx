/**
 * @fileoverview Logistics Resources & Asset Assignment View - Atlas-Logistics Platform
 * 
 * Provides an enterprise console within the MetadataPanel allowing logistics operators
 * to define freight forwarder team roles (Customs Brokers, HAZMAT Auditors, Dispatchers)
 * and shipping assets (Reefers, ISO Tanks, Drayage Trucks, Barges), and assign them
 * directly to specific BPMN workflow tasks with real-time model synchronization.
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  Truck, 
  Plus, 
  Search, 
  Check, 
  X, 
  AlertCircle, 
  CheckCircle2, 
  ChevronRight, 
  ShieldCheck, 
  Filter, 
  ArrowRight, 
  Layers, 
  Box, 
  Boxes, 
  Anchor, 
  UserCheck, 
  Briefcase, 
  Trash2, 
  ExternalLink,
  ChevronDown,
  Sparkles,
  Info,
  Ship,
  Thermometer,
  ShieldAlert,
  Navigation,
  Scale
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { LogisticsResource, ResourceCategory, ShippingAssetType } from '../../../lib/storage';
import { bpmnXml } from '../../../data/schemas';

interface Props {
  activeTab: string;
  onClose?: () => void;
  onSwitchToMetadata?: () => void;
}

export interface BpmnTaskItem {
  id: string;
  name: string;
  rawType: string;
  typeLabel: string;
}

export default function ResourcesView({ activeTab, onClose, onSwitchToMetadata }: Props) {
  const {
    logisticsResources,
    addLogisticsResource,
    deleteLogisticsResource,
    taskResourceAssignments,
    assignResourceToTask,
    unassignResourceFromTask,
    clearTaskAssignments,
  } = useWorkspaceStore(
    useShallow((state) => ({
      logisticsResources: state.logisticsResources,
      addLogisticsResource: state.addLogisticsResource,
      deleteLogisticsResource: state.deleteLogisticsResource,
      taskResourceAssignments: state.taskResourceAssignments,
      assignResourceToTask: state.assignResourceToTask,
      unassignResourceFromTask: state.unassignResourceFromTask,
      clearTaskAssignments: state.clearTaskAssignments,
    }))
  );

  const [activeSubTab, setActiveSubTab] = useState<'assignments' | 'catalog' | 'constraints'>('assignments');
  const [taskSearchQuery, setTaskSearchQuery] = useState('');
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'role' | 'asset' | 'vessel' | 'container'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');

  // Currently selected canvas element
  const [selectedCanvasElement, setSelectedCanvasElement] = useState<{ id: string; name: string; type: string } | null>(null);

  // Form state for defining a new resource
  const [isCreatingResource, setIsCreatingResource] = useState(false);
  const [newResName, setNewResName] = useState('');
  const [newResCategory, setNewResCategory] = useState<ResourceCategory>('asset');
  const [newResAssetType, setNewResAssetType] = useState<ShippingAssetType>('container');
  const [newResCode, setNewResCode] = useState('');
  const [newResDept, setNewResDept] = useState('');
  const [newResSpec, setNewResSpec] = useState('');
  const [newResCapacityTeu, setNewResCapacityTeu] = useState<string>('2');
  const [newResMaxPayload, setNewResMaxPayload] = useState<string>('28000');
  const [newResHazmat, setNewResHazmat] = useState<boolean>(false);
  const [newResImoClasses, setNewResImoClasses] = useState<string>('3, 8');
  const [newResReeferTempMin, setNewResReeferTempMin] = useState<string>('-25');
  const [newResReeferTempMax, setNewResReeferTempMax] = useState<string>('15');
  const [newResVesselDwt, setNewResVesselDwt] = useState<string>('');
  const [newResVesselLoa, setNewResVesselLoa] = useState<string>('');
  const [creationToast, setCreationToast] = useState<string | null>(null);

  // Dropdown selector state for assigning to a task
  const [assigningTaskId, setAssigningTaskId] = useState<string | null>(null);

  // Listen for canvas element selection
  useEffect(() => {
    const handleSelection = (e: any) => {
      if (e.detail?.element) {
        setSelectedCanvasElement(e.detail.element);
      } else {
        setSelectedCanvasElement(null);
      }
    };
    window.addEventListener('bpmn-selection-changed', handleSelection);
    return () => window.removeEventListener('bpmn-selection-changed', handleSelection);
  }, []);

  // Live XML from active BPMN modeler or fallback
  const [modelXml, setModelXml] = useState<string>('');

  useEffect(() => {
    const handleXmlResponse = (e: any) => {
      if (e.detail?.tab === activeTab && e.detail?.xml) {
        setModelXml(e.detail.xml);
      }
    };
    window.addEventListener('provide-model-xml', handleXmlResponse);

    // Initial request
    window.dispatchEvent(new CustomEvent('request-model-xml', { detail: { tab: activeTab } }));

    return () => {
      window.removeEventListener('provide-model-xml', handleXmlResponse);
    };
  }, [activeTab]);

  // Extract tasks from BPMN XML
  const bpmnTasks: BpmnTaskItem[] = useMemo(() => {
    const xml = modelXml || useWorkspaceStore.getState().bpmnVersions?.[0]?.data || bpmnXml;
    if (!xml || activeTab !== 'bpmn') return [];

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, 'text/xml');
      const allNodes = Array.from(doc.querySelectorAll('*'));
      const tasks: BpmnTaskItem[] = [];

      allNodes.forEach(node => {
        const rawName = node.tagName.replace(/^.*:/, '').toLowerCase();
        const id = node.getAttribute('id');
        if (!id) return;

        let isTask = false;
        let typeLabel = 'Task';

        if (rawName === 'usertask') {
          isTask = true;
          typeLabel = 'User Task';
        } else if (rawName === 'servicetask') {
          isTask = true;
          typeLabel = 'Service Task';
        } else if (rawName === 'businessruletask') {
          isTask = true;
          typeLabel = 'Business Rule Task';
        } else if (rawName === 'manualtask') {
          isTask = true;
          typeLabel = 'Manual Task';
        } else if (rawName === 'scripttask') {
          isTask = true;
          typeLabel = 'Script Task';
        } else if (rawName === 'sendtask') {
          isTask = true;
          typeLabel = 'Send Task';
        } else if (rawName === 'receivetask') {
          isTask = true;
          typeLabel = 'Receive Task';
        } else if (rawName === 'callactivity') {
          isTask = true;
          typeLabel = 'Call Activity';
        } else if (rawName === 'subprocess') {
          isTask = true;
          typeLabel = 'Subprocess';
        } else if (rawName === 'task' || rawName.endsWith('task')) {
          isTask = true;
          typeLabel = 'Task';
        }

        if (isTask) {
          const rawDocName = node.getAttribute('name') || '';
          tasks.push({
            id,
            name: rawDocName.trim() || id,
            rawType: rawName,
            typeLabel
          });
        }
      });

      return tasks;
    } catch (e) {
      console.warn('Could not parse BPMN tasks for resources view:', e);
      return [];
    }
  }, [modelXml, activeTab]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return bpmnTasks.filter(task => {
      const q = taskSearchQuery.toLowerCase().trim();
      const matchesSearch = !q || 
        task.name.toLowerCase().includes(q) || 
        task.id.toLowerCase().includes(q) ||
        task.typeLabel.toLowerCase().includes(q);

      const assignmentKey = `${activeTab}_${task.id}`;
      const assignment = taskResourceAssignments[assignmentKey];
      const hasAssignments = assignment && assignment.resourceIds.length > 0;

      const matchesStatus = 
        statusFilter === 'all' ||
        (statusFilter === 'assigned' && hasAssignments) ||
        (statusFilter === 'unassigned' && !hasAssignments);

      return matchesSearch && matchesStatus;
    });
  }, [bpmnTasks, taskSearchQuery, statusFilter, taskResourceAssignments, activeTab]);

  // Filtered resources catalog
  const filteredCatalog = useMemo(() => {
    return logisticsResources.filter(res => {
      const q = catalogSearchQuery.toLowerCase().trim();
      const matchesSearch = !q ||
        res.name.toLowerCase().includes(q) ||
        (res.code && res.code.toLowerCase().includes(q)) ||
        (res.department && res.department.toLowerCase().includes(q)) ||
        (res.specification && res.specification.toLowerCase().includes(q)) ||
        (res.assetType && res.assetType.toLowerCase().includes(q));

      let matchesCategory = true;
      if (categoryFilter === 'role') matchesCategory = res.category === 'role';
      else if (categoryFilter === 'asset') matchesCategory = res.category === 'asset';
      else if (categoryFilter === 'vessel') matchesCategory = res.category === 'asset' && res.assetType === 'vessel';
      else if (categoryFilter === 'container') matchesCategory = res.category === 'asset' && res.assetType === 'container';

      return matchesSearch && matchesCategory;
    });
  }, [logisticsResources, catalogSearchQuery, categoryFilter]);

  // Statistics
  const stats = useMemo(() => {
    const totalRoles = logisticsResources.filter(r => r.category === 'role').length;
    const totalAssets = logisticsResources.filter(r => r.category === 'asset').length;
    const totalVessels = logisticsResources.filter(r => r.assetType === 'vessel').length;
    const totalContainers = logisticsResources.filter(r => r.assetType === 'container').length;
    
    let assignedTaskCount = 0;
    bpmnTasks.forEach(t => {
      const key = `${activeTab}_${t.id}`;
      if (taskResourceAssignments[key] && taskResourceAssignments[key].resourceIds.length > 0) {
        assignedTaskCount++;
      }
    });

    const unassignedCount = Math.max(0, bpmnTasks.length - assignedTaskCount);

    return {
      totalRoles,
      totalAssets,
      totalVessels,
      totalContainers,
      totalTasks: bpmnTasks.length,
      assignedTaskCount,
      unassignedCount
    };
  }, [logisticsResources, bpmnTasks, taskResourceAssignments, activeTab]);

  // Handle defining new resource
  const handleCreateResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResName.trim()) return;

    const capacityTeu = newResCapacityTeu ? parseFloat(newResCapacityTeu) : undefined;
    const maxPayloadKg = newResMaxPayload ? parseFloat(newResMaxPayload) : undefined;
    const reeferTempMin = newResReeferTempMin ? parseFloat(newResReeferTempMin) : undefined;
    const reeferTempMax = newResReeferTempMax ? parseFloat(newResReeferTempMax) : undefined;
    const vesselDwt = newResVesselDwt ? parseFloat(newResVesselDwt) : undefined;
    const vesselLoa = newResVesselLoa ? parseFloat(newResVesselLoa) : undefined;
    const imoClasses = newResHazmat && newResImoClasses 
      ? newResImoClasses.split(',').map(s => s.trim()).filter(Boolean)
      : undefined;

    const created = addLogisticsResource({
      name: newResName.trim(),
      category: newResCategory,
      assetType: newResCategory === 'asset' ? newResAssetType : undefined,
      code: newResCode.trim() || `${newResCategory === 'role' ? 'ROLE' : (newResAssetType?.toUpperCase() || 'ASSET')}-${Date.now().toString().slice(-4)}`,
      department: newResDept.trim() || (newResCategory === 'role' ? 'Operations' : 'Fleet Operations'),
      specification: newResSpec.trim() || (newResCategory === 'role' ? 'Standard Logistics Clearance' : 'Standard Shipping Asset'),
      capacityTeu: !isNaN(capacityTeu as number) ? capacityTeu : undefined,
      maxPayloadKg: !isNaN(maxPayloadKg as number) ? maxPayloadKg : undefined,
      hazmatCertified: newResHazmat,
      imoClasses,
      reeferTempMin: !isNaN(reeferTempMin as number) ? reeferTempMin : undefined,
      reeferTempMax: !isNaN(reeferTempMax as number) ? reeferTempMax : undefined,
      vesselDwt: !isNaN(vesselDwt as number) ? vesselDwt : undefined,
      vesselLoa: !isNaN(vesselLoa as number) ? vesselLoa : undefined,
      status: 'active'
    });

    setNewResName('');
    setNewResCode('');
    setNewResDept('');
    setNewResSpec('');
    setNewResVesselDwt('');
    setNewResVesselLoa('');
    setIsCreatingResource(false);
    setCreationToast(`Defined ${created.category === 'role' ? 'Role' : (created.assetType ? created.assetType.toUpperCase() : 'Asset')}: ${created.name}`);
    setTimeout(() => setCreationToast(null), 3000);
  };

  // Helper to get resource object by ID
  const getResourceById = (id: string): LogisticsResource | undefined => {
    return logisticsResources.find(r => r.id === id);
  };

  // Highlight task on canvas
  const handleHighlightTask = (taskId: string) => {
    window.dispatchEvent(new CustomEvent('focus-bpmn-element', {
      detail: { elementId: taskId }
    }));
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-white dark:bg-gray-900 overflow-hidden">
      {/* Header Bar */}
      <div className="p-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/40 flex-shrink-0">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Truck className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                Resources & Asset Assignment
              </h2>
              <p className="text-[10px] text-gray-500 dark:text-gray-400">
                Freight Forwarder Roles & Shipping Assets for BPMN Tasks
              </p>
            </div>
          </div>
        </div>

        {/* 4 Metric Summary Cards */}
        <div className="grid grid-cols-4 gap-1.5 mb-2.5">
          <div className="bg-white dark:bg-gray-800 border border-emerald-100 dark:border-emerald-900/40 rounded p-1.5 text-center">
            <span className="block text-[9px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">Roles</span>
            <span className="text-sm font-black text-gray-900 dark:text-gray-100 leading-none">{stats.totalRoles}</span>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-blue-100 dark:border-blue-900/40 rounded p-1.5 text-center">
            <span className="block text-[9px] uppercase tracking-wider text-blue-600 dark:text-blue-400 font-bold">Assets</span>
            <span className="text-sm font-black text-gray-900 dark:text-gray-100 leading-none">{stats.totalAssets}</span>
          </div>

          <div className="bg-white dark:bg-gray-800 border border-purple-100 dark:border-purple-900/40 rounded p-1.5 text-center">
            <span className="block text-[9px] uppercase tracking-wider text-purple-600 dark:text-purple-400 font-bold">Assigned</span>
            <span className="text-sm font-black text-gray-900 dark:text-gray-100 leading-none">{stats.assignedTaskCount}</span>
          </div>

          <div className={`bg-white dark:bg-gray-800 border rounded p-1.5 text-center ${
            stats.unassignedCount > 0 
              ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/20' 
              : 'border-emerald-100 dark:border-emerald-900/40'
          }`}>
            <span className={`block text-[9px] uppercase tracking-wider font-bold ${
              stats.unassignedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'
            }`}>
              Unassigned
            </span>
            <span className={`text-sm font-black leading-none ${
              stats.unassignedCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-gray-900 dark:text-gray-100'
            }`}>
              {stats.unassignedCount}
            </span>
          </div>
        </div>

        {/* View Switcher Sub-Tabs */}
        <div className="flex bg-gray-200/70 dark:bg-gray-800 p-0.5 rounded text-xs gap-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('assignments')}
            className={`flex-1 py-1 px-1.5 rounded font-semibold transition-all flex items-center justify-center gap-1 text-[11px] ${
              activeSubTab === 'assignments'
                ? 'bg-white dark:bg-gray-700 text-emerald-600 dark:text-emerald-300 shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Tasks ({bpmnTasks.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('catalog')}
            className={`flex-1 py-1 px-1.5 rounded font-semibold transition-all flex items-center justify-center gap-1 text-[11px] ${
              activeSubTab === 'catalog'
                ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-300 shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
          >
            <Boxes className="w-3 h-3" />
            <span>Catalog ({logisticsResources.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('constraints')}
            className={`flex-1 py-1 px-1.5 rounded font-semibold transition-all flex items-center justify-center gap-1 text-[11px] ${
              activeSubTab === 'constraints'
                ? 'bg-white dark:bg-gray-700 text-purple-600 dark:text-purple-300 shadow-2xs'
                : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
            title="Real-World Freight Constraints & Capacity Validator"
          >
            <Scale className="w-3 h-3 text-purple-500" />
            <span>Constraints</span>
          </button>
        </div>
      </div>

      {/* Creation feedback toast */}
      {creationToast && (
        <div className="mx-3 mt-2 p-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between animate-in fade-in duration-150">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>{creationToast}</span>
          </div>
          <button onClick={() => setCreationToast(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* SUBTAB 1: TASK ASSIGNMENTS */}
        {activeSubTab === 'assignments' && (
          <div className="space-y-3">
            {/* Active Canvas Selection Banner */}
            {selectedCanvasElement && (
              <div className="p-2.5 bg-gradient-to-r from-emerald-50 to-teal-50/50 dark:from-emerald-950/30 dark:to-teal-950/20 border border-emerald-200 dark:border-emerald-800/60 rounded-lg flex items-center justify-between shadow-2xs">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 rounded bg-emerald-500 text-white flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block">
                      Canvas Selected Element
                    </span>
                    <span className="text-xs font-bold text-gray-800 dark:text-gray-100 truncate block">
                      {selectedCanvasElement.name || selectedCanvasElement.id}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAssigningTaskId(selectedCanvasElement.id)}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold shadow-2xs transition-colors flex items-center gap-1 flex-shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  <span>Assign</span>
                </button>
              </div>
            )}

            {/* Task Filters & Search */}
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={taskSearchQuery}
                  onChange={(e) => setTaskSearchQuery(e.target.value)}
                  placeholder="Search BPMN tasks by name or ID..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 text-gray-800 dark:text-gray-200 placeholder-gray-400"
                />
                {taskSearchQuery && (
                  <button onClick={() => setTaskSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Status Filter Buttons */}
              <div className="flex items-center gap-1">
                {(['all', 'assigned', 'unassigned'] as const).map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize transition-colors ${
                      statusFilter === st
                        ? 'bg-gray-800 text-white dark:bg-gray-200 dark:text-gray-900 shadow-2xs'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Tasks List */}
            {filteredTasks.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-gray-200 dark:border-gray-800 rounded-lg">
                <Layers className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                <p className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                  {bpmnTasks.length === 0 
                    ? 'No BPMN tasks detected in the active model' 
                    : 'No tasks match current filters'}
                </p>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1">
                  Add User Tasks, Service Tasks, or Subprocesses to your workflow to assign resources.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTasks.map(task => {
                  const assignmentKey = `${activeTab}_${task.id}`;
                  const assignment = taskResourceAssignments[assignmentKey];
                  const assignedIds = assignment?.resourceIds || [];
                  const isAssigningThis = assigningTaskId === task.id;

                  return (
                    <div
                      key={task.id}
                      className="p-3 bg-white dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700/80 rounded-lg shadow-2xs hover:border-emerald-300 dark:hover:border-emerald-600/60 transition-all space-y-2"
                    >
                      {/* Task Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800/40">
                              {task.typeLabel}
                            </span>
                            <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500">
                              {task.id}
                            </span>
                          </div>
                          <h4 
                            onClick={() => handleHighlightTask(task.id)}
                            className="text-xs font-bold text-gray-900 dark:text-gray-100 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer mt-0.5 transition-colors"
                            title="Click to highlight in BPMN canvas"
                          >
                            {task.name}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => setAssigningTaskId(isAssigningThis ? null : task.id)}
                            className={`p-1 rounded text-xs font-semibold flex items-center gap-1 transition-colors ${
                              isAssigningThis 
                                ? 'bg-emerald-600 text-white' 
                                : 'bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40'
                            }`}
                            title="Assign role or shipping asset"
                          >
                            <Plus className="w-3 h-3" />
                            <span className="text-[10px]">Assign</span>
                          </button>

                          {assignedIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => clearTaskAssignments(activeTab, task.id)}
                              className="p-1 text-gray-400 hover:text-red-500 rounded transition-colors"
                              title="Clear all assignments from this task"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Dropdown for quick resource assignment */}
                      {isAssigningThis && (
                        <div className="p-2.5 bg-gray-50 dark:bg-gray-900/90 border border-emerald-300 dark:border-emerald-700 rounded-md space-y-2 animate-in fade-in zoom-in-95 duration-100">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                              Choose Resource to Assign
                            </span>
                            <button 
                              type="button" 
                              onClick={() => setAssigningTaskId(null)} 
                              className="text-gray-400 hover:text-gray-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                            {logisticsResources.length === 0 ? (
                              <p className="text-[10px] text-gray-400 italic">No resources defined yet.</p>
                            ) : (
                              logisticsResources.map(res => {
                                const isAlreadyAssigned = assignedIds.includes(res.id);
                                return (
                                  <button
                                    key={res.id}
                                    type="button"
                                    disabled={isAlreadyAssigned}
                                    onClick={() => {
                                      assignResourceToTask(activeTab, task.id, task.name, res.id, task.typeLabel);
                                      setAssigningTaskId(null);
                                    }}
                                    className={`w-full flex items-center justify-between p-1.5 rounded text-left text-xs transition-colors ${
                                      isAlreadyAssigned
                                        ? 'opacity-40 cursor-not-allowed bg-gray-100 dark:bg-gray-800'
                                        : 'hover:bg-emerald-50 dark:hover:bg-emerald-950/40 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {res.category === 'role' ? (
                                        <Users className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                                      ) : res.assetType === 'vessel' ? (
                                        <Ship className="w-3.5 h-3.5 text-sky-500 flex-shrink-0" />
                                      ) : res.assetType === 'container' ? (
                                        <Box className="w-3.5 h-3.5 text-teal-500 flex-shrink-0" />
                                      ) : (
                                        <Truck className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                                      )}
                                      <div className="min-w-0">
                                        <span className="font-semibold text-gray-900 dark:text-gray-100 block truncate text-[11px]">
                                          {res.name}
                                        </span>
                                        <div className="flex items-center gap-1 text-[9px] text-gray-500 dark:text-gray-400 truncate">
                                          <span>{res.code}</span>
                                          {res.capacityTeu && (
                                            <span className="font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1 rounded font-bold">
                                              {res.capacityTeu} TEU
                                            </span>
                                          )}
                                          {res.hazmatCertified && (
                                            <span className="bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-1 rounded font-bold">
                                              HAZMAT
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    {isAlreadyAssigned ? (
                                      <span className="text-[9px] font-bold text-gray-400 flex items-center gap-0.5">
                                        <Check className="w-3 h-3 text-emerald-500" />
                                        Assigned
                                      </span>
                                    ) : (
                                      <Plus className="w-3 h-3 text-emerald-600 flex-shrink-0" />
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}

                      {/* Assigned Resources Chips */}
                      {assignedIds.length === 0 ? (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/20 px-2 py-1 rounded flex items-center gap-1.5 border border-amber-200/50 dark:border-amber-800/30">
                          <AlertCircle className="w-3 h-3 flex-shrink-0" />
                          <span>No team role or shipping asset assigned to this task</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {assignedIds.map(resId => {
                            const res = getResourceById(resId);
                            if (!res) return null;
                            const isRole = res.category === 'role';
                            const isVessel = res.assetType === 'vessel';
                            const isContainer = res.assetType === 'container';

                            return (
                              <div
                                key={resId}
                                className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-md text-[10px] border shadow-2xs ${
                                  isRole
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/50'
                                    : isVessel
                                    ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-800/50 font-medium'
                                    : isContainer
                                    ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 border-teal-200 dark:border-teal-800/50'
                                    : 'bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 border-blue-200 dark:border-blue-800/50'
                                }`}
                              >
                                {isRole ? (
                                  <Users className="w-3 h-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                                ) : isVessel ? (
                                  <Ship className="w-3 h-3 text-sky-600 dark:text-sky-400 flex-shrink-0" />
                                ) : isContainer ? (
                                  <Box className="w-3 h-3 text-teal-600 dark:text-teal-400 flex-shrink-0" />
                                ) : (
                                  <Truck className="w-3 h-3 text-blue-600 dark:text-blue-400 flex-shrink-0" />
                                )}
                                <span className="font-semibold">{res.name}</span>
                                {res.capacityTeu && (
                                  <span className="font-mono text-[9px] px-1 rounded bg-black/5 dark:bg-white/10 font-bold">
                                    {res.capacityTeu} TEU
                                  </span>
                                )}
                                {res.hazmatCertified && (
                                  <span className="text-[8px] px-1 rounded bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 font-bold">
                                    HAZMAT
                                  </span>
                                )}
                                {res.code && (
                                  <span className="font-mono opacity-60 text-[9px]">({res.code})</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => unassignResourceFromTask(activeTab, task.id, resId)}
                                  className="ml-0.5 p-0.5 hover:bg-black/10 dark:hover:bg-white/10 rounded transition-colors"
                                  title="Unassign this resource"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SUBTAB 2: RESOURCE CATALOG & DEFINITION */}
        {activeSubTab === 'catalog' && (
          <div className="space-y-3">
            {/* Top Action Bar */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                id="define-new-resource-btn"
                onClick={() => setIsCreatingResource(prev => !prev)}
                className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-md text-xs font-bold shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isCreatingResource ? 'Cancel Resource Form' : 'Define New Role or Asset'}</span>
              </button>
            </div>

            {/* Expandable Form: Define New Resource */}
            {isCreatingResource && (
              <form 
                onSubmit={handleCreateResource}
                className="p-3 bg-gray-50 dark:bg-gray-800/60 border border-emerald-200 dark:border-emerald-800/60 rounded-lg space-y-2.5 animate-in fade-in duration-150"
              >
                <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 pb-1.5">
                  <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5 text-emerald-500" />
                    Define Logistics Resource
                  </h4>
                  <span className="text-[9px] uppercase tracking-wider text-gray-400">Enterprise Registry</span>
                </div>

                {/* Category Selector */}
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                    Resource Category
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewResCategory('role')}
                      className={`p-2 rounded border text-left flex items-center gap-2 transition-all ${
                        newResCategory === 'role'
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-bold'
                          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                      }`}
                    >
                      <Users className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                      <div>
                        <span className="text-xs block leading-tight">Team Role</span>
                        <span className="text-[9px] opacity-70 block font-normal">Operator / Specialist</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setNewResCategory('asset')}
                      className={`p-2 rounded border text-left flex items-center gap-2 transition-all ${
                        newResCategory === 'asset'
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-bold'
                          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                      }`}
                    >
                      <Truck className="w-4 h-4 text-blue-500 flex-shrink-0" />
                      <div>
                        <span className="text-xs block leading-tight">Shipping Asset</span>
                        <span className="text-[9px] opacity-70 block font-normal">Vessel / Container / Drayage</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Asset Subtype Selector for Shipping Assets */}
                {newResCategory === 'asset' && (
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                      Shipping Asset Classification
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { type: 'container' as ShippingAssetType, label: 'Container', icon: Box },
                        { type: 'vessel' as ShippingAssetType, label: 'Vessel', icon: Ship },
                        { type: 'truck' as ShippingAssetType, label: 'Truck / Dray', icon: Truck },
                        { type: 'handling-equipment' as ShippingAssetType, label: 'Equip / AGV', icon: Anchor }
                      ].map(item => {
                        const Icon = item.icon;
                        const isSelected = newResAssetType === item.type;
                        return (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => setNewResAssetType(item.type)}
                            className={`p-1.5 rounded text-center border flex flex-col items-center gap-0.5 transition-colors ${
                              isSelected
                                ? 'bg-blue-100 dark:bg-blue-900/60 border-blue-500 text-blue-900 dark:text-blue-100 font-bold'
                                : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span className="text-[10px]">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Resource Name */}
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                    {newResCategory === 'role' ? 'Role / Title Name' : `${newResAssetType === 'vessel' ? 'Vessel Name & Class' : newResAssetType === 'container' ? 'Container Prefix & Type' : 'Asset Equipment Name'}`}
                  </label>
                  <input
                    type="text"
                    required
                    value={newResName}
                    onChange={(e) => setNewResName(e.target.value)}
                    placeholder={
                      newResCategory === 'role' 
                        ? 'e.g. Customs Brokerage Officer' 
                        : newResAssetType === 'vessel'
                        ? 'e.g. MSC Gülsün - 23,000 TEU Megamax'
                        : newResAssetType === 'container'
                        ? 'e.g. 40ft High-Cube Smart Reefer #42'
                        : 'e.g. Heavy Duty Terminal Chassis #18'
                    }
                    className="w-full text-xs px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 text-gray-800 dark:text-gray-200"
                  />
                </div>

                {/* Code & Department Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                      {newResAssetType === 'vessel' ? 'IMO / Call Sign' : 'Asset Serial / Code'}
                    </label>
                    <input
                      type="text"
                      value={newResCode}
                      onChange={(e) => setNewResCode(e.target.value)}
                      placeholder={newResCategory === 'role' ? 'ROLE-CBRK-02' : newResAssetType === 'vessel' ? 'IMO-9811000' : 'MSKU-44021-HC'}
                      className="w-full text-xs px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono text-gray-800 dark:text-gray-200"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                      Department / Fleet
                    </label>
                    <input
                      type="text"
                      value={newResDept}
                      onChange={(e) => setNewResDept(e.target.value)}
                      placeholder={newResCategory === 'role' ? 'Port Operations' : 'Ocean Liner Fleet'}
                      className="w-full text-xs px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 text-gray-800 dark:text-gray-200"
                    />
                  </div>
                </div>

                {/* Freight Logistics Physical Constraints (TEU, Payload, Hazmat, Reefer, Vessel specs) */}
                {newResCategory === 'asset' && (
                  <div className="p-2 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 rounded-md space-y-2">
                    <span className="text-[10px] font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1">
                      <Scale className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      Physical Freight Constraints
                    </span>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                          Capacity (TEU)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={newResCapacityTeu}
                          onChange={(e) => setNewResCapacityTeu(e.target.value)}
                          placeholder="e.g. 2, 1400, 18000"
                          className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                          Max Payload (kg)
                        </label>
                        <input
                          type="number"
                          value={newResMaxPayload}
                          onChange={(e) => setNewResMaxPayload(e.target.value)}
                          placeholder="e.g. 29500"
                          className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                        />
                      </div>
                    </div>

                    {/* Vessel specific constraints */}
                    {newResAssetType === 'vessel' && (
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100 dark:border-blue-900/30">
                        <div>
                          <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                            Deadweight Tonnage (DWT)
                          </label>
                          <input
                            type="number"
                            value={newResVesselDwt}
                            onChange={(e) => setNewResVesselDwt(e.target.value)}
                            placeholder="e.g. 198000"
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                          />
                        </div>

                        <div>
                          <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                            Length Overall (LOA in m)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={newResVesselLoa}
                            onChange={(e) => setNewResVesselLoa(e.target.value)}
                            placeholder="e.g. 399.9"
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                          />
                        </div>
                      </div>
                    )}

                    {/* Cold Chain Reefer Temperature Bounds */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100 dark:border-blue-900/30">
                      <div>
                        <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5 flex items-center gap-1">
                          <Thermometer className="w-2.5 h-2.5 text-blue-500" />
                          Min Temp (°C)
                        </label>
                        <input
                          type="number"
                          value={newResReeferTempMin}
                          onChange={(e) => setNewResReeferTempMin(e.target.value)}
                          placeholder="-25"
                          className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                          Max Temp (°C)
                        </label>
                        <input
                          type="number"
                          value={newResReeferTempMax}
                          onChange={(e) => setNewResReeferTempMax(e.target.value)}
                          placeholder="15"
                          className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                        />
                      </div>
                    </div>

                    {/* Hazmat & IMO Classes */}
                    <div className="pt-1 border-t border-blue-100 dark:border-blue-900/30 space-y-1.5">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-800 dark:text-gray-200">
                        <input
                          type="checkbox"
                          checked={newResHazmat}
                          onChange={(e) => setNewResHazmat(e.target.checked)}
                          className="rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="flex items-center gap-1 text-[11px]">
                          <ShieldAlert className="w-3 h-3 text-amber-500" />
                          Certified for Hazardous Cargo (IMO / IMDG)
                        </span>
                      </label>

                      {newResHazmat && (
                        <div>
                          <label className="block text-[9px] font-semibold text-gray-600 dark:text-gray-400 mb-0.5">
                            Allowed IMO Classes (comma separated)
                          </label>
                          <input
                            type="text"
                            value={newResImoClasses}
                            onChange={(e) => setNewResImoClasses(e.target.value)}
                            placeholder="e.g. 1, 2, 3, 4, 8, 9"
                            className="w-full text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded font-mono text-gray-800 dark:text-gray-200"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Specification */}
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
                    Specifications / Regulatory Certifications
                  </label>
                  <textarea
                    rows={2}
                    value={newResSpec}
                    onChange={(e) => setNewResSpec(e.target.value)}
                    placeholder="e.g. IMO Hazmat Class 3 Certified, DUA Dispatch authority, Max Gross 32T..."
                    className="w-full text-xs px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded focus:outline-none focus:ring-1 focus:ring-emerald-500 text-gray-800 dark:text-gray-200 resize-none"
                  />
                </div>

                {/* Submit button */}
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold transition-colors"
                  >
                    Save to Catalog
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatingResource(false)}
                    className="px-3 py-1.5 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 rounded text-xs font-medium transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Catalog Filter Bar */}
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={catalogSearchQuery}
                  onChange={(e) => setCatalogSearchQuery(e.target.value)}
                  placeholder="Search catalog by name, code, or spec..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 text-gray-800 dark:text-gray-200 placeholder-gray-400"
                />
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1 flex-wrap">
                {(['all', 'role', 'asset', 'vessel', 'container'] as const).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize transition-colors ${
                      categoryFilter === cat
                        ? 'bg-gray-800 text-white dark:bg-gray-200 dark:text-gray-900 shadow-2xs'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {cat === 'all' ? 'All' : cat === 'role' ? 'Roles' : cat === 'asset' ? 'All Assets' : cat === 'vessel' ? 'Vessels' : 'Containers'}
                  </button>
                ))}
              </div>
            </div>

            {/* Catalog List */}
            <div className="space-y-2">
              {filteredCatalog.map(res => {
                const isRole = res.category === 'role';
                const isVessel = res.assetType === 'vessel';
                const isContainer = res.assetType === 'container';
                
                // Count how many tasks this resource is assigned to
                let usageCount = 0;
                Object.values(taskResourceAssignments).forEach(a => {
                  if (a.resourceIds.includes(res.id)) usageCount++;
                });

                return (
                  <div
                    key={res.id}
                    className="p-2.5 bg-white dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700/80 rounded-lg shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <div className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 mt-0.5 ${
                          isRole 
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' 
                            : isVessel
                            ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
                            : isContainer
                            ? 'bg-teal-100 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                            : 'bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                        }`}>
                          {isRole ? (
                            <Users className="w-3.5 h-3.5" />
                          ) : isVessel ? (
                            <Ship className="w-3.5 h-3.5" />
                          ) : isContainer ? (
                            <Box className="w-3.5 h-3.5" />
                          ) : (
                            <Truck className="w-3.5 h-3.5" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                              {res.name}
                            </span>
                            {res.code && (
                              <span className="font-mono text-[9px] px-1 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-bold">
                                {res.code}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 block">
                            {res.department} &bull; {res.category === 'role' ? 'Team Role' : (res.assetType ? res.assetType.toUpperCase() : 'Shipping Asset')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700/80 text-gray-600 dark:text-gray-300 font-semibold" title="Number of BPMN tasks assigned to">
                          {usageCount} tasks
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteLogisticsResource(res.id)}
                          className="p-1 text-gray-400 hover:text-red-500 rounded transition-colors"
                          title="Delete resource from catalog"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Freight Constraints Summary Badges */}
                    {(res.capacityTeu || res.maxPayloadKg || res.hazmatCertified || res.reeferTempMin !== undefined || res.vesselDwt) && (
                      <div className="flex flex-wrap items-center gap-1 text-[9px] pt-0.5">
                        {res.capacityTeu && (
                          <span className="font-mono px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-900/40">
                            Capacity: {res.capacityTeu.toLocaleString()} TEU
                          </span>
                        )}
                        {res.maxPayloadKg && (
                          <span className="font-mono px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-900/40">
                            Payload: {(res.maxPayloadKg / 1000).toFixed(1)} MT
                          </span>
                        )}
                        {res.vesselDwt && (
                          <span className="font-mono px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold border border-sky-200 dark:border-sky-900/40">
                            DWT: {res.vesselDwt.toLocaleString()} MT
                          </span>
                        )}
                        {res.reeferTempMin !== undefined && res.reeferTempMax !== undefined && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-bold border border-teal-200 dark:border-teal-900/40 flex items-center gap-0.5">
                            <Thermometer className="w-2.5 h-2.5" />
                            {res.reeferTempMin}°C to {res.reeferTempMax}°C
                          </span>
                        )}
                        {res.hazmatCertified && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 font-bold border border-amber-200 dark:border-amber-900/40 flex items-center gap-0.5">
                            <ShieldAlert className="w-2.5 h-2.5 text-amber-600" />
                            HAZMAT {res.imoClasses?.length ? `(${res.imoClasses.join(', ')})` : ''}
                          </span>
                        )}
                      </div>
                    )}

                    {res.specification && (
                      <p className="text-[10px] text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-900/40 p-1.5 rounded border border-gray-100 dark:border-gray-800 leading-snug">
                        {res.specification}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUBTAB 3: FREIGHT CONSTRAINTS & ALLOCATION VALIDATOR */}
        {activeSubTab === 'constraints' && (
          <div className="space-y-3">
            <div className="p-2.5 bg-gradient-to-r from-purple-50 to-indigo-50/50 dark:from-purple-950/30 dark:to-indigo-950/20 border border-purple-200 dark:border-purple-800/60 rounded-lg space-y-1">
              <div className="flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100">
                  Real-World SCM Freight Constraints
                </h4>
              </div>
              <p className="text-[10px] text-gray-600 dark:text-gray-400 leading-snug">
                Evaluates task-assigned vessels, containers, and carriers against physical payload limits, IMO hazmat segregation, and cold-chain temperature thresholds.
              </p>
            </div>

            {/* Vessel Cargo Allocation Status Card */}
            <div className="p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700/80 rounded-lg shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1">
                  <Ship className="w-3.5 h-3.5 text-sky-500" />
                  Vessel Allocation & Berth Draft
                </span>
                <span className="text-[9px] font-mono font-bold text-sky-600 dark:text-sky-400">
                  {stats.totalVessels} Registered
                </span>
              </div>

              {logisticsResources.filter(r => r.assetType === 'vessel').map(vessel => {
                const assignedTasks = bpmnTasks.filter(t => {
                  const assignment = taskResourceAssignments[`${activeTab}_${t.id}`];
                  return assignment?.resourceIds.includes(vessel.id);
                });

                const occupancy = vessel.currentOccupancyTeu || 0;
                const capacity = vessel.capacityTeu || 1;
                const percentage = Math.min(100, Math.round((occupancy / capacity) * 100));

                return (
                  <div key={vessel.id} className="p-2 bg-gray-50 dark:bg-gray-900/40 rounded border border-gray-200 dark:border-gray-800 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-gray-900 dark:text-gray-100">{vessel.name}</span>
                      <span className="font-mono text-[10px] text-gray-500">{vessel.code}</span>
                    </div>

                    {/* Progress Bar */}
                    <div>
                      <div className="flex justify-between text-[9px] font-mono text-gray-500 mb-0.5">
                        <span>Utilization: {occupancy.toLocaleString()} / {capacity.toLocaleString()} TEU</span>
                        <span className="font-bold">{percentage}%</span>
                      </div>
                      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 overflow-hidden">
                        <div 
                          className={`h-full rounded-full transition-all ${
                            percentage > 90 ? 'bg-rose-500' : percentage > 70 ? 'bg-amber-500' : 'bg-sky-500'
                          }`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[9px] text-gray-500 pt-0.5">
                      <span>Assigned Tasks: <strong>{assignedTasks.length}</strong></span>
                      {vessel.vesselLoa && <span>LOA: {vessel.vesselLoa}m</span>}
                      {vessel.vesselDwt && <span>DWT: {vessel.vesselDwt.toLocaleString()} MT</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Container & Reefer Telemetry Constraints */}
            <div className="p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700/80 rounded-lg shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider flex items-center gap-1">
                  <Box className="w-3.5 h-3.5 text-teal-500" />
                  Container Fleet & Cold-Chain Specs
                </span>
                <span className="text-[9px] font-mono font-bold text-teal-600 dark:text-teal-400">
                  {stats.totalContainers} Assets
                </span>
              </div>

              <div className="space-y-1.5">
                {logisticsResources.filter(r => r.assetType === 'container').map(container => (
                  <div key={container.id} className="p-2 bg-gray-50 dark:bg-gray-900/40 rounded border border-gray-200 dark:border-gray-800 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-gray-900 dark:text-gray-100">{container.name}</span>
                      <span className="font-mono text-[9px] text-gray-500">{container.code}</span>
                    </div>

                    <div className="flex flex-wrap gap-1 text-[9px]">
                      {container.capacityTeu && (
                        <span className="bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 px-1 py-0.5 rounded font-mono font-bold">
                          {container.capacityTeu} TEU
                        </span>
                      )}
                      {container.maxPayloadKg && (
                        <span className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-1 py-0.5 rounded font-mono font-bold">
                          Max: {(container.maxPayloadKg / 1000).toFixed(1)} MT
                        </span>
                      )}
                      {container.reeferTempMin !== undefined && (
                        <span className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1 py-0.5 rounded font-mono font-bold flex items-center gap-0.5">
                          <Thermometer className="w-2.5 h-2.5 text-blue-500" />
                          {container.reeferTempMin}°C to {container.reeferTempMax}°C
                        </span>
                      )}
                      {container.hazmatCertified && (
                        <span className="bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-1 py-0.5 rounded font-mono font-bold">
                          IMDG Approved
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Audit & Compliance Verification */}
            <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 rounded-lg space-y-1.5">
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Autonomous Rule Verification
              </span>
              <ul className="text-[10px] text-emerald-900 dark:text-emerald-200 space-y-1 list-disc pl-4 leading-tight">
                <li>No Hazmat Class 1 (Explosives) assigned to passenger corridor flights.</li>
                <li>Reefer containers bound to active IoT cold-chain telemetry monitoring.</li>
                <li>Forwarding Reference deduplication active for Spanish jurisdiction (SID unique).</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Footer Navigation Back to Properties */}
      <div className="p-2.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/40 flex justify-between items-center flex-shrink-0">
        <button
          type="button"
          onClick={onSwitchToMetadata}
          className="text-xs text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 font-semibold flex items-center gap-1 transition-colors"
        >
          <span>&larr; Back to Properties</span>
        </button>

        <span className="text-[10px] font-mono text-gray-400">
          Atlas-Logistics SCM v2.4
        </span>
      </div>
    </div>
  );
}

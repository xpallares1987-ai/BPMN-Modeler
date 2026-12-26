import React, { useState, useMemo } from 'react';
import { DashboardEmptySvg } from '../illustrations/EmptyStates';
import { useTranslation } from 'react-i18next';
import { EXAMPLES } from '../../data/schemas';
import { 
  FileCode2, 
  GitMerge, 
  FileText, 
  CheckCircle2, 
  LayoutTemplate, 
  Star, 
  Download, 
  Globe, 
  AlertTriangle, 
  FileWarning, 
  Eye, 
  Search, 
  Library, 
  PanelLeft, 
  Sparkles, 
  ArrowUpRight, 
  Ship, 
  FileCheck2, 
  Layers, 
  Tag, 
  BookOpen 
} from 'lucide-react';
import { ModelType, Template } from '../../lib/storage';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../lib/db';
import TemplateLibrarySidebar from '../shared/TemplateLibrarySidebar';
import { getFreightTemplates, FreightTemplateMeta } from '../../data/freightTemplates';
import { 
  TemplateThumbnail, 
  FclBookingThumbnail, 
  BillOfLadingThumbnail, 
  PortOperationsThumbnail 
} from '../illustrations/TemplateThumbnails';
import { isSafeRasterDataUrl, sanitizeSvgMarkup } from '../../lib/uploadSanitizer';
import { HomeSqliteCommandWidget } from './HomeSqliteCommandWidget';
import UnifiedExecutiveOverview from './UnifiedExecutiveOverview';

interface DashboardHomeProps {
  onSelectTemplate: (type: ModelType, data: string, name: string) => void;
  onNavigateTab?: (tab: string) => void;
}


interface FeaturedCardProps {
  color: 'indigo' | 'blue' | 'emerald';
  badgeText: string;
  subIcon: React.ReactNode;
  subText: string;
  title: string;
  description: string;
  thumbnailNode?: React.ReactNode;
  onClick: () => void;
}

const FeaturedCard: React.FC<FeaturedCardProps> = ({
  color,
  badgeText,
  subIcon,
  subText,
  title,
  description,
  thumbnailNode,
  onClick
}) => {
  const colorMap = {
    indigo: {
      bg: 'from-indigo-900 to-indigo-950 border-indigo-800',
      blur: 'bg-indigo-600/20',
      badgeBg: 'bg-indigo-800/80 text-indigo-200 border-indigo-700',
      subText: 'text-indigo-300',
      titleHover: 'group-hover:text-indigo-200',
      desc: 'text-indigo-200/90',
      btn: 'bg-indigo-500 hover:bg-indigo-400'
    },
    blue: {
      bg: 'from-blue-900 to-blue-950 border-blue-800',
      blur: 'bg-blue-600/20',
      badgeBg: 'bg-blue-800/80 text-blue-200 border-blue-700',
      subText: 'text-blue-300',
      titleHover: 'group-hover:text-blue-200',
      desc: 'text-blue-200/90',
      btn: 'bg-blue-500 hover:bg-blue-400'
    },
    emerald: {
      bg: 'from-emerald-900 to-emerald-950 border-emerald-800',
      blur: 'bg-emerald-600/20',
      badgeBg: 'bg-emerald-800/80 text-emerald-200 border-emerald-700',
      subText: 'text-emerald-300',
      titleHover: 'group-hover:text-emerald-200',
      desc: 'text-emerald-200/90',
      btn: 'bg-emerald-500 hover:bg-emerald-400'
    }
  };

  const styles = colorMap[color];

  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${styles.bg} text-white rounded-xl p-5 shadow-sm border flex flex-col justify-between group`}>
      <div className={`absolute top-0 right-0 -mr-6 -mt-6 w-28 h-28 ${styles.blur} rounded-full blur-xl pointer-events-none`} />
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={`text-[10px] font-bold uppercase tracking-wider ${styles.badgeBg} px-2 py-0.5 rounded border`}>
            {badgeText}
          </span>
          <span className={`text-[10px] ${styles.subText} flex items-center space-x-1`}>
            {subIcon}
            <span>{subText}</span>
          </span>
        </div>

        {/* FEATURED TEMPLATE THUMBNAIL */}
        {thumbnailNode && (
          <div className="w-full h-28 my-2 rounded-lg overflow-hidden border border-white/10 shadow-inner group-hover:scale-[1.01] transition-transform duration-200">
            {thumbnailNode}
          </div>
        )}

        <h3 className={`text-base font-bold text-white mb-1 ${styles.titleHover} transition-colors`}>
          {title}
        </h3>
        <p className={`text-xs ${styles.desc} line-clamp-2 mb-3`}>
          {description}
        </p>
      </div>
      <button
        onClick={onClick}
        className={`w-full inline-flex items-center justify-center space-x-2 py-2 ${styles.btn} text-white rounded-lg text-xs font-bold transition-all shadow-xs`}
      >
        <span>Pre-populate Modeler</span>
        <ArrowUpRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export default function DashboardHome({ onSelectTemplate, onNavigateTab }: DashboardHomeProps) {
  const user = { name: "Admin", role: "Admin" };
  const { t } = useTranslation();
  const [activeFilter, setActiveFilter] = useState<'all' | 'bpmn' | 'dmn' | 'form'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  
  const rawTemplates = useWorkspaceStore(state => state.templates);
  const localTemplates = useMemo(() => rawTemplates.filter(t => t.isPublished), [rawTemplates]);
  const freightMetadataList = useMemo(() => getFreightTemplates(), []);
  
  const seedTemplates: Template[] = useMemo(() => {
    return freightMetadataList.map(meta => ({
      id: meta.id,
      name: meta.name,
      type: meta.type,
      author: meta.author,
      rating: meta.rating,
      downloads: meta.downloads,
      version: meta.standards?.[0] || '1.0.0',
      description: meta.description,
      data: meta.data,
      timestamp: Date.now()
    }));
  }, [freightMetadataList]);
  
  const templates = useMemo(() => [
    ...localTemplates,
    ...seedTemplates
  ], [localTemplates, seedTemplates]);

  const templateIdsStr = templates.map(t => t.id).join(',');
  const payloads = useLiveQuery(
    () => {
      const ids = templateIdsStr.split(',');
      return db.payloads.where('id').anyOf(ids).toArray();
    },
    [templateIdsStr]
  ) || [];

  const payloadMap = useMemo(() => new Map(payloads.map(p => [p.id, p])), [payloads]);

  const filteredTemplates = useMemo(() => {
    return templates.filter(t => {
      const matchesFilter = activeFilter === 'all' || t.type === activeFilter;
      const matchesSearch = t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (t.description && t.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesFilter && matchesSearch;
    }).map(t => {
      const payload = payloadMap.get(t.id);
      return { ...t, data: t.data || payload?.data, svg: t.svg || payload?.svg };
    });
  }, [templates, activeFilter, searchQuery, payloadMap]);

  const getIcon = (type: string) => {
    switch(type) {
      case 'bpmn': return <GitMerge className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />;
      case 'dmn': return <FileCode2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
      case 'form': return <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />;
      default: return <LayoutTemplate className="w-5 h-5 text-gray-600 dark:text-gray-400" />;
    }
  };

  const getBadgeColor = (type: string) => {
    switch(type) {
      case 'bpmn': return 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
      case 'dmn': return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
      case 'form': return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
      default: return 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700';
    }
  };

  const getTemplateMetadata = (template: any) => {
    if (!template.data) return [];
    if (template.type === 'bpmn') {
      const tasks = (template.data.match(/<bpmn:[a-zA-Z]*Task/g) || []).length;
      const gateways = (template.data.match(/<bpmn:[a-zA-Z]*Gateway/g) || []).length;
      const events = (template.data.match(/<bpmn:[a-zA-Z]*Event/g) || []).length;
      return [
        { label: 'Total Tasks', value: tasks },
        { label: 'Decision Gateways', value: gateways },
        { label: 'Process Events', value: events }
      ];
    } else if (template.type === 'dmn') {
      const tables = (template.data.match(/<decisionTable/g) || []).length;
      const rules = (template.data.match(/<rule/g) || []).length;
      const inputs = (template.data.match(/<input /g) || []).length;
      return [
        { label: 'Decision Tables', value: tables },
        { label: 'Rules Evaluated', value: rules },
        { label: 'Input Parameters', value: inputs }
      ];
    } else if (template.type === 'form') {
      try {
        const parsed = JSON.parse(template.data);
        const fields = parsed.components ? parsed.components.length : 0;
        return [
          { label: 'Form Components', value: fields },
          { label: 'Schema Version', value: parsed.schemaVersion || '1.0' }
        ];
      } catch (e) {
        return [];
      }
    }
    return [];
  };

  const validateTemplate = (template: any): { valid: boolean, error?: string } => {
    if (!template.data) return { valid: false, error: 'Empty template data' };
    
    if (template.type === 'form') {
      try {
        const parsed = JSON.parse(template.data);
        if (!parsed || typeof parsed !== 'object') return { valid: false, error: 'Invalid JSON structure' };
      } catch (e) {
        return { valid: false, error: 'Malformed JSON syntax' };
      }
    } else if (template.type === 'bpmn' || template.type === 'dmn') {
      if (typeof template.data !== 'string' || !template.data.includes('<')) {
        return { valid: false, error: 'Missing or invalid XML syntax' };
      }
    }
    
    return { valid: true };
  };

  const handleUseTemplate = (type: ModelType, data: string, name: string) => {
    setSelectedTemplateId(name);
    useWorkspaceStore.getState().saveSnapshot(type, data, user.name, `Created from template: ${name}`);
    onSelectTemplate(type, data, name);
  };

  const handleExportTemplate = (template: any) => {
    try {
      const dataStr = JSON.stringify(template, null, 2);
      const blob = new Blob( [dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${template.id || template.type}-template.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export template', err);
    }
  };

  // Quick starter templates for top banner
  const bookingFlowTemplate = useMemo(() => freightMetadataList.find(t => t.id === 'fcl-export'), [freightMetadataList]);
  const billOfLadingTemplate = useMemo(() => freightMetadataList.find(t => t.id === 'bill-of-lading'), [freightMetadataList]);
  const portOperationsTemplate = useMemo(() => freightMetadataList.find(t => t.id === 'cross-dock-transshipment'), [freightMetadataList]);

  return (
    <div className="w-full h-full flex overflow-hidden bg-gray-50/60 dark:bg-gray-950 animate-fade-in">
      {/* TEMPLATE LIBRARY SIDEBAR */}
      <TemplateLibrarySidebar
        isOpen={isSidebarOpen}
        onToggleOpen={() => setIsSidebarOpen(!isSidebarOpen)}
        onSelectTemplate={(type, data, name) => handleUseTemplate(type, data, name)}
        selectedTemplateId={selectedTemplateId}
      />

      {/* MAIN DASHBOARD CONTENT AREA */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 relative">
        <div className="max-w-6xl mx-auto space-y-6 pb-12">
          {/* HEADER BAR */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="flex items-center space-x-3">
                {!isSidebarOpen && (
                  <button
                    onClick={() => setIsSidebarOpen(true)}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-semibold hover:bg-gray-100 dark:hover:bg-gray-700 shadow-xs transition-colors"
                    title="Open Template Library Sidebar"
                  >
                    <PanelLeft className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Template Library</span>
                    <span className="bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      {freightMetadataList.length}
                    </span>
                  </button>
                )}
                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                  Freight Forwarding Template Library
                </h1>
              </div>
              <p className="mt-1 text-gray-600 dark:text-gray-400 text-sm sm:text-base">
                Pre-populate the BPMN, DMN, and Form modelers with industry-standard logistics blueprints
              </p>
            </div>

            <div className="flex items-center space-x-2 text-xs text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 shadow-xs">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>DCSA, FIATA & Incoterms 2020 Compliant</span>
            </div>
          </div>

          {/* UNIFIED EXECUTIVE OVERVIEW */}
          <UnifiedExecutiveOverview onNavigateTab={(tab) => onNavigateTab?.(tab)} />

          {/* LIVE SQLITE OPERATIONS WIDGET */}
          <HomeSqliteCommandWidget />

          {/* FEATURED QUICK STARTER BANNER: BOOKING FLOW & BILL OF LADING */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            
            {/* 1. FCL BOOKING FLOW STARTER */}
            {bookingFlowTemplate && (
              <FeaturedCard
                color="indigo"
                badgeText="BPMN Process"
                subIcon={<Ship className="w-3 h-3" />}
                subText="Ocean Export"
                title="FCL Booking Flow"
                description="FCL Ocean Export booking lifecycle from initial request to carrier confirmation & container pickup."
                thumbnailNode={<FclBookingThumbnail className="w-full h-full object-cover" />}
                onClick={() => handleUseTemplate(bookingFlowTemplate.type, bookingFlowTemplate.data, bookingFlowTemplate.name)}
              />
            )}


            


            
            {/* 2. BILL OF LADING ISSUANCE STARTER */}
            {billOfLadingTemplate && (
              <FeaturedCard
                color="blue"
                badgeText="Form Schema"
                subIcon={<FileCheck2 className="w-3 h-3" />}
                subText="FIATA FBL"
                title="Bill of Lading Issuance"
                description="Multimodal Original B/L schema with Shipper, Consignee, Vessel/Voyage, POL/POD, and Seals."
                thumbnailNode={<BillOfLadingThumbnail className="w-full h-full object-cover" />}
                onClick={() => handleUseTemplate(billOfLadingTemplate.type, billOfLadingTemplate.data, billOfLadingTemplate.name)}
              />
            )}


            
            {/* 3. PORT & TERMINAL OPERATIONS STARTER */}
            {portOperationsTemplate && (
              <FeaturedCard
                color="emerald"
                badgeText="BPMN Process"
                subIcon={<Ship className="w-3 h-3" />}
                subText="Terminal Ops"
                title="Port Operations & Transshipment"
                description="Quayside STS gantry crane workflows, cross-docking, berth allocation, and container staging."
                thumbnailNode={<PortOperationsThumbnail className="w-full h-full object-cover" />}
                onClick={() => handleUseTemplate(portOperationsTemplate.type, portOperationsTemplate.data, portOperationsTemplate.name)}
              />
            )}

          </div>

          {/* FILTER AND SEARCH CONTROLS */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0 border-b border-gray-200 dark:border-gray-800 pb-4 pt-2">
            <div className="flex space-x-2 flex-wrap gap-y-2">
              <button 
                onClick={() => setActiveFilter('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeFilter === 'all' 
                    ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                All Blueprints ({templates.length})
              </button>
              <button 
                onClick={() => setActiveFilter('bpmn')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeFilter === 'bpmn' 
                    ? 'bg-indigo-600 text-white' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                BPMN Processes
              </button>
              <button 
                onClick={() => setActiveFilter('dmn')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeFilter === 'dmn' 
                    ? 'bg-emerald-600 text-white' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                DMN Decision Tables
              </button>
              <button 
                onClick={() => setActiveFilter('form')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeFilter === 'form' 
                    ? 'bg-blue-600 text-white' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                Form Schemas
              </button>
            </div>
            
            <div className="relative w-full sm:w-72">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="text"
                placeholder="Search templates, tags, standards..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block w-full pl-9 pr-3 py-1.5 border border-gray-200 dark:border-gray-700 rounded-lg leading-5 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:text-xs transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* TEMPLATES GRID */}
          {filteredTemplates.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 text-center w-full col-span-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm min-h-[360px]">
              <DashboardEmptySvg />
              <h3 className="mt-6 text-lg font-bold text-gray-900 dark:text-white">No freight templates found</h3>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                We couldn't find any templates matching your search criteria. Try searching for "Booking", "Bill of Lading", or "Customs".
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setActiveFilter('all');
                }}
                className="mt-4 px-4 py-2 bg-gray-900 dark:bg-blue-600 text-white rounded-lg text-xs font-semibold"
              >
                Reset Search Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredTemplates.map(template => {
                const { valid, error } = validateTemplate(template);

                return (
                  <div 
                    key={`${template.type}-${template.id}`} 
                    className={`relative overflow-hidden bg-white dark:bg-gray-900 border ${
                      valid ? 'border-gray-200 dark:border-gray-800 hover:border-blue-400 dark:hover:border-blue-600' : 'border-red-200 dark:border-red-900/50'
                    } rounded-xl p-5 shadow-xs ${valid ? 'hover:shadow-md' : ''} transition-all group flex flex-col justify-between h-full`}
                  >
                    <div>
                      {/* CARD TOP BAR */}
                      <div className="flex justify-between items-start mb-3">
                        <div className={`p-2.5 rounded-lg transition-colors ${
                          valid ? 'bg-gray-50 dark:bg-gray-800 group-hover:bg-blue-50 dark:group-hover:bg-blue-950/60' : 'bg-red-50 dark:bg-red-950/50'
                        }`}>
                          {valid ? getIcon(template.type) : <AlertTriangle className="w-5 h-5 text-red-500" />}
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getBadgeColor(template.type)} uppercase tracking-wider`}>
                          {template.type}
                        </span>
                      </div>

                      {/* CARD TITLE & DESCRIPTION */}
                      <h3 className={`text-sm font-bold mb-1.5 transition-colors ${
                        valid ? 'text-gray-900 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400' : 'text-red-700 dark:text-red-400'
                      }`}>
                        {template.name}
                      </h3>
                      
                      {valid ? (
                        <>
                          <div className="w-full h-32 mb-3 bg-gray-950 border border-gray-100 dark:border-gray-800 rounded-lg overflow-hidden relative flex items-center justify-center group-hover:scale-[1.01] transition-transform">
                            {(() => {
                              if (isSafeRasterDataUrl(template.svg)) {
                                return <img src={template.svg} alt={template.name} className="w-full h-full object-contain" />;
                              }
                              const safeInlineSvg = template.svg ? sanitizeSvgMarkup(template.svg) : '';
                              if (safeInlineSvg) {
                                return (
                                  <div
                                    dangerouslySetInnerHTML={{ __html: safeInlineSvg }}
                                    className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
                                  />
                                );
                              }
                              return <TemplateThumbnail templateId={template.id} type={template.type} className="w-full h-full" />;
                            })()}
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 line-clamp-2 leading-relaxed">
                            {template.description || t('dashboard.template_desc', { type: template.type.toUpperCase(), name: template.name })}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-red-500 dark:text-red-400 mb-3">
                          Template is malformed or missing assets: {error}
                        </p>
                      )}
                    </div>

                    {/* CARD FOOTER */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                        <div className="flex items-center space-x-1 truncate max-w-[150px]">
                          <Globe className="w-3 h-3 text-blue-500" />
                          <span className="font-medium text-gray-700 dark:text-gray-300 truncate">{template.author || 'Logistics Standards'}</span>
                        </div>
                        <div className="flex items-center space-x-2.5 flex-shrink-0">
                          <span className="flex items-center text-amber-500">
                            <Star className="w-3 h-3 mr-0.5 fill-current" />
                            {(template.rating || 4.8).toFixed(1)}
                          </span>
                          <span className="flex items-center">
                            <Download className="w-3 h-3 mr-0.5" />
                            {template.downloads || 1200}
                          </span>
                        </div>
                      </div>
                      
                      {valid ? (
                        <button 
                          onClick={() => handleUseTemplate(template.type, template.data ?? '', template.name)}
                          className="w-full flex items-center justify-center space-x-1.5 py-2 bg-gray-900 dark:bg-blue-600 hover:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-all shadow-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Pre-populate Modeler</span>
                        </button>
                      ) : (
                        <button 
                          disabled
                          className="w-full flex items-center justify-center space-x-2 py-2 bg-gray-100 dark:bg-gray-800 text-gray-400 rounded-lg text-xs font-semibold cursor-not-allowed"
                        >
                          <FileWarning className="w-3.5 h-3.5" />
                          <span>Unavailable</span>
                        </button>
                      )}
                    </div>

                    {/* HOVER PREVIEW OVERLAY */}
                    {valid && (
                      <div className="absolute inset-0 bg-white/98 dark:bg-gray-900/98 backdrop-blur-xs p-5 flex flex-col opacity-0 group-hover:opacity-100 transition-all duration-250 translate-y-2 group-hover:translate-y-0 pointer-events-none group-hover:pointer-events-auto z-10">
                        <div className="flex items-center space-x-2 mb-3">
                          <div className="p-1.5 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-md">
                            <Eye className="w-3.5 h-3.5" />
                          </div>
                          <h4 className="font-bold text-xs text-gray-900 dark:text-white">Blueprint Specifications</h4>
                        </div>
                        
                        <div className="flex-grow space-y-2">
                          {getTemplateMetadata(template).map(meta => (
                            <div key={meta.label} className="flex justify-between items-center text-xs border-b border-gray-100 dark:border-gray-800 pb-1.5">
                              <span className="text-gray-500 dark:text-gray-400 font-medium">{meta.label}</span>
                              <span className="font-bold text-gray-900 dark:text-gray-100 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded text-[11px]">{meta.value}</span>
                            </div>
                          ))}
                        </div>
                        
                        <div className="space-y-1.5 mt-3">
                          <button 
                            onClick={() => handleUseTemplate(template.type, template.data ?? '', template.name)}
                            className="w-full flex items-center justify-center space-x-1.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors shadow-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Pre-populate Modeler</span>
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleExportTemplate(template); }}
                            className="w-full flex items-center justify-center space-x-1.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-semibold hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-xs"
                          >
                            <Download className="w-3 h-3" />
                            <span>Export Template File</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      
    </div>
  );
}

import React, { useState, useMemo } from 'react';
import { 
  Library, 
  Search, 
  X, 
  GitMerge, 
  FileCode2, 
  FileText, 
  CheckCircle2, 
  Sparkles, 
  Ship, 
  Plane, 
  ShieldCheck, 
  Flame, 
  DollarSign, 
  Layers, 
  BookOpen, 
  ChevronRight, 
  ArrowUpRight, 
  PanelLeftClose, 
  PanelLeft, 
  Info, 
  Star, 
  Download, 
  Tag, 
  Check, 
  Code2, 
  Eye
} from 'lucide-react';
import { ModelType } from '../../lib/storage';
import { FreightTemplateMeta, FreightCategory, FREIGHT_CATEGORIES, getFreightTemplates } from '../../data/freightTemplates';
import { TemplateThumbnail } from '../illustrations/TemplateThumbnails';

interface TemplateLibrarySidebarProps {
  onSelectTemplate: (type: ModelType, data: string, name: string) => void;
  selectedTemplateId?: string | null;
  isOpen: boolean;
  onToggleOpen: () => void;
  className?: string;
}

export default function TemplateLibrarySidebar({
  onSelectTemplate,
  selectedTemplateId,
  isOpen,
  onToggleOpen,
  className = ''
}: TemplateLibrarySidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTypeFilter, setActiveTypeFilter] = useState<'all' | 'bpmn' | 'dmn' | 'form'>('all');
  const [activeCategory, setActiveCategory] = useState<FreightCategory>('all');
  const [previewTemplate, setPreviewTemplate] = useState<FreightTemplateMeta | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [hoveredTemplateId, setHoveredTemplateId] = useState<string | null>(null);

  const allTemplates = useMemo(() => getFreightTemplates(), []);

  // Filter templates based on search, type, and category
  const filteredTemplates = useMemo(() => {
    return allTemplates.filter(template => {
      // Type filter
      if (activeTypeFilter !== 'all' && template.type !== activeTypeFilter) {
        return false;
      }
      // Category filter
      if (activeCategory !== 'all' && template.category !== activeCategory) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = template.name.toLowerCase().includes(query);
        const matchesDesc = template.description.toLowerCase().includes(query);
        const matchesTags = template.tags.some(tag => tag.toLowerCase().includes(query));
        const matchesCategory = template.categoryLabel.toLowerCase().includes(query);
        const matchesStandards = template.standards?.some(s => s.toLowerCase().includes(query));
        return matchesName || matchesDesc || matchesTags || matchesCategory || matchesStandards;
      }
      return true;
    });
  }, [allTemplates, activeTypeFilter, activeCategory, searchQuery]);

  // Featured common templates for quick access (Booking Flow, Bill of Lading, Incoterms, etc.)
  const featuredTemplates = useMemo(() => {
    return allTemplates.filter(t => t.isFeatured);
  }, [allTemplates]);

  // Count by type
  const counts = useMemo(() => {
    return {
      all: allTemplates.length,
      bpmn: allTemplates.filter(t => t.type === 'bpmn').length,
      dmn: allTemplates.filter(t => t.type === 'dmn').length,
      form: allTemplates.filter(t => t.type === 'form').length,
    };
  }, [allTemplates]);

  const handlePrepopulate = (template: FreightTemplateMeta) => {
    onSelectTemplate(template.type, template.data, template.name);
  };

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'BookOpen': return <BookOpen className="w-3.5 h-3.5" />;
      case 'Ship': return <Ship className="w-3.5 h-3.5" />;
      case 'Plane': return <Plane className="w-3.5 h-3.5" />;
      case 'ShieldCheck': return <ShieldCheck className="w-3.5 h-3.5" />;
      case 'Flame': return <Flame className="w-3.5 h-3.5" />;
      case 'DollarSign': return <DollarSign className="w-3.5 h-3.5" />;
      default: return <Layers className="w-3.5 h-3.5" />;
    }
  };

  const getTypeBadge = (type: ModelType) => {
    switch (type) {
      case 'bpmn':
        return (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
            <GitMerge className="w-3 h-3" />
            <span>BPMN 2.0</span>
          </span>
        );
      case 'dmn':
        return (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
            <FileCode2 className="w-3 h-3" />
            <span>DMN 1.3</span>
          </span>
        );
      case 'form':
        return (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide uppercase bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
            <FileText className="w-3 h-3" />
            <span>Form Schema</span>
          </span>
        );
    }
  };

  const getTargetModelerLabel = (type: ModelType) => {
    switch (type) {
      case 'bpmn': return 'BPMN Modeler';
      case 'dmn': return 'DMN Table Editor';
      case 'form': return 'Form Builder';
    }
  };

  const handleCopySnippet = (template: FreightTemplateMeta) => {
    navigator.clipboard.writeText(template.data);
    setCopiedId(template.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <>
      {/* SIDEBAR CONTAINER */}
      <aside 
        className={`flex-shrink-0 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 transition-all duration-300 ease-in-out flex flex-col h-full z-20 ${
          isOpen ? 'w-80 sm:w-96' : 'w-0'
        } ${className} overflow-hidden`}
        aria-label="Freight Forwarding Template Library"
      >
        {isOpen && (
          <div className="flex flex-col h-full w-80 sm:w-96 min-w-[320px]">
            {/* SIDEBAR HEADER */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/90">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-sm">
                    <Library className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight">
                        Template Library
                      </h2>
                      <span className="bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-800">
                        {counts.all} Ready
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Freight forwarding processes & forms
                    </p>
                  </div>
                </div>

                <button
                  onClick={onToggleOpen}
                  className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  title="Collapse Template Library"
                  aria-label="Collapse Template Library"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>

              {/* SEARCH INPUT */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-gray-400">
                  <Search className="w-3.5 h-3.5" />
                </div>
                <input
                  type="text"
                  placeholder="Search 'Booking Flow', 'Bill of Lading'..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* TYPE FILTER TABS */}
              <div className="grid grid-cols-4 gap-1 mt-2.5 bg-gray-200/70 dark:bg-gray-800/70 p-0.5 rounded-lg text-[11px] font-medium">
                <button
                  onClick={() => setActiveTypeFilter('all')}
                  className={`py-1 rounded text-center transition-all ${
                    activeTypeFilter === 'all'
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white font-semibold shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  All ({counts.all})
                </button>
                <button
                  onClick={() => setActiveTypeFilter('bpmn')}
                  className={`py-1 rounded text-center transition-all ${
                    activeTypeFilter === 'bpmn'
                      ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                  }`}
                >
                  BPMN ({counts.bpmn})
                </button>
                <button
                  onClick={() => setActiveTypeFilter('dmn')}
                  className={`py-1 rounded text-center transition-all ${
                    activeTypeFilter === 'dmn'
                      ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                >
                  DMN ({counts.dmn})
                </button>
                <button
                  onClick={() => setActiveTypeFilter('form')}
                  className={`py-1 rounded text-center transition-all ${
                    activeTypeFilter === 'form'
                      ? 'bg-blue-600 text-white font-semibold shadow-xs'
                      : 'text-gray-600 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400'
                  }`}
                >
                  Forms ({counts.form})
                </button>
              </div>
            </div>

            {/* CATEGORY SELECTOR CHIPS */}
            <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800/80 bg-gray-50/40 dark:bg-gray-900/40 overflow-x-auto scrollbar-thin flex space-x-1.5">
              {FREIGHT_CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`whitespace-nowrap inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-all ${
                    activeCategory === cat.id
                      ? 'bg-gray-900 text-white dark:bg-blue-600 dark:text-white shadow-xs'
                      : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                  }`}
                  title={cat.description}
                >
                  {getCategoryIcon(cat.icon)}
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>

            {/* TEMPLATE LIST CONTENT */}
            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 p-3 space-y-3">
              {/* FEATURED QUICK-PICK SECTION (shown when viewing all or booking) */}
              {activeCategory === 'all' && !searchQuery && activeTypeFilter === 'all' && (
                <div className="space-y-2 pb-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider flex items-center space-x-1">
                      <Sparkles className="w-3 h-3 text-amber-500 fill-current" />
                      <span>Popular Freight Starters</span>
                    </span>
                    <span className="text-[10px] text-gray-400">1-Click Pre-populate</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {featuredTemplates.slice(0, 3).map(template => (
                      <div
                        key={`featured-${template.id}`}
                        className="group relative bg-gradient-to-r from-blue-50/50 to-indigo-50/40 dark:from-gray-800 dark:to-gray-800/80 border border-blue-200/80 dark:border-blue-900/50 rounded-lg p-2.5 hover:border-blue-400 dark:hover:border-blue-600 transition-all shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <div className="flex items-center space-x-1.5">
                            {getTypeBadge(template.type)}
                            {template.featuredBadge && (
                              <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                                {template.featuredBadge}
                              </span>
                            )}
                          </div>
                        </div>

                        <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-1">
                          {template.name}
                        </h4>

                        <p className="text-[11px] text-gray-600 dark:text-gray-300 line-clamp-2 mt-1 mb-2 leading-relaxed">
                          {template.description}
                        </p>

                        <div className="flex items-center justify-between pt-1.5 border-t border-blue-100 dark:border-gray-700/60">
                          <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
                            Pre-populates {getTargetModelerLabel(template.type)}
                          </span>

                          <button
                            onClick={() => handlePrepopulate(template)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-semibold transition-colors shadow-xs"
                          >
                            <span>Use Template</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LIST OF FILTERED TEMPLATES */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-1 text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                  <span>
                    Showing {filteredTemplates.length} of {allTemplates.length} templates
                  </span>
                  {activeCategory !== 'all' && (
                    <button
                      onClick={() => setActiveCategory('all')}
                      className="text-blue-600 dark:text-blue-400 hover:underline text-[10px]"
                    >
                      Clear category
                    </button>
                  )}
                </div>

                {filteredTemplates.length === 0 ? (
                  <div className="p-6 text-center bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-dashed border-gray-200 dark:border-gray-700">
                    <Library className="w-6 h-6 text-gray-400 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      No matching templates
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                      Try searching for "Booking", "Bill of Lading", or reset filters.
                    </p>
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setActiveTypeFilter('all');
                        setActiveCategory('all');
                      }}
                      className="mt-3 px-3 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs rounded text-gray-700 dark:text-gray-200 hover:bg-gray-100 transition-colors"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  filteredTemplates.map(template => {
                    const isSelected = selectedTemplateId === template.id;

                    return (
                      <div
                        key={template.id}
                        onMouseEnter={() => setHoveredTemplateId(template.id)}
                        onMouseLeave={() => setHoveredTemplateId(null)}
                        className={`group p-3 rounded-lg border relative transition-all ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-400 dark:border-blue-600 shadow-xs'
                            : 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-xs'
                        }`}
                      >
                        {/* THUMBNAIL POPOVER ON HOVER */}
                        {hoveredTemplateId === template.id && (
                          <div className="absolute left-full top-0 ml-3 w-72 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50 overflow-hidden animate-fade-in pointer-events-none hidden md:block">
                            <div className="h-36 bg-gray-950 w-full flex items-center justify-center border-b border-gray-100 dark:border-gray-800 relative overflow-hidden">
                              <TemplateThumbnail templateId={template.id} type={template.type} className="w-full h-full object-cover" />
                            </div>
                            <div className="p-3 bg-gray-50/90 dark:bg-gray-900">
                              <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mb-1">BLUEPRINT ICONOGRAPHY</p>
                              <p className="text-xs text-gray-800 dark:text-gray-200 font-semibold leading-snug">{template.name}</p>
                            </div>
                          </div>
                        )}
                        {/* HEADER: BADGES */}
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                            {getTypeBadge(template.type)}
                            <span className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded font-medium">
                              {template.categoryLabel}
                            </span>
                          </div>

                          <div className="flex items-center space-x-1 text-[10px] text-amber-500 font-semibold">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{template.rating.toFixed(1)}</span>
                          </div>
                        </div>

                        {/* TITLE */}
                        <h4 className="text-xs font-bold text-gray-900 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-snug">
                          {template.name}
                        </h4>

                        {/* DESCRIPTION */}
                        <p className="text-[11px] text-gray-600 dark:text-gray-300 line-clamp-2 mt-1 mb-2 leading-relaxed">
                          {template.description}
                        </p>

                        {/* TAGS */}
                        <div className="flex items-center flex-wrap gap-1 mb-2.5">
                          {template.tags.slice(0, 3).map((tag, idx) => (
                            <span
                              key={idx}
                              className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${
                                tag.toLowerCase().includes('booking') || tag.toLowerCase().includes('bill of lading')
                                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 font-semibold'
                                  : 'bg-gray-100 dark:bg-gray-700/60 text-gray-600 dark:text-gray-300'
                              }`}
                            >
                              #{tag}
                            </span>
                          ))}
                          {template.tags.length > 3 && (
                            <span className="text-[9px] text-gray-400">+{template.tags.length - 3}</span>
                          )}
                        </div>

                        {/* ACTIONS & PRE-POPULATE BUTTON */}
                        <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-700/70">
                          <button
                            onClick={() => setPreviewTemplate(template)}
                            className="inline-flex items-center space-x-1 text-[11px] text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200 font-medium py-1 px-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                            title="Inspect metadata and preview specification"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </button>

                          <button
                            onClick={() => handlePrepopulate(template)}
                            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-900 dark:bg-blue-600 hover:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-md text-xs font-semibold transition-all shadow-xs active:scale-98"
                            title={`Pre-populate ${getTargetModelerLabel(template.type)} with ${template.name}`}
                          >
                            <span>Pre-populate</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* SIDEBAR FOOTER */}
            <div className="p-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900 text-center">
              <p className="text-[10px] text-gray-500 dark:text-gray-400">
                Templates conform to DCSA, FIATA, IMO & Incoterms 2020
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* QUICK PREVIEW MODAL */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            {/* MODAL HEADER */}
            <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-start justify-between bg-gray-50/80 dark:bg-gray-900/80">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  {getTypeBadge(previewTemplate.type)}
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {previewTemplate.categoryLabel}
                  </span>
                </div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  {previewTemplate.name}
                </h3>
              </div>

              <button
                onClick={() => setPreviewTemplate(null)}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* MODAL BODY */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* BLUEPRINT ICONOGRAPHY HERO */}
              <div className="w-full h-44 bg-gray-950 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-800 flex items-center justify-center shadow-inner">
                <TemplateThumbnail templateId={previewTemplate.id} type={previewTemplate.type} className="w-full h-full object-cover" />
              </div>

              <div>
                <h5 className="font-bold text-gray-800 dark:text-gray-200 mb-1">Operational Description</h5>
                <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                  {previewTemplate.description}
                </p>
              </div>

              {/* SPECIFICATION GRID */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-gray-50 dark:bg-gray-800/60 p-3 rounded-lg border border-gray-100 dark:border-gray-700/60">
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Author</span>
                  <p className="font-semibold text-gray-800 dark:text-gray-200 truncate">{previewTemplate.author}</p>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Target Modeler</span>
                  <p className="font-semibold text-gray-800 dark:text-gray-200">{getTargetModelerLabel(previewTemplate.type)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Complexity</span>
                  <p className="font-semibold text-gray-800 dark:text-gray-200">{previewTemplate.complexity}</p>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Community Rating</span>
                  <p className="font-semibold text-amber-600 flex items-center space-x-0.5">
                    <Star className="w-3 h-3 fill-current" />
                    <span>{previewTemplate.rating.toFixed(1)} / 5.0</span>
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Downloads</span>
                  <p className="font-semibold text-gray-800 dark:text-gray-200">{previewTemplate.downloads.toLocaleString()}</p>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Standards</span>
                  <p className="font-semibold text-gray-800 dark:text-gray-200 truncate">
                    {previewTemplate.standards?.join(', ') || 'Standard'}
                  </p>
                </div>
              </div>

              {/* TAGS */}
              <div>
                <h5 className="font-bold text-gray-800 dark:text-gray-200 mb-1.5">Freight Domains & Keywords</h5>
                <div className="flex flex-wrap gap-1.5">
                  {previewTemplate.tags.map((tag, i) => (
                    <span key={i} className="px-2 py-0.5 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded text-[11px] font-medium border border-gray-200 dark:border-gray-700">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* DATA PREVIEW SNIPPET */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h5 className="font-bold text-gray-800 dark:text-gray-200">Schema / XML Source Preview</h5>
                  <button
                    onClick={() => handleCopySnippet(previewTemplate)}
                    className="inline-flex items-center space-x-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {copiedId === previewTemplate.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Code2 className="w-3 h-3" />}
                    <span>{copiedId === previewTemplate.id ? 'Copied XML/JSON' : 'Copy Source'}</span>
                  </button>
                </div>
                <div className="bg-gray-950 text-gray-200 p-3 rounded-lg font-mono text-[10px] max-h-36 overflow-y-auto leading-relaxed border border-gray-800">
                  <pre className="whitespace-pre-wrap break-all">
                    {previewTemplate.data.slice(0, 1000)}
                    {previewTemplate.data.length > 1000 ? '\n... (truncated)' : ''}
                  </pre>
                </div>
              </div>
            </div>

            {/* MODAL FOOTER */}
            <div className="p-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900 flex items-center justify-between">
              <button
                onClick={() => setPreviewTemplate(null)}
                className="px-4 py-2 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-semibold hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                Close
              </button>

              <button
                onClick={() => {
                  const target = previewTemplate;
                  setPreviewTemplate(null);
                  handlePrepopulate(target);
                }}
                className="inline-flex items-center space-x-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-all shadow-md active:scale-98"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Pre-populate {getTargetModelerLabel(previewTemplate.type)}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

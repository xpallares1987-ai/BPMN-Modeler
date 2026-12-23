import React, { useState } from 'react';
import { 
  Puzzle, 
  Plus, 
  Trash2, 
  Code, 
  Download, 
  Upload, 
  CheckCircle, 
  AlertTriangle, 
  ExternalLink, 
  X, 
  Search, 
  Sparkles, 
  FileCode, 
  Settings2, 
  Check, 
  RefreshCw,
  Sliders,
  ShieldCheck,
  Zap,
  Globe
} from 'lucide-react';
import { useWorkspaceStore, ExtensionPlugin } from '../../store/workspaceStore';
import { validateSafePluginConfig } from '../../lib/safePluginLinter';
import { downloadFile } from '../../lib/storage';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const TEMPLATES = {
  linter: `{
  "engine": "declarative-bpmn-lint",
  "rules": [
    {
      "kind": "require-name",
      "elementTypes": ["bpmn:UserTask", "bpmn:Task"],
      "severity": "error",
      "message": "User task requires an explicit operational label."
    }
  ]
}`,
  properties: `{
  "customFields": [
    { "key": "customsRefNumber", "label": "Customs Ref #", "type": "string", "placeholder": "CRN-99482" },
    { "key": "hazardClass", "label": "Hazmat Hazard Class", "type": "string", "placeholder": "IMO Class 3.1" },
    { "key": "customsHold", "label": "Customs Hold Flag", "type": "boolean", "default": false }
  ]
}`,
  palette: `{
  "presetTools": [
    { "id": "custom-ocean-gate", "name": "Ocean Gate Check", "type": "bpmn:Task", "color": "#dbeafe" },
    { "id": "custom-timer-trigger", "name": "Demurrage Timer", "type": "bpmn:IntermediateCatchEvent", "color": "#fef3c7" }
  ]
}`
};

const MARKETPLACE_PLUGINS: Omit<ExtensionPlugin, 'id' | 'createdAt'>[] = [
  {
    name: 'WCO SAFE Framework Linter',
    description: 'Validates World Customs Organization (WCO) SAFE Framework compliance for authorized economic operators (AEO).',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '2.1.0',
    author: 'WCO Tech Council',
    enabled: false,
    tags: ['Customs', 'AEO', 'Security'],
    code: `{
  "engine": "declarative-bpmn-lint",
  "rules": [
    {
      "kind": "require-milestone",
      "keywords": ["security", "aeo", "wco"],
      "minTaskCount": 4,
      "severity": "warn",
      "message": "WCO SAFE Recommendation: Include an AEO physical supply chain security check."
    }
  ]
}`
  },
  {
    name: 'Air Cargo IATA e-AWB Properties',
    description: 'Adds IATA standard air freight properties (Air Waybill 11-digit format, Flight Code, Airport IATA origin/dest).',
    category: 'Properties',
    type: 'properties-panel',
    version: '1.4.0',
    author: 'IATA Cargo Group',
    enabled: false,
    tags: ['Air Freight', 'IATA', 'e-AWB'],
    code: `{
  "customFields": [
    { "key": "awbNumber", "label": "Air Waybill (AWB #)", "type": "string", "placeholder": "020-12345675" },
    { "key": "flightNumber", "label": "Flight Number", "type": "string", "placeholder": "LH8220" },
    { "key": "originAirport", "label": "Origin Airport (IATA)", "type": "string", "placeholder": "FRA" },
    { "key": "destinationAirport", "label": "Dest Airport (IATA)", "type": "string", "placeholder": "ORD" }
  ]
}`
  },
  {
    name: 'Automated Deadlock & Cycle Detector',
    description: 'Structural gateway audit to detect combined split/join gateways and unbalanced parallel joins in BPMN workflows.',
    category: 'Linter',
    type: 'bpmn-lint',
    version: '3.0.2',
    author: 'Process Analytics Lab',
    enabled: false,
    tags: ['Graph Theory', 'Deadlock', 'BPMN2.0'],
    code: `{
  "engine": "declarative-bpmn-lint",
  "rules": [
    {
      "kind": "gateway-symmetry",
      "severity": "warn",
      "message": "Gateway acts as both split and join simultaneously. Separate split and join gateways to prevent deadlock."
    }
  ]
}`
  }
];

export default function ExtensionsDrawer({ isOpen, onClose }: Props) {
  const plugins = useWorkspaceStore(state => state.plugins);
  const addPlugin = useWorkspaceStore(state => state.addPlugin);
  const togglePlugin = useWorkspaceStore(state => state.togglePlugin);
  const removePlugin = useWorkspaceStore(state => state.removePlugin);
  const updatePluginCode = useWorkspaceStore(state => state.updatePluginCode);
  const resetPlugins = useWorkspaceStore(state => state.resetPlugins);

  const [activeTab, setActiveTab] = useState<'installed' | 'marketplace' | 'create'>('installed');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  
  // Create Form State
  const [pluginName, setPluginName] = useState('');
  const [pluginDesc, setPluginDesc] = useState('');
  const [pluginCategory, setPluginCategory] = useState<ExtensionPlugin['category']>('Linter');
  const [pluginType, setPluginType] = useState<ExtensionPlugin['type']>('bpmn-lint');
  const [pluginVersion, setPluginVersion] = useState('1.0.0');
  const [pluginAuthor, setPluginAuthor] = useState('');
  const [pluginTags, setPluginTags] = useState('Custom, BPMN');
  const [pluginCode, setPluginCode] = useState(TEMPLATES.linter);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [testResult, setTestResult] = useState<{ status: 'success' | 'error'; message: string } | null>(null);

  // Edit Modal State
  const [editingPlugin, setEditingPlugin] = useState<ExtensionPlugin | null>(null);
  const [editedCode, setEditedCode] = useState('');

  if (!isOpen) return null;

  const categories = ['All', 'Linter', 'Properties', 'Palette', 'Automation'];

  const filteredPlugins = plugins.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          p.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          p.tags.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleTemplateSelect = (type: 'linter' | 'properties' | 'palette') => {
    if (type === 'linter') {
      setPluginCategory('Linter');
      setPluginType('bpmn-lint');
      setPluginCode(TEMPLATES.linter);
    } else if (type === 'properties') {
      setPluginCategory('Properties');
      setPluginType('properties-panel');
      setPluginCode(TEMPLATES.properties);
    } else if (type === 'palette') {
      setPluginCategory('Palette');
      setPluginType('custom-palette');
      setPluginCode(TEMPLATES.palette);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 100 * 1024) {
      setTestResult({ status: 'error', message: 'Extension JSON file exceeds the 100 KB size limit.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result ?? '');
      try {
        const parsed = JSON.parse(content);
        if (parsed.name && typeof parsed.name === 'string') setPluginName(parsed.name.slice(0, 120));
        if (parsed.description && typeof parsed.description === 'string') setPluginDesc(parsed.description.slice(0, 300));
        if (parsed.version && typeof parsed.version === 'string') setPluginVersion(parsed.version.slice(0, 24));
        setPluginCode(typeof parsed.code === 'string' ? parsed.code : content);
        setTestResult({ status: 'success', message: `Loaded ${file.name} successfully.` });
      } catch {
        setTestResult({ status: 'error', message: 'Uploaded extension file must be valid JSON.' });
      }
    };
    reader.readAsText(file);
  };

  const handleFetchUrl = async () => {
    const trimmedUrl = remoteUrl.trim();
    if (!trimmedUrl) return;
    try {
      setTestResult(null);
      const parsedUrl = new URL(trimmedUrl);
      if (parsedUrl.protocol !== 'https:') {
        setTestResult({ status: 'error', message: 'Only HTTPS URLs are permitted for remote JSON extension manifests.' });
        return;
      }
      const host = parsedUrl.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '::1' ||
        host.endsWith('.local') ||
        /^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        setTestResult({ status: 'error', message: 'Local or private network URLs are blocked.' });
        return;
      }

      const res = await fetch(parsedUrl.toString(), { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      const text = await res.text();
      if (text.length > 100_000) {
        throw new Error('Remote manifest exceeds the 100 KB safety limit.');
      }
      JSON.parse(text);
      setPluginCode(text);
      setTestResult({ status: 'success', message: 'Fetched remote JSON extension configuration successfully.' });
    } catch (err: any) {
      setTestResult({ status: 'error', message: `Fetch failed: ${err?.message || 'Unable to load JSON manifest.'}` });
    }
  };

  const handleTestCode = () => {
    const validation = validateSafePluginConfig(pluginType, pluginCode);
    setTestResult({
      status: validation.ok ? 'success' : 'error',
      message: validation.message,
    });
  };

  const handleInstallPlugin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pluginName.trim()) {
      setTestResult({ status: 'error', message: 'Plugin name is required.' });
      return;
    }

    const validation = validateSafePluginConfig(pluginType, pluginCode);
    if (!validation.ok) {
      setTestResult({ status: 'error', message: validation.message });
      return;
    }

    addPlugin({
      name: pluginName.trim().slice(0, 120),
      description: (pluginDesc || 'Custom workspace extension plugin').trim().slice(0, 300),
      category: pluginCategory,
      type: pluginType,
      version: (pluginVersion || '1.0.0').trim().slice(0, 24),
      author: (pluginAuthor || 'Workspace User').trim().slice(0, 80),
      enabled: true,
      tags: pluginTags.split(',').map(t => t.trim()).filter(Boolean).slice(0, 10),
      code: pluginCode,
      isBuiltIn: false
    });

    // Reset Form
    setPluginName('');
    setPluginDesc('');
    setTestResult({ status: 'success', message: 'Extension successfully installed and activated!' });
    setActiveTab('installed');
  };

  const handleExportPlugin = (plugin: ExtensionPlugin) => {
    const safeFilename = `${plugin.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'extension'}-plugin.json`;
    downloadFile(JSON.stringify(plugin, null, 2), safeFilename, 'application/json');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs transition-opacity animate-fade-in">
      <div className="w-full max-w-2xl bg-white dark:bg-gray-900 h-full shadow-2xl flex flex-col border-l border-gray-200 dark:border-gray-800 animate-slide-in-right">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-lg">
              <Puzzle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-gray-900 dark:text-white">Extensions & Runtime Plugins</h2>
                <span className="bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs px-2 py-0.5 rounded-full font-bold">
                  {plugins.filter(p => p.enabled).length} Active
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Extend BPMN validation rules, properties, palettes, and automation hooks</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-white dark:bg-gray-900">
          <div className="flex space-x-6">
            <button
              onClick={() => setActiveTab('installed')}
              className={`py-3.5 text-xs font-bold border-b-2 flex items-center space-x-2 transition-colors ${
                activeTab === 'installed' 
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400' 
                  : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Installed Extensions ({plugins.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('marketplace')}
              className={`py-3.5 text-xs font-bold border-b-2 flex items-center space-x-2 transition-colors ${
                activeTab === 'marketplace' 
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400' 
                  : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Registry / Marketplace</span>
            </button>
            <button
              onClick={() => setActiveTab('create')}
              className={`py-3.5 text-xs font-bold border-b-2 flex items-center space-x-2 transition-colors ${
                activeTab === 'create' 
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400' 
                  : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Create / Upload</span>
            </button>
          </div>

          {activeTab === 'installed' && (
            <button
              onClick={resetPlugins}
              className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 flex items-center gap-1 font-medium"
              title="Reset default built-in plugins"
            >
              <RefreshCw className="w-3 h-3" /> Reset Defaults
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* TAB 1: INSTALLED PLUGINS */}
          {activeTab === 'installed' && (
            <div className="space-y-4">
              {/* Search & Category Filter */}
              <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search installed plugins..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                  {categories.map(cat => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide transition-colors ${
                        selectedCategory === cat
                          ? 'bg-blue-600 text-white'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Plugin List */}
              {filteredPlugins.length === 0 ? (
                <div className="text-center py-12 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-dashed border-gray-200 dark:border-gray-700">
                  <Puzzle className="w-8 h-8 text-gray-400 mx-auto mb-2 opacity-50" />
                  <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300">No extensions found</h4>
                  <p className="text-xs text-gray-500 mt-1">Try changing your search filter or add a custom extension.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredPlugins.map(plugin => (
                    <div 
                      key={plugin.id}
                      className={`p-4 rounded-xl border transition-all ${
                        plugin.enabled 
                          ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 shadow-xs' 
                          : 'bg-gray-50/60 dark:bg-gray-800/30 border-gray-200/60 dark:border-gray-800 opacity-75'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start space-x-3">
                          <div className={`p-2 rounded-lg mt-0.5 ${
                            plugin.category === 'Linter' 
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400'
                              : plugin.category === 'Properties'
                                ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400'
                                : plugin.category === 'Palette'
                                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400'
                          }`}>
                            {plugin.category === 'Linter' && <ShieldCheck className="w-4 h-4" />}
                            {plugin.category === 'Properties' && <Sliders className="w-4 h-4" />}
                            {plugin.category === 'Palette' && <Zap className="w-4 h-4" />}
                            {plugin.category === 'Automation' && <Code className="w-4 h-4" />}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-gray-900 dark:text-white">{plugin.name}</h3>
                              <span className="text-[10px] font-mono bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1.5 py-0.5 rounded">
                                v{plugin.version}
                              </span>
                              {plugin.isBuiltIn && (
                                <span className="text-[9px] uppercase font-bold tracking-wider bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                                  Official
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">{plugin.description}</p>
                            
                            <div className="flex items-center gap-2 mt-2 flex-wrap text-[10px] text-gray-400">
                              <span>By {plugin.author}</span>
                              <span>•</span>
                              <div className="flex gap-1">
                                {plugin.tags.map(t => (
                                  <span key={t} className="bg-gray-100 dark:bg-gray-700/60 text-gray-600 dark:text-gray-400 px-1.5 py-0.2 rounded text-[9px]">
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Toggle Switch */}
                        <div className="flex items-center space-x-2 flex-shrink-0">
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input 
                              type="checkbox" 
                              checked={plugin.enabled} 
                              onChange={() => togglePlugin(plugin.id)} 
                              className="sr-only peer" 
                            />
                            <div className="w-9 h-5 bg-gray-200 dark:bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                          </label>
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700/60 flex items-center justify-between text-xs">
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              setEditingPlugin(plugin);
                              setEditedCode(plugin.code);
                            }}
                            className="flex items-center gap-1 text-gray-600 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
                          >
                            <Code className="w-3.5 h-3.5" /> View / Edit Code
                          </button>
                          <button
                            onClick={() => handleExportPlugin(plugin)}
                            className="flex items-center gap-1 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" /> Export
                          </button>
                        </div>

                        {!plugin.isBuiltIn && (
                          <button
                            onClick={() => removePlugin(plugin.id)}
                            className="text-red-500 hover:text-red-700 p-1 transition-colors"
                            title="Uninstall plugin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REGISTRY / MARKETPLACE */}
          {activeTab === 'marketplace' && (
            <div className="space-y-4">
              <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 rounded-xl border border-blue-100 dark:border-blue-900/40 flex items-start gap-3">
                <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-blue-950 dark:text-blue-200">Community Extensions Registry</h4>
                  <p className="text-[11px] text-blue-800 dark:text-blue-300/80 mt-0.5">
                    Pre-verified freight forwarding & supply chain BPMN extensions ready to install in one click.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {MARKETPLACE_PLUGINS.map(item => {
                  const alreadyInstalled = plugins.some(p => p.name === item.name);
                  return (
                    <div 
                      key={item.name}
                      className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-gray-900 dark:text-white">{item.name}</h3>
                            <span className="text-[10px] font-mono bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-1.5 py-0.5 rounded">
                              v{item.version}
                            </span>
                          </div>
                          <span className="text-[10px] uppercase font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">
                            {item.category}
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-300 mt-1.5">{item.description}</p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                        <div className="text-[10px] text-gray-400">Maintained by {item.author}</div>
                        <button
                          disabled={alreadyInstalled}
                          onClick={() => {
                            addPlugin({ ...item, enabled: true });
                            setActiveTab('installed');
                          }}
                          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-xs ${
                            alreadyInstalled
                              ? 'bg-gray-100 dark:bg-gray-700 text-gray-400 cursor-not-allowed'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                        >
                          {alreadyInstalled ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{alreadyInstalled ? 'Installed' : 'Install Extension'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: CREATE / UPLOAD EXTENSION */}
          {activeTab === 'create' && (
            <form onSubmit={handleInstallPlugin} className="space-y-5">
              {/* Quick Template Selector */}
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-2">
                  Start from a Template
                </label>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => handleTemplateSelect('linter')}
                    className="p-3 text-left border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 bg-white dark:bg-gray-800 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-500 mb-1" />
                    <div className="text-xs font-bold text-gray-900 dark:text-white">Linter Rule</div>
                    <div className="text-[10px] text-gray-500">Custom diagram audit script</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTemplateSelect('properties')}
                    className="p-3 text-left border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 bg-white dark:bg-gray-800 transition-colors"
                  >
                    <Sliders className="w-4 h-4 text-indigo-500 mb-1" />
                    <div className="text-xs font-bold text-gray-900 dark:text-white">Properties Schema</div>
                    <div className="text-[10px] text-gray-500">JSON schema metadata</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTemplateSelect('palette')}
                    className="p-3 text-left border border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 bg-white dark:bg-gray-800 transition-colors"
                  >
                    <Zap className="w-4 h-4 text-emerald-500 mb-1" />
                    <div className="text-xs font-bold text-gray-900 dark:text-white">Palette Tool</div>
                    <div className="text-[10px] text-gray-500">Custom node presets</div>
                  </button>
                </div>
              </div>

              {/* Upload or Link */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                    Upload Extension Manifest (.json)
                  </label>
                  <label className="flex flex-col items-center justify-center p-3 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-lg hover:border-blue-500 cursor-pointer bg-gray-50 dark:bg-gray-800/50 transition-colors text-center">
                    <Upload className="w-5 h-5 text-gray-400 mb-1" />
                    <span className="text-xs font-medium text-gray-600 dark:text-gray-300">Choose JSON manifest</span>
                    <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                    Fetch JSON Manifest (HTTPS Only)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      placeholder="https://cdn.example.com/rule-manifest.json"
                      value={remoteUrl}
                      onChange={e => setRemoteUrl(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={handleFetchUrl}
                      className="px-3 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 text-xs font-bold rounded-lg transition-colors"
                    >
                      Fetch
                    </button>
                  </div>
                </div>
              </div>

              {/* Extension Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Extension Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Customs Hold Validator"
                    value={pluginName}
                    onChange={e => setPluginName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Author / Organization
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Logistics QA Team"
                    value={pluginAuthor}
                    onChange={e => setPluginAuthor(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  placeholder="Briefly describe what this extension enforces or provides..."
                  value={pluginDesc}
                  onChange={e => setPluginDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Live Code Editor */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                    <FileCode className="w-4 h-4 text-blue-500" />
                    <span>Declarative Extension Definition (JSON)</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleTestCode}
                    className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Validate JSON Schema
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={pluginCode}
                  onChange={e => setPluginCode(e.target.value)}
                  className="w-full font-mono text-xs p-3 bg-gray-900 text-gray-100 rounded-xl border border-gray-700 focus:outline-none focus:border-blue-500 leading-relaxed"
                />
              </div>

              {/* Validation Result Banner */}
              {testResult && (
                <div className={`p-3 rounded-lg flex items-center gap-2 text-xs ${
                  testResult.status === 'success' 
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' 
                    : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                }`}>
                  {testResult.status === 'success' ? <CheckCircle className="w-4 h-4 flex-shrink-0" /> : <AlertTriangle className="w-4 h-4 flex-shrink-0" />}
                  <span>{testResult.message}</span>
                </div>
              )}

              {/* Submit Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('installed')}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Install & Activate
                </button>
              </div>
            </form>
          )}

        </div>

        {/* Modal: View / Edit Code */}
        {editingPlugin && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col max-h-[85vh]">
              <div className="p-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between bg-gray-50 dark:bg-gray-800/50">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">Edit Extension: {editingPlugin.name}</h3>
                  <p className="text-xs text-gray-500 font-mono">v{editingPlugin.version} • {editingPlugin.type}</p>
                </div>
                <button 
                  onClick={() => setEditingPlugin(null)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 flex-1 overflow-y-auto">
                <textarea
                  rows={14}
                  value={editedCode}
                  onChange={e => setEditedCode(e.target.value)}
                  className="w-full font-mono text-xs p-3.5 bg-gray-950 text-emerald-400 rounded-xl border border-gray-800 focus:outline-none focus:border-blue-500 leading-relaxed"
                />
              </div>

              <div className="p-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 flex justify-end gap-2">
                <button
                  onClick={() => setEditingPlugin(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    updatePluginCode(editingPlugin.id, editedCode);
                    setEditingPlugin(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

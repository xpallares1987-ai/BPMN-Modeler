import React from 'react';

export const DashboardEmptySvg = ({ className = "w-64 h-48" }: { className?: string }) => (
  <svg 
    viewBox="0 0 320 240" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="Dashboard empty state illustration"
  >
    <defs>
      <linearGradient id="db-grad-bg" x1="160" y1="20" x2="160" y2="220" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F8FAFC" stopOpacity="0.8"/>
        <stop stopColor="#EEF2F6" stopOpacity="0.4"/>
      </linearGradient>
      <linearGradient id="db-grad-card" x1="90" y1="60" x2="230" y2="180" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFFFFF"/>
        <stop stopColor="#F8FAFC"/>
      </linearGradient>
      <linearGradient id="db-blue-accent" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#3B82F6"/>
        <stop stopColor="#2563EB"/>
      </linearGradient>
      <linearGradient id="db-indigo-accent" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#818CF8"/>
        <stop stopColor="#6366F1"/>
      </linearGradient>
      <filter id="db-shadow" x="70" y="50" width="180" height="150" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feDropShadow dx="0" dy="8" stdDeviation="12" floodColor="#0F172A" floodOpacity="0.06" />
      </filter>
      <filter id="db-node-shadow" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#2563EB" floodOpacity="0.15" />
      </filter>
    </defs>

    {/* Subtle backdrop circle & grid gridlets */}
    <circle cx="160" cy="120" r="100" fill="url(#db-grad-bg)" />
    
    {/* Abstract UI Grid Marks */}
    <circle cx="50" cy="50" r="2" fill="#CBD5E1" />
    <circle cx="270" cy="50" r="2" fill="#CBD5E1" />
    <circle cx="50" cy="190" r="2" fill="#CBD5E1" />
    <circle cx="270" cy="190" r="2" fill="#CBD5E1" />

    {/* Connecting Flow Lines */}
    <path d="M 65 120 C 65 80, 110 80, 110 80" stroke="#E2E8F0" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
    <path d="M 210 80 C 240 80, 255 110, 255 135" stroke="#E2E8F0" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
    <path d="M 160 185 C 160 205, 210 205, 230 200" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />

    {/* Central Main Workspace Card */}
    <g filter="url(#db-shadow)">
      <rect x="85" y="65" width="150" height="110" rx="14" fill="url(#db-grad-card)" stroke="#E2E8F0" strokeWidth="1.5"/>
      
      {/* Window Controls */}
      <circle cx="103" cy="81" r="3.5" fill="#EF4444" fillOpacity="0.7" />
      <circle cx="114" cy="81" r="3.5" fill="#F59E0B" fillOpacity="0.7" />
      <circle cx="125" cy="81" r="3.5" fill="#10B981" fillOpacity="0.7" />
      <line x1="85" y1="94" x2="235" y2="94" stroke="#F1F5F9" strokeWidth="1.5" />

      {/* Internal Skeleton Elements */}
      <rect x="100" y="106" width="38" height="8" rx="4" fill="#E2E8F0" />
      <rect x="100" y="122" width="76" height="6" rx="3" fill="#F1F5F9" />
      <rect x="100" y="134" width="54" height="6" rx="3" fill="#F1F5F9" />
      <rect x="100" y="148" width="120" height="14" rx="4" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2"/>
    </g>

    {/* Floating Node 1 - Start Event (Green) */}
    <g transform="translate(42, 105)">
      <circle cx="16" cy="16" r="15" fill="#ECFDF5" stroke="#10B981" strokeWidth="2"/>
      <polygon points="13,10 23,16 13,22" fill="#059669" />
    </g>

    {/* Floating Node 2 - User Task (Blue) */}
    <g transform="translate(195, 45)">
      <rect x="0" y="0" width="56" height="36" rx="8" fill="white" stroke="#3B82F6" strokeWidth="2"/>
      <rect x="8" y="9" width="22" height="4" rx="2" fill="#93C5FD" />
      <rect x="8" y="18" width="38" height="4" rx="2" fill="#DBEAFE" />
      <circle cx="44" cy="11" r="4" fill="#3B82F6" />
    </g>

    {/* Floating Node 3 - Gateway (Amber) */}
    <g transform="translate(235, 125)">
      <rect x="6" y="6" width="24" height="24" rx="4" transform="rotate(45 18 18)" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="2" />
      <path d="M14 14 L22 22 M22 14 L14 22" stroke="#D97706" strokeWidth="2" strokeLinecap="round" />
    </g>

    {/* Floating Decorative Sparkles / Badges */}
    <circle cx="75" cy="45" r="5" fill="#E0E7FF" />
    <path d="M 75 42 L 75 48 M 72 45 L 78 45" stroke="#6366F1" strokeWidth="1" strokeLinecap="round" />
    
    <circle cx="265" cy="180" r="6" fill="#FCE7F3" />
    <path d="M 265 176 L 265 184 M 261 180 L 269 180" stroke="#EC4899" strokeWidth="1" strokeLinecap="round" />
  </svg>
);

export const InsightsEmptySvg = ({ className = "w-64 h-48" }: { className?: string }) => (
  <svg 
    viewBox="0 0 320 240" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="Analytics insights empty state illustration"
  >
    <defs>
      <linearGradient id="in-grad-bg" x1="160" y1="20" x2="160" y2="220" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F1F5F9" stopOpacity="0.7"/>
        <stop stopColor="#F8FAFC" stopOpacity="0.2"/>
      </linearGradient>
      <linearGradient id="in-bar-1" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#60A5FA"/>
        <stop stopColor="#2563EB"/>
      </linearGradient>
      <linearGradient id="in-bar-2" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#818CF8"/>
        <stop stopColor="#4F46E5"/>
      </linearGradient>
      <linearGradient id="in-bar-3" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#34D399"/>
        <stop stopColor="#059669"/>
      </linearGradient>
      <linearGradient id="in-glass" x1="0" y1="0" x2="1" y2="1">
        <stop stopColor="#FFFFFF" stopOpacity="0.9"/>
        <stop stopColor="#F1F5F9" stopOpacity="0.4"/>
      </linearGradient>
      <filter id="in-card-shadow" x="50" y="40" width="220" height="160" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feDropShadow dx="0" dy="8" stdDeviation="12" floodColor="#0F172A" floodOpacity="0.05" />
      </filter>
      <filter id="in-glass-shadow" x="150" y="70" width="100" height="100" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feDropShadow dx="2" dy="6" stdDeviation="8" floodColor="#1E293B" floodOpacity="0.1" />
      </filter>
    </defs>

    {/* Background Soft Aura */}
    <circle cx="160" cy="120" r="95" fill="url(#in-grad-bg)" />

    {/* Chart Container Canvas */}
    <g filter="url(#in-card-shadow)">
      <rect x="70" y="55" width="180" height="125" rx="14" fill="white" stroke="#E2E8F0" strokeWidth="1.5"/>
      
      {/* Chart Grid Lines */}
      <line x1="90" y1="85" x2="230" y2="85" stroke="#F1F5F9" strokeWidth="1.5" strokeDasharray="3 3"/>
      <line x1="90" y1="115" x2="230" y2="115" stroke="#F1F5F9" strokeWidth="1.5" strokeDasharray="3 3"/>
      <line x1="90" y1="145" x2="230" y2="145" stroke="#E2E8F0" strokeWidth="1.5"/>

      {/* Modern Rounded Data Bars */}
      <rect x="105" y="110" width="16" height="35" rx="5" fill="#E2E8F0" />
      <rect x="135" y="90" width="16" height="55" rx="5" fill="url(#in-bar-1)" />
      <rect x="165" y="72" width="16" height="73" rx="5" fill="url(#in-bar-2)" />
      <rect x="195" y="100" width="16" height="45" rx="5" fill="#E2E8F0" />

      {/* Upward Metric Curve */}
      <path d="M 100 130 Q 140 100, 173 78 T 225 65" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
      <circle cx="173" cy="78" r="4" fill="white" stroke="#0284C7" strokeWidth="2" />
      <circle cx="225" cy="65" r="4" fill="white" stroke="#0284C7" strokeWidth="2" />
    </g>

    {/* Magnifying Glass with Glassmorphism */}
    <g filter="url(#in-glass-shadow)" transform="translate(30, 20)">
      {/* Handle */}
      <path d="M 215 155 L 240 180" stroke="#475569" strokeWidth="6" strokeLinecap="round"/>
      <path d="M 215 155 L 236 176" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round"/>
      
      {/* Glass Rim */}
      <circle cx="185" cy="125" r="32" fill="url(#in-glass)" stroke="#3B82F6" strokeWidth="3.5"/>
      {/* Glint Highlight */}
      <path d="M 165 110 A 24 24 0 0 1 188 98" stroke="#BFDBFE" strokeWidth="3" strokeLinecap="round"/>
      
      {/* Inner Mini Metric / Spark */}
      <circle cx="185" cy="125" r="6" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="2" />
      <path d="M 185 122 L 185 128 M 182 125 L 188 125" stroke="#2563EB" strokeWidth="1.5" strokeLinecap="round"/>
    </g>

    {/* Floating Data Particles */}
    <circle cx="65" cy="80" r="4" fill="#F43F5E" fillOpacity="0.7"/>
    <circle cx="80" cy="195" r="3" fill="#10B981" fillOpacity="0.7"/>
    <circle cx="255" cy="70" r="5" fill="#F59E0B" fillOpacity="0.7"/>
  </svg>
);

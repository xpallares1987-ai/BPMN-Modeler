import React from 'react';
import { ModelType } from '../../lib/storage';

interface ThumbnailProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'full';
}

/**
 * High-quality, professional iconography & thumbnail for FCL Ocean Export Booking
 */
export const FclBookingThumbnail: React.FC<ThumbnailProps> = ({ className = 'w-full h-full' }) => {
  return (
    <svg 
      viewBox="0 0 360 200" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg" 
      className={className}
      aria-label="FCL Ocean Booking Iconography"
    >
      <defs>
        <linearGradient id="fcl-bg" x1="0" y1="0" x2="360" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0B132B" />
          <stop offset="0.6" stopColor="#1C2541" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="container-top" x1="120" y1="70" x2="240" y2="70" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1E40AF" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="container-front" x1="180" y1="100" x2="280" y2="150" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1E3A8A" />
          <stop offset="0.5" stopColor="#172554" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="container-side" x1="80" y1="100" x2="180" y2="150" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="teal-accent" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#06B6D4" />
          <stop offset="1" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id="amber-accent" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <filter id="fcl-glow" x="60" y="30" width="240" height="150" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="8" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
        <radialGradient id="fcl-spotlight" cx="180" cy="110" r="140" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" stopOpacity="0.25" />
          <stop offset="0.7" stopColor="#1E3A8A" stopOpacity="0.05" />
          <stop offset="1" stopColor="#0B132B" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Deep Navy Studio Backdrop */}
      <rect width="360" height="200" rx="12" fill="url(#fcl-bg)" />
      <circle cx="180" cy="100" r="130" fill="url(#fcl-spotlight)" />

      {/* Isometric Grid Floor Markers */}
      <path d="M 60 150 L 180 190 L 300 150 L 180 110 Z" fill="#1E293B" fillOpacity="0.4" stroke="#334155" strokeWidth="1" strokeDasharray="3 3" />
      <path d="M 100 150 L 180 177 L 260 150 L 180 123 Z" stroke="#38BDF8" strokeWidth="1" strokeOpacity="0.2" fill="none" />

      {/* Ocean Route Curved Line with Flow Indicators */}
      <path d="M 40 160 C 90 145, 120 165, 175 140 C 230 115, 270 140, 320 120" stroke="#0284C7" strokeWidth="2.5" strokeDasharray="6 4" strokeLinecap="round" opacity="0.6" />
      <circle cx="50" cy="158" r="4" fill="#0284C7" />
      <circle cx="310" cy="122" r="5" fill="#38BDF8" />
      <circle cx="310" cy="122" r="9" stroke="#38BDF8" strokeWidth="1.5" strokeOpacity="0.5" />

      {/* ISOMETRIC 3D 40' HIGH CUBE SHIPPING CONTAINER */}
      <g transform="translate(180, 102)">
        {/* Soft Drop Shadow beneath container */}
        <polygon points="-80,32 0,60 80,32 0,5" fill="#030712" fillOpacity="0.6" />

        {/* Left Side (Corrugated Wall) */}
        <polygon points="-85,15 0,44 0,-14 -85,-43" fill="url(#container-side)" stroke="#60A5FA" strokeWidth="1" />
        {/* Corrugation Ribs on Left Side */}
        {[-72, -59, -46, -33, -20, -7].map((xOffset, idx) => {
          const yBottom = 15 + (xOffset + 85) * (29 / 85);
          const yTop = yBottom - 58;
          return (
            <line 
              key={idx} 
              x1={xOffset} 
              y1={yTop} 
              x2={xOffset} 
              y2={yBottom} 
              stroke="#1D4ED8" 
              strokeWidth="2.5" 
            />
          );
        })}

        {/* Right Front (Container Doors / Latches) */}
        <polygon points="0,44 85,15 85,-43 0,-14" fill="url(#container-front)" stroke="#3B82F6" strokeWidth="1" />
        {/* Door divider and locking bars */}
        <line x1="42.5" y1="29.5" x2="42.5" y2="-28.5" stroke="#60A5FA" strokeWidth="1.5" />
        <line x1="22" y1="36" x2="22" y2="-22" stroke="#94A3B8" strokeWidth="1" />
        <line x1="63" y1="22" x2="63" y2="-36" stroke="#94A3B8" strokeWidth="1" />
        {/* Door Cams / Handles */}
        <rect x="18" y="1" width="8" height="4" rx="1" fill="#F8FAFC" opacity="0.9" />
        <rect x="59" y="-13" width="8" height="4" rx="1" fill="#F8FAFC" opacity="0.9" />

        {/* Top Roof */}
        <polygon points="0,-14 -85,-43 0,-72 85,-43" fill="url(#container-top)" stroke="#93C5FD" strokeWidth="1" />
        {/* Subtle roof ribs */}
        <line x1="-42.5" y1="-57.5" x2="42.5" y2="-28.5" stroke="#3B82F6" strokeWidth="1" opacity="0.7" />

        {/* Corner Castings (ISO Twistlocks) */}
        <rect x="-86" y="13" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="-86" y="-45" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="-2" y="42" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="-2" y="-16" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="83" y="13" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="83" y="-45" width="4" height="6" rx="1" fill="#CBD5E1" />
        <rect x="-2" y="-74" width="4" height="6" rx="1" fill="#CBD5E1" />

        {/* FCL Markings / Carrier Logo Plate */}
        <g transform="translate(-70, -22) rotate(19)">
          <rect width="32" height="12" rx="2" fill="#0F172A" fillOpacity="0.8" />
          <text x="4" y="9" fill="#38BDF8" fontSize="6.5" fontFamily="monospace" fontWeight="bold">FCL 40HC</text>
        </g>
      </g>

      {/* Floating Status & Booking Confirmation Badge */}
      <g transform="translate(250, 48)">
        <rect width="84" height="34" rx="8" fill="#1E293B" stroke="#0284C7" strokeWidth="1.5" />
        <circle cx="16" cy="17" r="8" fill="#0284C7" />
        <path d="M 12 17 L 15 20 L 21 14" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="30" y="15" fill="#E2E8F0" fontSize="8" fontWeight="bold" fontFamily="sans-serif">BOOKING</text>
        <text x="30" y="25" fill="#38BDF8" fontSize="7" fontWeight="bold" fontFamily="sans-serif">CONFIRMED</text>
      </g>

      {/* Left Bottom Metatag Badge */}
      <g transform="translate(26, 42)">
        <rect width="92" height="24" rx="6" fill="#0F172A" stroke="#334155" strokeWidth="1" />
        <circle cx="12" cy="12" r="4" fill="#38BDF8" />
        <text x="22" y="15" fill="#94A3B8" fontSize="8" fontWeight="600" fontFamily="sans-serif">OCEAN EXPORT</text>
      </g>

      {/* Maritime Wave Accent at base */}
      <path d="M 0 195 Q 45 190 90 195 T 180 195 T 270 195 T 360 195 L 360 200 L 0 200 Z" fill="#0284C7" fillOpacity="0.25" />
    </svg>
  );
};

/**
 * High-quality, professional iconography & thumbnail for Bill of Lading Issuance
 */
export const BillOfLadingThumbnail: React.FC<ThumbnailProps> = ({ className = 'w-full h-full' }) => {
  return (
    <svg 
      viewBox="0 0 360 200" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg" 
      className={className}
      aria-label="Bill of Lading Iconography"
    >
      <defs>
        <linearGradient id="bol-bg" x1="0" y1="0" x2="360" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0F172A" />
          <stop offset="0.5" stopColor="#1E1B4B" />
          <stop offset="1" stopColor="#0B132B" />
        </linearGradient>
        <linearGradient id="doc-paper" x1="100" y1="20" x2="260" y2="180" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F8FAFC" />
        </linearGradient>
        <linearGradient id="gold-seal" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F59E0B" />
          <stop offset="0.5" stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="navy-header" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#1E3A8A" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <filter id="doc-shadow" x="70" y="15" width="220" height="175" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="12" stdDeviation="16" floodColor="#020617" floodOpacity="0.5" />
        </filter>
      </defs>

      {/* Rich Maritime Navy Backdrop */}
      <rect width="360" height="200" rx="12" fill="url(#bol-bg)" />

      {/* Decorative Guilloche Border Coordinates */}
      <rect x="12" y="12" width="336" height="176" rx="8" stroke="#334155" strokeWidth="1" strokeDasharray="4 6" opacity="0.4" />

      {/* Subtle Nautical Compass Rose in Background */}
      <g transform="translate(180, 100)" opacity="0.15">
        <circle r="70" stroke="#60A5FA" strokeWidth="1" fill="none" strokeDasharray="2 4" />
        <polygon points="0,-65 6,-15 0,-25 -6,-15" fill="#93C5FD" />
        <polygon points="0,65 6,15 0,25 -6,15" fill="#93C5FD" />
        <polygon points="-65,0 -15,-6 -25,0 -15,6" fill="#93C5FD" />
        <polygon points="65,0 15,-6 25,0 15,6" fill="#93C5FD" />
      </g>

      {/* MAIN BILL OF LADING DOCUMENT */}
      <g filter="url(#doc-shadow)" transform="translate(95, 20)">
        {/* Document Base (Clean Legal Parchment) */}
        <rect width="170" height="155" rx="8" fill="url(#doc-paper)" stroke="#CBD5E1" strokeWidth="1.5" />

        {/* Top Header Bar */}
        <path d="M 0 8 Q 0 0 8 0 L 162 0 Q 170 0 170 8 L 170 28 L 0 28 Z" fill="url(#navy-header)" />
        <text x="14" y="18" fill="#FFFFFF" fontSize="8.5" fontWeight="bold" fontFamily="sans-serif" letterSpacing="0.8">BILL OF LADING</text>
        <text x="110" y="17" fill="#93C5FD" fontSize="6.5" fontFamily="monospace" fontWeight="600">ORIGINAL</text>

        {/* Document Consignment Fields Layout */}
        {/* Shipper Box */}
        <rect x="12" y="36" width="70" height="22" rx="3" fill="#F1F5F9" stroke="#E2E8F0" strokeWidth="0.8" />
        <text x="16" y="44" fill="#64748B" fontSize="4.5" fontWeight="bold" fontFamily="sans-serif">SHIPPER / EXPORTER</text>
        <line x1="16" y1="49" x2="68" y2="49" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="16" y1="53" x2="52" y2="53" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />

        {/* Consignee Box */}
        <rect x="88" y="36" width="70" height="22" rx="3" fill="#F1F5F9" stroke="#E2E8F0" strokeWidth="0.8" />
        <text x="92" y="44" fill="#64748B" fontSize="4.5" fontWeight="bold" fontFamily="sans-serif">CONSIGNEE / NOTIFY</text>
        <line x1="92" y1="49" x2="144" y2="49" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="92" y1="53" x2="128" y2="53" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />

        {/* Vessel & Voyage / Ports */}
        <rect x="12" y="64" width="146" height="20" rx="3" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="0.8" />
        <text x="16" y="72" fill="#64748B" fontSize="4.5" fontWeight="bold" fontFamily="sans-serif">VESSEL / VOYAGE</text>
        <text x="16" y="80" fill="#1E293B" fontSize="6" fontWeight="bold" fontFamily="sans-serif">MAERSK MC-KINNEY / 2401E</text>

        <text x="96" y="72" fill="#64748B" fontSize="4.5" fontWeight="bold" fontFamily="sans-serif">POL / POD</text>
        <text x="96" y="80" fill="#1E293B" fontSize="6" fontWeight="bold" fontFamily="sans-serif">ESVLC → USNYC</text>

        {/* Cargo Specification Rows */}
        <rect x="12" y="90" width="146" height="28" rx="3" fill="#F1F5F9" stroke="#E2E8F0" strokeWidth="0.8" />
        <line x1="12" y1="99" x2="158" y2="99" stroke="#E2E8F0" strokeWidth="0.8" />
        <text x="16" y="97" fill="#475569" fontSize="5" fontWeight="bold" fontFamily="sans-serif">CONTAINER NO.</text>
        <text x="75" y="97" fill="#475569" fontSize="5" fontWeight="bold" fontFamily="sans-serif">SEAL</text>
        <text x="110" y="97" fill="#475569" fontSize="5" fontWeight="bold" fontFamily="sans-serif">GROSS WEIGHT</text>

        <text x="16" y="108" fill="#1E293B" fontSize="5.5" fontFamily="monospace">MSKU928194-0</text>
        <text x="75" y="108" fill="#1E293B" fontSize="5.5" fontFamily="monospace">ML-ES981</text>
        <text x="110" y="108" fill="#1E293B" fontSize="5.5" fontWeight="bold">24,850 KG</text>

        {/* Barcode & Security Microline at bottom */}
        <g transform="translate(14, 126)">
          <rect x="0" y="0" width="1.5" height="16" fill="#1E293B" />
          <rect x="3" y="0" width="1" height="16" fill="#1E293B" />
          <rect x="6" y="0" width="2.5" height="16" fill="#1E293B" />
          <rect x="11" y="0" width="1" height="16" fill="#1E293B" />
          <rect x="14" y="0" width="2" height="16" fill="#1E293B" />
          <rect x="18" y="0" width="1.5" height="16" fill="#1E293B" />
          <rect x="22" y="0" width="3" height="16" fill="#1E293B" />
          <rect x="27" y="0" width="1" height="16" fill="#1E293B" />
          <rect x="30" y="0" width="2" height="16" fill="#1E293B" />
          <rect x="34" y="0" width="1.5" height="16" fill="#1E293B" />
          <rect x="38" y="0" width="2" height="16" fill="#1E293B" />
          <text x="0" y="22" fill="#64748B" fontSize="4.5" fontFamily="monospace">BL-2026-99214-FIATA</text>
        </g>

        {/* Carrier Official Stamp Seal (Gold & Red Ribbon) */}
        <g transform="translate(130, 130)">
          {/* Blue/Red Silk Ribbon */}
          <path d="M -8 8 L -14 26 L -7 22 L 0 26 L -2 8 Z" fill="#DC2626" />
          <path d="M 2 8 L 8 26 L 15 22 L 22 26 L 16 8 Z" fill="#2563EB" />
          
          {/* Golden Embossed Medallion */}
          <circle cx="5" cy="5" r="16" fill="url(#gold-seal)" stroke="#B45309" strokeWidth="1.5" />
          <circle cx="5" cy="5" r="13" stroke="#FEF3C7" strokeWidth="1" strokeDasharray="2 2" fill="none" />
          {/* Anchor Crest */}
          <path d="M 5 -1 L 5 11 M 2 2 L 8 2 M 0 8 C 1 12, 9 12, 10 8" stroke="#78350F" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </g>

      {/* Floating FIATA / Multimodal Verification Tag */}
      <g transform="translate(24, 76)">
        <rect width="56" height="48" rx="8" fill="#1E293B" stroke="#3B82F6" strokeWidth="1" />
        <text x="8" y="16" fill="#93C5FD" fontSize="7" fontWeight="bold">FIATA FBL</text>
        <text x="8" y="28" fill="#FFFFFF" fontSize="6">Negotiable</text>
        <rect x="8" y="34" width="40" height="6" rx="2" fill="#10B981" fillOpacity="0.2" stroke="#10B981" strokeWidth="0.8" />
        <text x="13" y="39" fill="#10B981" fontSize="5" fontWeight="bold">VALIDATED</text>
      </g>

      {/* Right Floating Seal Tag */}
      <g transform="translate(280, 80)">
        <rect width="60" height="42" rx="8" fill="#0F172A" stroke="#E2E8F0" strokeOpacity="0.2" strokeWidth="1" />
        <text x="8" y="16" fill="#FBBF24" fontSize="7" fontWeight="bold">DCSA 2.2</text>
        <text x="8" y="26" fill="#94A3B8" fontSize="5.5">eBL Compliant</text>
        <circle cx="14" cy="34" r="3" fill="#10B981" />
        <text x="21" y="36" fill="#E2E8F0" fontSize="5.5">Active</text>
      </g>
    </svg>
  );
};

/**
 * High-quality, professional iconography & thumbnail for Port & Terminal Operations
 */
export const PortOperationsThumbnail: React.FC<ThumbnailProps> = ({ className = 'w-full h-full' }) => {
  return (
    <svg 
      viewBox="0 0 360 200" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg" 
      className={className}
      aria-label="Port and Terminal Operations Iconography"
    >
      <defs>
        <linearGradient id="port-sky" x1="0" y1="0" x2="360" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0B132B" />
          <stop offset="0.6" stopColor="#1E293B" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="crane-orange" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F97316" />
          <stop offset="1" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id="water-grad" x1="0" y1="150" x2="0" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0284C7" stopOpacity="0.7" />
          <stop stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id="dock-apron" x1="0" y1="140" x2="0" y2="180" gradientUnits="userSpaceOnUse">
          <stop stopColor="#475569" />
          <stop stopColor="#334155" />
        </linearGradient>
      </defs>

      {/* Industrial Deep Port Sky */}
      <rect width="360" height="200" rx="12" fill="url(#port-sky)" />

      {/* Distant Container Ship Hull Silhouette */}
      <path d="M 0 135 L 75 135 L 90 148 L 0 148 Z" fill="#1E293B" opacity="0.8" />
      {/* Ship Bridge / Superstructure */}
      <rect x="15" y="112" width="22" height="23" rx="2" fill="#334155" opacity="0.9" />
      <rect x="20" y="116" width="12" height="3" fill="#38BDF8" opacity="0.6" />
      <line x1="26" y1="112" x2="26" y2="102" stroke="#64748B" strokeWidth="1.5" />

      {/* Quayside Apron / Concrete Pier */}
      <polygon points="65,150 360,150 360,185 65,185" fill="url(#dock-apron)" />
      {/* Hazard Striping on Quay Edge */}
      <g transform="translate(65, 149)">
        {[0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285].map((x, idx) => (
          <polygon key={idx} points={`${x},0 ${x + 6},0 ${x + 12},5 ${x + 6},5`} fill="#FBBF24" opacity="0.85" />
        ))}
      </g>

      {/* Deep Ocean Water in Foreground */}
      <rect x="0" y="180" width="360" height="20" fill="url(#water-grad)" />
      <path d="M 0 182 Q 40 180 80 182 T 160 182 T 240 182 T 320 182 T 360 182" stroke="#38BDF8" strokeWidth="1" opacity="0.5" fill="none" />
      <path d="M 20 190 Q 60 188 100 190 T 180 190 T 260 190 T 340 190" stroke="#7DD3FC" strokeWidth="0.8" opacity="0.3" fill="none" />

      {/* Heavy Mooring Bollard on Dock */}
      <g transform="translate(85, 156)">
        <rect x="-4" y="0" width="12" height="14" rx="2" fill="#0F172A" />
        <ellipse cx="2" cy="0" rx="9" ry="3.5" fill="#1E293B" stroke="#475569" strokeWidth="1" />
        {/* Mooring Line */}
        <path d="M 2 4 C -20 10, -50 135, -70 142" stroke="#F1F5F9" strokeWidth="1.5" opacity="0.7" fill="none" />
      </g>

      {/* Quayside Stacks of Containers */}
      {/* Stack 1: Green 40ft */}
      <rect x="230" y="128" width="55" height="22" rx="2" fill="#047857" stroke="#10B981" strokeWidth="1" />
      <line x1="257" y1="128" x2="257" y2="150" stroke="#065F46" strokeWidth="1" />
      <text x="234" y="141" fill="#A7F3D0" fontSize="5" fontFamily="monospace">EMC-9021</text>

      {/* Stack 1 Tier 2: Red 40ft */}
      <rect x="233" y="104" width="55" height="22" rx="2" fill="#B91C1C" stroke="#EF4444" strokeWidth="1" />
      <line x1="260" y1="104" x2="260" y2="126" stroke="#991B1B" strokeWidth="1" />

      {/* Stack 2: Blue 20ft Containers */}
      <rect x="295" y="128" width="45" height="22" rx="2" fill="#1D4ED8" stroke="#3B82F6" strokeWidth="1" />
      <rect x="295" y="104" width="45" height="22" rx="2" fill="#D97706" stroke="#F59E0B" strokeWidth="1" />
      <rect x="295" y="80" width="45" height="22" rx="2" fill="#4338CA" stroke="#6366F1" strokeWidth="1" />

      {/* SHIP-TO-SHORE (STS) CONTAINER GANTRY CRANE */}
      <g transform="translate(130, 20)">
        {/* Crane Main Booms & Steel Structure */}
        {/* Left Portal Leg */}
        <line x1="30" y1="130" x2="55" y2="35" stroke="url(#crane-orange)" strokeWidth="4" strokeLinecap="round" />
        <line x1="15" y1="130" x2="55" y2="35" stroke="url(#crane-orange)" strokeWidth="3" />
        {/* Right Portal Leg */}
        <line x1="95" y1="130" x2="75" y2="35" stroke="url(#crane-orange)" strokeWidth="4" strokeLinecap="round" />
        <line x1="110" y1="130" x2="75" y2="35" stroke="url(#crane-orange)" strokeWidth="3" />

        {/* Diagonal Steel Cross-Bracing */}
        <line x1="22" y1="95" x2="102" y2="95" stroke="#C2410C" strokeWidth="2" />
        <line x1="26" y1="95" x2="75" y2="40" stroke="#C2410C" strokeWidth="1.5" />
        <line x1="98" y1="95" x2="55" y2="40" stroke="#C2410C" strokeWidth="1.5" />
        <line x1="20" y1="125" x2="60" y2="95" stroke="#C2410C" strokeWidth="1.5" />
        <line x1="105" y1="125" x2="65" y2="95" stroke="#C2410C" strokeWidth="1.5" />

        {/* Machinery House / Operator Cab atop */}
        <rect x="50" y="24" width="30" height="14" rx="2" fill="#EA580C" stroke="#FFEDD5" strokeWidth="1" />
        <rect x="54" y="28" width="10" height="6" rx="1" fill="#38BDF8" />

        {/* Horizontal Outreach Boom extending over water & dock */}
        <line x1="-55" y1="36" x2="135" y2="36" stroke="url(#crane-orange)" strokeWidth="4.5" strokeLinecap="round" />
        <line x1="-50" y1="31" x2="130" y2="31" stroke="#F97316" strokeWidth="2" />
        {/* Tension Stay Cables */}
        <line x1="65" y1="10" x2="-45" y2="36" stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="65" y1="10" x2="125" y2="36" stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="65" y1="10" x2="65" y2="24" stroke="#EA580C" strokeWidth="3" />

        {/* Trolley on Boom */}
        <rect x="-8" y="34" width="16" height="7" rx="1.5" fill="#1E293B" stroke="#CBD5E1" strokeWidth="1" />
        {/* Hoist Steel Cables */}
        <line x1="-4" y1="41" x2="-4" y2="82" stroke="#E2E8F0" strokeWidth="1.2" />
        <line x1="4" y1="41" x2="4" y2="82" stroke="#E2E8F0" strokeWidth="1.2" />

        {/* Spreader Bar */}
        <rect x="-18" y="82" width="36" height="5" rx="1" fill="#F59E0B" stroke="#78350F" strokeWidth="0.8" />

        {/* SUSPENDED 40' CONTAINER IN MID-AIR */}
        <g transform="translate(-16, 87)">
          <rect width="32" height="15" rx="1.5" fill="#2563EB" stroke="#93C5FD" strokeWidth="1" />
          <line x1="8" y1="0" x2="8" y2="15" stroke="#1D4ED8" strokeWidth="1" />
          <line x1="16" y1="0" x2="16" y2="15" stroke="#1D4ED8" strokeWidth="1" />
          <line x1="24" y1="0" x2="24" y2="15" stroke="#1D4ED8" strokeWidth="1" />
          {/* Subtle weight readout */}
          <text x="5" y="10" fill="#FFFFFF" fontSize="4.5" fontFamily="monospace" fontWeight="bold">30.5T</text>
        </g>
      </g>

      {/* Terminal Telemetry / STS Gantry Operations Tag */}
      <g transform="translate(18, 22)">
        <rect width="84" height="34" rx="8" fill="#0F172A" stroke="#EA580C" strokeWidth="1.2" />
        <circle cx="16" cy="17" r="7" fill="#EA580C" fillOpacity="0.2" stroke="#EA580C" strokeWidth="1" />
        <circle cx="16" cy="17" r="3" fill="#EA580C" />
        <text x="28" y="15" fill="#F8FAFC" fontSize="7.5" fontWeight="bold" fontFamily="sans-serif">STS BERTH 04</text>
        <text x="28" y="25" fill="#38BDF8" fontSize="6.5" fontFamily="monospace">MOVES: 28/HR</text>
      </g>
    </svg>
  );
};

/**
 * High-quality, professional iconography for Customs Clearance & Tariffs
 */
export const CustomsClearanceThumbnail: React.FC<ThumbnailProps> = ({ className = 'w-full h-full' }) => {
  return (
    <svg viewBox="0 0 360 200" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Customs Clearance Iconography">
      <defs>
        <linearGradient id="customs-bg" x1="0" y1="0" x2="360" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#064E3B" />
          <stop offset="0.6" stopColor="#065F46" />
          <stop offset="1" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="shield-gold" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <rect width="360" height="200" rx="12" fill="url(#customs-bg)" />
      
      {/* Background Inspection Grid */}
      <circle cx="180" cy="100" r="80" stroke="#10B981" strokeWidth="1" strokeDasharray="3 3" opacity="0.3" />
      <circle cx="180" cy="100" r="115" stroke="#34D399" strokeWidth="1" strokeDasharray="4 6" opacity="0.15" />

      {/* Central Customs Regulatory Shield */}
      <g transform="translate(180, 95)">
        <path d="M 0 -55 C 35 -55, 55 -40, 55 0 C 55 45, 0 65, 0 65 C 0 65, -55 45, -55 0 C -55 -40, -35 -55, 0 -55 Z" fill="#047857" stroke="url(#shield-gold)" strokeWidth="2.5" />
        <path d="M 0 -48 C 28 -48, 45 -35, 45 0 C 45 38, 0 55, 0 55 C 0 55, -45 38, -45 0 C -45 -35, -28 -48, 0 -48 Z" fill="#064E3B" stroke="#059669" strokeWidth="1" />
        
        {/* Customs Scale of Justice / Border Inspection Symbol */}
        <line x1="0" y1="-30" x2="0" y2="22" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="-24" y1="-18" x2="24" y2="-18" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
        {/* Scale Pans */}
        <line x1="-20" y1="-18" x2="-26" y2="-4" stroke="#FDE68A" strokeWidth="1" />
        <line x1="-20" y1="-18" x2="-14" y2="-4" stroke="#FDE68A" strokeWidth="1" />
        <path d="M -30 -4 Q -20 4 -10 -4 Z" fill="#D97706" stroke="#FBBF24" strokeWidth="1" />

        <line x1="20" y1="-18" x2="14" y2="-4" stroke="#FDE68A" strokeWidth="1" />
        <line x1="20" y1="-18" x2="26" y2="-4" stroke="#FDE68A" strokeWidth="1" />
        <path d="M 10 -4 Q 20 4 30 -4 Z" fill="#D97706" stroke="#FBBF24" strokeWidth="1" />

        {/* Checkmark in Center */}
        <circle cx="0" cy="12" r="10" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
        <path d="M -4 12 L -1 15 L 5 9" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Green Channel Stamp Badge */}
      <g transform="translate(40, 45)">
        <rect width="88" height="34" rx="6" fill="#064E3B" stroke="#34D399" strokeWidth="1.5" />
        <text x="12" y="16" fill="#A7F3D0" fontSize="7" fontWeight="bold">GREEN CHANNEL</text>
        <text x="12" y="27" fill="#FFFFFF" fontSize="6.5" fontFamily="monospace">DUTY EXEMPT</text>
      </g>

      {/* HS Code Classification Tag */}
      <g transform="translate(240, 45)">
        <rect width="84" height="34" rx="6" fill="#0F172A" stroke="#F59E0B" strokeWidth="1.5" />
        <text x="12" y="16" fill="#FBBF24" fontSize="7" fontWeight="bold">HS CODE 8471</text>
        <text x="12" y="27" fill="#E2E8F0" fontSize="6.5">TARIC Approved</text>
      </g>
    </svg>
  );
};

/**
 * High-quality, professional iconography for Air Freight & Cargo Transit
 */
export const AirFreightThumbnail: React.FC<ThumbnailProps> = ({ className = 'w-full h-full' }) => {
  return (
    <svg viewBox="0 0 360 200" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Air Freight Iconography">
      <defs>
        <linearGradient id="air-bg" x1="0" y1="0" x2="360" y2="200" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0C4A6E" />
          <stop offset="0.6" stopColor="#075985" />
          <stop offset="1" stopColor="#0B132B" />
        </linearGradient>
      </defs>
      <rect width="360" height="200" rx="12" fill="url(#air-bg)" />

      {/* Runway Flight Vectors */}
      <line x1="30" y1="170" x2="330" y2="170" stroke="#38BDF8" strokeWidth="2" strokeDasharray="8 6" />
      <polygon points="120,185 240,185 210,170 150,170" fill="#0284C7" opacity="0.3" />

      {/* Aerodynamic Modern Cargo Aircraft Silhouette */}
      <g transform="translate(160, 85)">
        {/* Jet trails */}
        <line x1="-120" y1="12" x2="-30" y2="12" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
        <line x1="-140" y1="-8" x2="-20" y2="-8" stroke="#7DD3FC" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
        
        {/* Airplane Fuselage */}
        <path d="M 75 0 C 75 0, 50 -14, 0 -14 L -50 -14 C -60 -14, -68 -5, -68 0 C -68 5, -60 14, -50 14 L 0 14 C 50 14, 75 0, 75 0 Z" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.5" />
        {/* Cockpit Window */}
        <polygon points="50,-6 62,-2 50,0" fill="#0284C7" />
        {/* Swept Main Wing */}
        <polygon points="-10,5 20,5 -20,48 -35,48" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />
        {/* Tail Fin */}
        <polygon points="-48,-14 -60,-42 -45,-42 -30,-14" fill="#0284C7" stroke="#38BDF8" strokeWidth="1" />
        {/* Jet Turbofan Engine */}
        <ellipse cx="-8" cy="18" rx="14" ry="6" fill="#475569" stroke="#94A3B8" strokeWidth="1" />
      </g>

      {/* Contoured Aircraft ULD Pallet (LD3 Container) */}
      <g transform="translate(250, 115)">
        <polygon points="0,0 35,0 48,15 48,32 0,32" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.2" />
        <rect x="5" y="6" width="25" height="18" fill="#CBD5E1" opacity="0.8" />
        <text x="8" y="16" fill="#1E293B" fontSize="5" fontWeight="bold" fontFamily="monospace">AKE 1928</text>
      </g>

      {/* Floating e-AWB Validation Tag */}
      <g transform="translate(30, 45)">
        <rect width="86" height="34" rx="6" fill="#082F49" stroke="#38BDF8" strokeWidth="1.5" />
        <text x="12" y="16" fill="#BAE6FD" fontSize="7.5" fontWeight="bold">IATA e-AWB</text>
        <text x="12" y="27" fill="#38BDF8" fontSize="6.5" fontFamily="monospace">AWB 020-91823</text>
      </g>
    </svg>
  );
};

/**
 * Universal Template Thumbnail selector that maps any Template ID or Type to a rich bespoke iconography
 */
export const TemplateThumbnail: React.FC<{
  templateId: string;
  type?: ModelType;
  className?: string;
}> = ({ templateId, type, className = 'w-full h-full' }) => {
  const id = templateId.toLowerCase();

  // 1. FCL Booking & Ocean Export
  if (id.includes('fcl') || id.includes('booking') || id === 'fcl-export') {
    return <FclBookingThumbnail className={className} />;
  }

  // 2. Bill of Lading & Documentation
  if (id.includes('lading') || id.includes('bl') || id === 'bill-of-lading') {
    return <BillOfLadingThumbnail className={className} />;
  }

  // 3. Port Operations & Transshipment
  if (id.includes('cross-dock') || id.includes('port') || id.includes('terminal') || id.includes('transshipment')) {
    return <PortOperationsThumbnail className={className} />;
  }

  // 4. Customs Clearance & Tariffs
  if (id.includes('customs') || id.includes('duty') || id.includes('tariff')) {
    return <CustomsClearanceThumbnail className={className} />;
  }

  // 5. Air Freight
  if (id.includes('air') || id.includes('awb')) {
    return <AirFreightThumbnail className={className} />;
  }

  // Fallback by type
  if (type === 'bpmn') {
    return <FclBookingThumbnail className={className} />;
  }
  if (type === 'dmn') {
    return <CustomsClearanceThumbnail className={className} />;
  }
  if (type === 'form') {
    return <BillOfLadingThumbnail className={className} />;
  }

  return <PortOperationsThumbnail className={className} />;
};

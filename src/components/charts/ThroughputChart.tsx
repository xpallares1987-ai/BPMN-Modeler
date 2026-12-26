import React, { useRef, useState } from 'react';
import { TrendingUp, Download } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import * as htmlToImage from 'html-to-image';

interface ThroughputChartProps {
  data: { month: string; expected: number; actual: number; bottleneckTask?: string }[];
  onDataPointClick?: (data: any) => void;
}

export default function ThroughputChart({ data, onDataPointClick }: ThroughputChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [hiddenLines, setHiddenLines] = useState<Record<string, boolean>>({});

  if (!data || data.length === 0) return null;

  const handleLegendClick = (e: any) => {
    const { dataKey } = e;
    setHiddenLines(prev => ({
      ...prev,
      [dataKey]: !prev[dataKey]
    }));
  };

  const handleExport = () => {
    if (chartRef.current) {
      htmlToImage.toPng(chartRef.current, { backgroundColor: '#ffffff' })
        .then((dataUrl) => {
          const link = document.createElement('a');
          link.download = 'seasonal-throughput.png';
          link.href = dataUrl;
          link.click();
        })
        .catch((err) => console.error('Error exporting chart', err));
    }
  };

  const handleChartClick = (state: any) => {
    if (state && state.activePayload && state.activePayload.length > 0) {
      if (onDataPointClick) {
        onDataPointClick(state.activePayload[0].payload);
      }
    }
  };

  return (
    <div ref={chartRef} className="bg-white dark:bg-slate-900 rounded-lg border border-gray-200 dark:border-slate-800 p-4 shadow-sm animate-fade-in relative">
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs font-semibold text-gray-700 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <TrendingUp className="w-3.5 h-3.5 text-orange-500" /> Seasonal Throughput
        </span>
        <button onClick={handleExport} className="text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 transition-colors" title="Export as PNG">
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="text-[10px] text-gray-500 dark:text-slate-400 mb-4">Expected vs Actual simulated freight volume (TEUs).</div>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 0 }} onClick={handleChartClick}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94A3B8" strokeOpacity={0.25} />
            <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
            <Tooltip 
              contentStyle={{ backgroundColor: '#0f172a', borderRadius: '6px', border: '1px solid #334155', color: '#f1f5f9', fontSize: '11px', padding: '4px 8px' }}
            />
            <Legend wrapperStyle={{ fontSize: '10px', cursor: 'pointer', color: '#94A3B8' }} onClick={handleLegendClick} />
            <Line hide={hiddenLines['expected']} type="monotone" dataKey="expected" name="Expected" stroke="#9CA3AF" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={true} animationDuration={1000} />
            <Line hide={hiddenLines['actual']} type="monotone" dataKey="actual" name="Actual" stroke="#F97316" strokeWidth={2} dot={{ r: 3, fill: '#F97316' }} activeDot={{ r: 5 }} isAnimationActive={true} animationDuration={1000} animationBegin={300} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
